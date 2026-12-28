// =====================================================================
// lib/rate-limit.ts — Límite de intentos en Postgres, sin Redis (R2 paso 3, docs §5.2, D7b/D15).
// SOLO Node. Tabla RateLimit (clave, fallos, strikes, ventana, bloqueo).
//
// Claves (se arman con el identificador ENVIADO —celular normalizado— y la IP, SIEMPRE como HMAC;
// existan o no la cuenta, para no revelar existencia):
//   acctip:<h(cuenta)>:<h(ip)>   5 fallos / 15 min   → bloquea ese par (cuenta, IP). Aplica SIEMPRE.
//   acct:<h(cuenta)>            25 fallos / 1 h      → bloquea el contador de cuenta (lo llenan otras IPs).
//   iplogin:<h(ip)>             30 fallos / 10 min   → bloquea esa IP para login.
//   ipreg:<h(ip)>                5 registros / 1 h   → bloquea esa IP para registrar (hasta que acabe la hora).
//   iplogin_u / ipreg_u: cubo compartido de la IP "unknown" (header ausente o inválido): 100 fallos / 10 min y
//   10 registros / h (constantes UNKNOWN_IP_*). Compartido por todos: holgado a propósito (ver las constantes).
//
// Progresión del bloqueo: 5 min → 15 min → 60 min (máximo 1 h). `strikes` sube solo si el umbral se
// vuelve a alcanzar sin 24 h de calma; tras 24 h sin actividad vuelve a 0.
//
// El conteo es UNA sentencia atómica (INSERT … ON CONFLICT DO UPDATE … RETURNING) con el reloj como
// parámetro (inyectable en pruebas). applyFailure() es la misma regla en TypeScript: sirve de especificación
// y una prueba de integración comprueba que ambas dan el mismo resultado.
// =====================================================================
import { leer } from "@/lib/conexion";
import { prisma } from "@/lib/prisma";

export interface LimitCfg {
  max: number;
  windowMs: number;
  /** Si existe, el bloqueo dura siempre esto (registro: hasta que pase la ventana) en vez de la progresión. */
  fixedLockMs?: number;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/**
 * IP "unknown" (TRUSTED_IP_HEADER ausente, inválido o mal configurado): es UN cubo COMPARTIDO por todos los
 * usuarios. Por eso es holgado: si el header queda mal en el primer despliegue, unos pocos PIN equivocados NO
 * deben bloquear a todo el mundo. Los límites por cuenta y por (cuenta, IP) siguen protegiendo cada cuenta.
 */
export const UNKNOWN_IP_LOGIN_MAX_FAILS = 100;
export const UNKNOWN_IP_LOGIN_WINDOW_MS = 10 * MIN;
/** Registros por hora del cubo "unknown" (compartido): holgado por la misma razón. */
export const UNKNOWN_IP_REGISTER_MAX = 10;

export const LIMITS = {
  acctip: { max: 5, windowMs: 15 * MIN },
  acct: { max: 25, windowMs: HOUR },
  iplogin: { max: 30, windowMs: 10 * MIN },
  iplogin_u: { max: UNKNOWN_IP_LOGIN_MAX_FAILS, windowMs: UNKNOWN_IP_LOGIN_WINDOW_MS },
  ipreg: { max: 5, windowMs: HOUR, fixedLockMs: HOUR },
  ipreg_u: { max: UNKNOWN_IP_REGISTER_MAX, windowMs: HOUR, fixedLockMs: HOUR },
} as const satisfies Record<string, LimitCfg>;

export type LimitKind = keyof typeof LIMITS;

/** Bloqueos consecutivos: 5 min, 15 min, 60 min (tope). */
export const LOCK_STEPS_MS = [5 * MIN, 15 * MIN, HOUR] as const;
/** Sin actividad durante este tiempo, la progresión (strikes) vuelve a empezar. */
export const STRIKES_RESET_MS = DAY;

export interface RateState {
  fails: number;
  strikes: number;
  windowStart: Date;
  lockedUntil: Date | null;
  updatedAt: Date;
}

export const isLocked = (s: Pick<RateState, "lockedUntil"> | null | undefined, now: Date): boolean =>
  !!s?.lockedUntil && s.lockedUntil.getTime() > now.getTime();

export function lockDurationMs(strikesBefore: number, cfg: LimitCfg): number {
  if (cfg.fixedLockMs) return cfg.fixedLockMs;
  return LOCK_STEPS_MS[Math.min(strikesBefore, LOCK_STEPS_MS.length - 1)];
}

/** Regla de un fallo (especificación en TypeScript; la BD aplica la misma en SQL). Pura. */
export function applyFailure(prev: RateState | null, cfg: LimitCfg, now: Date): RateState {
  if (!prev) {
    return { fails: 1, strikes: 0, windowStart: now, lockedUntil: null, updatedAt: now };
  }
  if (isLocked(prev, now)) return prev; // ya bloqueado: no cambia nada

  const strikes0 = now.getTime() - prev.updatedAt.getTime() > STRIKES_RESET_MS ? 0 : prev.strikes;
  const stale = now.getTime() - prev.windowStart.getTime() > cfg.windowMs;
  const fails1 = (stale ? 0 : prev.fails) + 1;
  if (fails1 >= cfg.max) {
    return {
      fails: 0,
      strikes: strikes0 + 1,
      windowStart: now,
      lockedUntil: new Date(now.getTime() + lockDurationMs(strikes0, cfg)),
      updatedAt: now,
    };
  }
  return { fails: fails1, strikes: strikes0, windowStart: stale ? now : prev.windowStart, lockedUntil: null, updatedAt: now };
}

export const retryAfterSeconds = (lockedUntil: Date, now: Date): number =>
  Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000));

