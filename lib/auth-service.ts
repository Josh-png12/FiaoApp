// =====================================================================
// lib/auth-service.ts — Login y registro endurecidos (R2 paso 3, docs §2.6, §5, §6). SOLO Node.
//
// LOGIN (presupuesto: login correcto ≤ 4 consultas a la BD; hoy son 3):
//   1. leer las claves de RateLimit (par cuenta+IP, cuenta, IP) ........ 1 consulta
//   2. leer usuario + tienda por celular ............................... 1 consulta
//   3. éxito: UNA sentencia que reinicia el par, anota LOGIN_OK y actualiza lastLoginAt
//      (+ re-hash a v2 si el hash era v1) ............................... 1 consulta
//   Solo si la cuenta está bloqueada por el contador de cuenta se consulta además si la IP es conocida (D15).
//   Los fallos cuestan más consultas (contar, ¿IP conocida?, auditar): no es el camino normal.
//
// SIN ENUMERACIÓN: celular inexistente, usuario desactivado y PIN incorrecto dan el mismo resultado, los
// mismos contadores (se arman con el celular ENVIADO) y hacen UN bcrypt.compare con el mismo costo
// (el inexistente usa dummyVerify, que también calcula el HMAC con pepper).
// =====================================================================
import { leer } from "@/lib/conexion";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getEnv } from "@/lib/env";
import { generateStoreCode } from "@/lib/store-code";
import { UNKNOWN_IP, warnUnknownIpOnce } from "@/lib/client-ip";
import { dummyVerify, hashPin, PIN_VERSION_CURRENT, verifyPin } from "@/lib/pin";
import { hashAccount, hashIp, phoneLast4, recordAuthEvent, trimUserAgent } from "@/lib/audit";
import {
  isLocked,
  loginFailureKeys,
  maybeCleanup,
  rateKeys,
  readStates,
  recordFailures,
  retryAfterSeconds,
  type RateState,
} from "@/lib/rate-limit";

const KNOWN_IP_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export interface RequestMeta {
  /** IP resuelta por getClientIp(): una IP válida o "unknown". */
  ip: string;
  userAgent: string | null;
  /** Reloj inyectable (pruebas). */
  now?: Date;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  tokenVersion: number;
  storeName: string;
}

export type LoginResult =
  | { kind: "ok"; user: AuthenticatedUser }
  | { kind: "invalid" }
  | { kind: "locked"; retryAfterSeconds: number };

/** ¿Esta IP (HMAC) tuvo un login correcto de esta cuenta en los últimos 30 días? Señal DÉBIL (D15). */
async function isKnownIp(userId: string, ipHash: string, ip: string, now: Date): Promise<boolean> {
  const row = await leer(() =>
    prisma.authEvent.findFirst({
      where: { userId, type: "LOGIN_OK", ipHash, createdAt: { gte: new Date(now.getTime() - KNOWN_IP_WINDOW_MS) } },
      select: { id: true },
    })
  );
  return ip !== UNKNOWN_IP && !!row; // "unknown" es un cubo compartido: nunca es "conocida"
}

function maxRetry(states: RateState[], now: Date): number {
  return Math.max(...states.map((s) => retryAfterSeconds(s.lockedUntil!, now)));
}