// ---------- Claves ----------
export const rateKeys = {
  acctIp: (acct: string, ip: string) => `acctip:${acct}:${ip}`,
  acct: (acct: string) => `acct:${acct}`,
  ipLogin: (ip: string, unknown: boolean) => (unknown ? "iplogin_u:unknown" : `iplogin:${ip}`),
  ipRegister: (ip: string, unknown: boolean) => (unknown ? "ipreg_u:unknown" : `ipreg:${ip}`),
};

/**
 * Claves a las que cuenta un fallo de login. D15: si la IP es CONOCIDA para la cuenta (tuvo un LOGIN_OK en
 * 30 días) NO cuenta el contador de cuenta (el que llenan otras IPs). El par (cuenta, IP) y la IP SIEMPRE cuentan.
 */
export function loginFailureKeys(k: { acctIp: string; acct: string; ip: string }, knownIp: boolean): string[] {
  return knownIp ? [k.acctIp, k.ip] : [k.acctIp, k.acct, k.ip];
}

export const kindOf = (key: string): LimitKind => key.split(":")[0] as LimitKind;

// ---------- Lectura y escritura ----------
function toState(r: { fails: number; strikes: number; windowStart: Date; lockedUntil: Date | null; updatedAt: Date }): RateState {
  return { fails: r.fails, strikes: r.strikes, windowStart: r.windowStart, lockedUntil: r.lockedUntil, updatedAt: r.updatedAt };
}

/** UNA consulta: estado actual de varias claves. */
export async function readStates(keys: string[]): Promise<Map<string, RateState>> {
  const rows = await leer(() => prisma.rateLimit.findMany({ where: { key: { in: keys } } }));
  return new Map(rows.map((r) => [r.key, toState(r)]));
}

// Fragmentos SQL generados desde LIMITS (constantes del código, nunca datos del usuario).
const kindCase = (pick: (c: LimitCfg) => number) =>
  `(CASE split_part("RateLimit".key, ':', 1) ${(Object.entries(LIMITS) as [string, LimitCfg][])
    .map(([k, c]) => `WHEN '${k}' THEN ${pick(c)}`)
    .join(" ")} END)`;

const T = "$1::timestamp";
const R = '"RateLimit"';
const W = kindCase((c) => c.windowMs / 1000);
const M = kindCase((c) => c.max);
const FIX = kindCase((c) => (c.fixedLockMs ?? 0) / 1000);
const LOCKED = `(${R}."lockedUntil" IS NOT NULL AND ${R}."lockedUntil" > ${T})`;
const S0 = `(CASE WHEN ${T} - ${R}."updatedAt" > interval '${STRIKES_RESET_MS / 1000} seconds' THEN 0 ELSE ${R}.strikes END)`;
const STALE = `(${T} - ${R}."windowStart" > (${W} * interval '1 second'))`;
const F1 = `((CASE WHEN ${STALE} THEN 0 ELSE ${R}.fails END) + 1)`;
const TRIPS = `(NOT ${LOCKED} AND ${F1} >= ${M})`;
const DUR = `(CASE WHEN ${FIX} > 0 THEN ${FIX} WHEN ${S0} = 0 THEN ${LOCK_STEPS_MS[0] / 1000} WHEN ${S0} = 1 THEN ${LOCK_STEPS_MS[1] / 1000} ELSE ${LOCK_STEPS_MS[2] / 1000} END)`;