/** Celular normalizado + PIN → resultado. `phone` ya viene normalizado (o el route lo rechaza antes). */
export async function login(input: { phone: string; pin: string }, meta: RequestMeta): Promise<LoginResult> {
  const now = meta.now ?? new Date();
  const env = getEnv();
  const unknownIp = meta.ip === UNKNOWN_IP;
  const ipH = hashIp(meta.ip, env.ipHashKey);
  const acctH = hashAccount(input.phone, env.ipHashKey);
  const keys = {
    acctIp: rateKeys.acctIp(acctH, ipH),
    acct: rateKeys.acct(acctH),
    ip: rateKeys.ipLogin(ipH, unknownIp),
  };
  const auditBase = {
    ipHash: ipH,
    userAgent: meta.userAgent,
  };
  const auditMeta = (extra: Record<string, Prisma.InputJsonValue> = {}) => ({
    acct: acctH,
    phoneLast4: phoneLast4(input.phone),
    ...(unknownIp ? { ipUnknown: true } : {}),
    ...extra,
  });

  maybeCleanup(now);
  if (unknownIp) warnUnknownIpOnce();

  // 1) ¿bloqueado? Par (cuenta, IP) e IP bloquean siempre.
  const states = await readStates([keys.acctIp, keys.acct, keys.ip]);
  const pair = states.get(keys.acctIp);
  const ipState = states.get(keys.ip);
  const hardLocked = [pair, ipState].filter((s): s is RateState => isLocked(s, now));
  if (hardLocked.length) {
    await recordAuthEvent({ type: "LOGIN_LOCKED", ok: false, ...auditBase, meta: auditMeta({ scope: "login" }) });
    return { kind: "locked", retryAfterSeconds: maxRetry(hardLocked, now) };
  }

  // 2) usuario + tienda en una sola lectura
  const user = await leer(() => prisma.user.findUnique({
    relationLoadStrategy: "join", // User + Store en UNA consulta (por defecto Prisma hace dos)
    where: { phone: input.phone },
    select: {
      id: true,
      name: true,
      pinHash: true,
      pinHashVersion: true,
      isActive: true,
      tokenVersion: true,
      storeId: true,
      store: { select: { name: true, isActive: true } },
    },
  }));

  // 2b) contador de cuenta bloqueado: solo una IP conocida lo salta (D15). Nunca da acceso extra.
  const acctState = states.get(keys.acct);
  let knownIp: boolean | undefined;
  if (isLocked(acctState, now)) {
    knownIp = await isKnownIp(user?.id ?? "-", ipH, meta.ip, now);
    if (!knownIp) {
      await recordAuthEvent({ type: "LOGIN_LOCKED", ok: false, ...auditBase, meta: auditMeta({ scope: "account" }) });
      return { kind: "locked", retryAfterSeconds: maxRetry([acctState!], now) };
    }
  }

  // 3) verificar. Siempre UN bcrypt.compare, exista o no el usuario.
  const usable = !!user && user.isActive && user.store.isActive;
  let ok = false;
  let rehash = false;
  if (user && usable) {
    const v = await verifyPin(input.pin, user.pinHash, user.pinHashVersion, env.pinPepper);
    ok = v.ok;
    rehash = v.needsRehash;
  } else {
    await dummyVerify(input.pin, env.pinPepper);
  }

  if (ok && user) {
    const newHash = rehash ? await hashPin(input.pin, env.pinPepper) : null;
    const eventMeta = auditMeta(newHash ? { rehashedToV2: true } : {});
    // UNA sentencia: reinicia el contador (cuenta, IP), anota LOGIN_OK y actualiza el usuario.
    await prisma.$executeRawUnsafe(
      `WITH del AS (DELETE FROM "RateLimit" WHERE key = $1),
            ev AS (INSERT INTO "AuthEvent" (id, type, ok, "storeId", "userId", "ipHash", "userAgent", meta, "createdAt")
                   VALUES ($2, 'LOGIN_OK'::"AuthEventType", true, $3, $4, $5, $6, $7::jsonb, $8::timestamp))
       UPDATE "User"
          SET "lastLoginAt" = $8::timestamp,
              "pinHash" = COALESCE($9::text, "pinHash"),
              "pinHashVersion" = CASE WHEN $9::text IS NULL THEN "pinHashVersion" ELSE ${PIN_VERSION_CURRENT} END
        WHERE id = $4`,
      keys.acctIp,
      randomUUID(),
      user.storeId,
      user.id,
      ipH,
      trimUserAgent(meta.userAgent),
      JSON.stringify(eventMeta),
      now.toISOString(),
      newHash
    );
    return { kind: "ok", user: { id: user.id, name: user.name, tokenVersion: user.tokenVersion, storeName: user.store.name } };
  }

  // 4) fallo: contar (D15: una IP conocida no suma al contador de cuenta) y auditar.
  knownIp ??= await isKnownIp(user?.id ?? "-", ipH, meta.ip, now);
  const counted = await recordFailures(loginFailureKeys(keys, knownIp), now);
  const tripped = [...counted.values()].filter((s) => isLocked(s, now));
  const reason = !user ? "no_user" : !usable ? "inactive" : "bad_pin";
  if (tripped.length) {
    await recordAuthEvent({
      type: "LOGIN_LOCKED",
      ok: false,
      ...auditBase,
      meta: auditMeta({ scope: "login", reason }),
    });
    return { kind: "locked", retryAfterSeconds: maxRetry(tripped, now) };
  }
  await recordAuthEvent({ type: "LOGIN_FAIL", ok: false, ...auditBase, meta: auditMeta({ reason }) });
  return { kind: "invalid" };
}