const UPSERT_SET = `
  fails = CASE WHEN ${LOCKED} THEN ${R}.fails WHEN ${TRIPS} THEN 0 ELSE ${F1} END,
  strikes = CASE WHEN ${LOCKED} THEN ${R}.strikes WHEN ${TRIPS} THEN ${S0} + 1 ELSE ${S0} END,
  "windowStart" = CASE WHEN ${LOCKED} THEN ${R}."windowStart" WHEN ${STALE} OR ${TRIPS} THEN ${T} ELSE ${R}."windowStart" END,
  "lockedUntil" = CASE WHEN ${LOCKED} THEN ${R}."lockedUntil" WHEN ${TRIPS} THEN ${T} + (${DUR} * interval '1 second') ELSE NULL END,
  "updatedAt" = CASE WHEN ${LOCKED} THEN ${R}."updatedAt" ELSE ${T} END`;

/**
 * Cuenta UN fallo en cada clave, atómicamente (una sola sentencia, una ida y vuelta).
 * Devuelve el estado resultante de cada clave. `now` es inyectable.
 */
export async function recordFailures(keys: string[], now: Date = new Date()): Promise<Map<string, RateState>> {
  if (keys.length === 0) return new Map();
  const values = keys.map((_, i) => `($${i + 2}, 1, 0, ${T}, NULL, ${T})`).join(", ");
  const sql =
    `INSERT INTO "RateLimit" (key, fails, strikes, "windowStart", "lockedUntil", "updatedAt") VALUES ${values} ` +
    `ON CONFLICT (key) DO UPDATE SET ${UPSERT_SET} ` +
    `RETURNING key, fails, strikes, "windowStart", "lockedUntil", "updatedAt"`;
  const rows = (await prisma.$queryRawUnsafe(sql, now.toISOString(), ...keys)) as Array<
    { key: string } & Parameters<typeof toState>[0]
  >;
  return new Map(rows.map((r) => [r.key, toState(r)]));
}

// ---------- Limpieza oportunista (sin cron) ----------
export const RATE_LIMIT_RETENTION_MS = 48 * HOUR;
export const AUTH_EVENT_RETENTION_MS = 180 * DAY;

/** Borra RateLimit sin actividad desde hace > 48 h (y no bloqueadas) y AuthEvent de más de 180 días. */
export async function cleanupExpired(now: Date = new Date()): Promise<{ rateLimit: number; authEvent: number }> {
  const [rl, ev] = await Promise.all([
    prisma.rateLimit.deleteMany({
      where: {
        updatedAt: { lt: new Date(now.getTime() - RATE_LIMIT_RETENTION_MS) },
        OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
      },
    }),
    prisma.authEvent.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - AUTH_EVENT_RETENTION_MS) } } }),
  ]);
  return { rateLimit: rl.count, authEvent: ev.count };
}

/**
 * Cuándo limpiar: con probabilidad `CLEANUP_PROBABILITY` por login/registro, y como máximo una vez cada
 * `CLEANUP_MIN_INTERVAL_MS` por proceso. Sin cron: el propio tráfico de autenticación hace el trabajo.
 */
export const CLEANUP_PROBABILITY = 0.02;
export const CLEANUP_MIN_INTERVAL_MS = 10 * MIN;
let lastCleanupAt = 0;

export function shouldCleanup(now: Date, random: number, lastAt: number = lastCleanupAt): boolean {
  return random < CLEANUP_PROBABILITY && now.getTime() - lastAt >= CLEANUP_MIN_INTERVAL_MS;
}

/** Dispara la limpieza sin esperar y sin dejar que un fallo afecte al login. */
export function maybeCleanup(now: Date = new Date(), random: number = Math.random()): void {
  if (!shouldCleanup(now, random)) return;
  lastCleanupAt = now.getTime();
  void cleanupExpired(now).catch(() => {});
}