export type RegisterResult =
  | { kind: "phone_taken" }
  | { kind: "locked"; retryAfterSeconds: number }
  | { kind: "ok"; user: { id: string; name: string; tokenVersion: number }; storeName: string };

const targetOf = (e: Prisma.PrismaClientKnownRequestError) => String(e.meta?.target ?? "");

/**
 * Crea tienda + usuario OWNER (PIN v2). Límite: 5 registros/hora por IP. La carrera por celular repetido
 * (P2002 sobre el celular) es 409, no 500; el choque de Store.code se reintenta hasta 5 veces.
 */
export async function registerOwnerStore(
  input: { storeName: string; ownerName: string; phone: string; pin: string },
  meta: RequestMeta
): Promise<RegisterResult> {
  const now = meta.now ?? new Date();
  const env = getEnv();
  const unknownIp = meta.ip === UNKNOWN_IP;
  const ipH = hashIp(meta.ip, env.ipHashKey);
  const regKey = rateKeys.ipRegister(ipH, unknownIp);
  const auditMeta = (extra: Record<string, Prisma.InputJsonValue> = {}) => ({
    acct: hashAccount(input.phone, env.ipHashKey),
    phoneLast4: phoneLast4(input.phone),
    ...(unknownIp ? { ipUnknown: true } : {}),
    ...extra,
  });

  maybeCleanup(now);
  if (unknownIp) warnUnknownIpOnce();

  const state = (await readStates([regKey])).get(regKey);
  if (isLocked(state, now)) {
    await recordAuthEvent({
      type: "LOGIN_LOCKED",
      ok: false,
      ipHash: ipH,
      userAgent: meta.userAgent,
      meta: auditMeta({ scope: "register" }),
    });
    return { kind: "locked", retryAfterSeconds: retryAfterSeconds(state!.lockedUntil!, now) };
  }

  // Cuenta este intento y calcula el hash en paralelo (el hash es lo lento).
  const [, pinHash] = await Promise.all([recordFailures([regKey], now), hashPin(input.pin, env.pinPepper)]);

  for (let attempt = 1; ; attempt++) {
    try {
      const store = await prisma.store.create({
        data: {
          code: generateStoreCode(),
          name: input.storeName,
          ownerName: input.ownerName,
          phone: input.phone,
          users: {
            create: {
              name: input.ownerName,
              phone: input.phone,
              pinHash,
              pinHashVersion: PIN_VERSION_CURRENT,
              role: "OWNER",
            },
          },
        },
        include: { users: true },
      });
      const user = store.users[0];
      await recordAuthEvent({
        type: "STORE_REGISTERED",
        ok: true,
        storeId: store.id,
        userId: user.id,
        ipHash: ipH,
        userAgent: meta.userAgent,
        meta: auditMeta(),
      });
      return { kind: "ok", user: { id: user.id, name: user.name, tokenVersion: user.tokenVersion }, storeName: store.name };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        const target = targetOf(e);
        if (target.includes("code")) {
          if (attempt >= 5) throw e;
          continue; // choque de Store.code: otro código
        }
        if (target.includes("phone")) return { kind: "phone_taken" }; // la carrera por celular repetido
      }
      throw e;
    }
  }
}
