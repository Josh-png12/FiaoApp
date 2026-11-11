// Reglas puras del límite de intentos, con reloj inyectable (sin base de datos).
import { describe, expect, it } from "vitest";
import {
  LIMITS,
  UNKNOWN_IP_LOGIN_MAX_FAILS,
  UNKNOWN_IP_REGISTER_MAX,
  LOCK_STEPS_MS,
  applyFailure,
  isLocked,
  kindOf,
  loginFailureKeys,
  rateKeys,
  retryAfterSeconds,
  shouldCleanup,
  type RateState,
} from "./rate-limit";

const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = new Date("2026-11-11T12:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);
const cfg = LIMITS.acctip; // 5 fallos / 15 min

/** Aplica n fallos seguidos, uno cada `gapMs`, desde `start`. */
function fail(state: RateState | null, n: number, start: Date, gapMs = 1000) {
  let s = state;
  let t = start;
  for (let i = 0; i < n; i++) {
    s = applyFailure(s, cfg, t);
    t = new Date(t.getTime() + gapMs);
  }
  return s!;
}

describe("umbral y primer bloqueo", () => {
  it("4 fallos no bloquean; el 5.º bloquea 5 minutos", () => {
    const s4 = fail(null, 4, T0);
    expect(s4.fails).toBe(4);
    expect(isLocked(s4, at(5000))).toBe(false);
    const s5 = applyFailure(s4, cfg, at(4000));
    expect(isLocked(s5, at(4000))).toBe(true);
    expect(s5.lockedUntil!.getTime() - at(4000).getTime()).toBe(5 * MIN);
    expect(s5.strikes).toBe(1);
    expect(s5.fails).toBe(0);
  });

  it("Retry-After se calcula en segundos hacia arriba", () => {
    expect(retryAfterSeconds(at(5 * MIN), at(0))).toBe(300);
    expect(retryAfterSeconds(at(5 * MIN), at(1))).toBe(300);
    expect(retryAfterSeconds(at(5 * MIN), at(4 * MIN + 59_500))).toBe(1);
  });

  it("mientras está bloqueado un fallo más no cambia nada", () => {
    const locked = fail(null, 5, T0);
    expect(applyFailure(locked, cfg, at(60_000))).toBe(locked);
  });

  it("los fallos fuera de la ventana de 15 min no se acumulan", () => {
    let s = fail(null, 4, T0);
    s = applyFailure(s, cfg, at(16 * MIN)); // ventana vencida: cuenta como el 1.º
    expect(s.fails).toBe(1);
    expect(isLocked(s, at(16 * MIN))).toBe(false);
  });
});

describe("progresión del bloqueo: 5 min → 15 min → 1 h (máximo)", () => {
  it("escala solo si los ciclos se repiten dentro de 24 h", () => {
    let now = T0;
    const durations: number[] = [];
    let s: RateState | null = null;
    for (let cycle = 0; cycle < 5; cycle++) {
      s = fail(s, 5, now);
      const lockedAt = new Date(now.getTime() + 4000); // el 5.º fallo ocurre 4 s después
      durations.push(s.lockedUntil!.getTime() - lockedAt.getTime());
      now = new Date(s.lockedUntil!.getTime() + 1000); // se desbloquea y vuelve a fallar
    }
    expect(durations).toEqual([5 * MIN, 15 * MIN, HOUR, HOUR, HOUR]);
    expect(LOCK_STEPS_MS).toEqual([5 * MIN, 15 * MIN, HOUR]);
  });

  it("tras 24 h sin actividad la progresión vuelve a 5 minutos", () => {
    let s = fail(null, 5, T0);
    s = fail(s, 5, new Date(s.lockedUntil!.getTime() + 1000)); // segundo ciclo: 15 min
    expect(s.strikes).toBe(2);
    const later = new Date(s.updatedAt.getTime() + 25 * HOUR);
    const again = fail(s, 5, later);
    expect(again.lockedUntil!.getTime() - (later.getTime() + 4000)).toBe(5 * MIN);
    expect(again.strikes).toBe(1);
  });

  it("el registro bloquea hasta que pase la hora (no 5 minutos) y con 5 por hora", () => {
    const reg = LIMITS.ipreg;
    let s: RateState | null = null;
    for (let i = 0; i < 5; i++) s = applyFailure(s, reg, at(i * 1000));
    expect(s!.lockedUntil!.getTime() - at(4000).getTime()).toBe(HOUR);
  });

  it("la IP 'unknown' es un cubo COMPARTIDO: límites holgados y con nombre (100 fallos / 10 min)", () => {
    expect(UNKNOWN_IP_LOGIN_MAX_FAILS).toBe(100);
    expect(LIMITS.iplogin_u).toEqual({ max: 100, windowMs: 10 * MIN });
    expect(LIMITS.ipreg_u.max).toBe(UNKNOWN_IP_REGISTER_MAX);
    // 3 tenderos que se equivocan de PIN NO pueden bloquear a todos
    let s: RateState | null = null;
    for (let i = 0; i < 9; i++) s = applyFailure(s, LIMITS.iplogin_u, at(i * 1000));
    expect(isLocked(s, at(10_000))).toBe(false);
  });
});

describe("umbrales D7b", () => {
  it("coinciden con lo aprobado", () => {
    expect(LIMITS.acctip).toEqual({ max: 5, windowMs: 15 * MIN });
    expect(LIMITS.acct).toEqual({ max: 25, windowMs: HOUR });
    expect(LIMITS.iplogin).toEqual({ max: 30, windowMs: 10 * MIN });
    expect(LIMITS.ipreg.max).toBe(5);
    expect(LIMITS.ipreg.windowMs).toBe(HOUR);
  });
});

describe("D15: IP conocida salta SOLO el contador por cuenta", () => {
  const k = {
    acctIp: rateKeys.acctIp("A", "I"),
    acct: rateKeys.acct("A"),
    ip: rateKeys.ipLogin("I", false),
  };
  it("IP desconocida: cuentan par, cuenta e IP", () => {
    expect(loginFailureKeys(k, false)).toEqual([k.acctIp, k.acct, k.ip]);
  });
  it("IP conocida: NO cuenta la cuenta, pero el par (cuenta, IP) y la IP siguen contando SIEMPRE", () => {
    const keys = loginFailureKeys(k, true);
    expect(keys).toEqual([k.acctIp, k.ip]);
    expect(keys).not.toContain(k.acct);
  });
});

describe("claves", () => {
  it("el tipo sale del prefijo y la IP 'unknown' usa un cubo propio", () => {
    expect(kindOf(rateKeys.acctIp("a", "b"))).toBe("acctip");
    expect(kindOf(rateKeys.acct("a"))).toBe("acct");
    expect(kindOf(rateKeys.ipLogin("x", false))).toBe("iplogin");
    expect(kindOf(rateKeys.ipLogin("x", true))).toBe("iplogin_u");
    expect(kindOf(rateKeys.ipRegister("x", true))).toBe("ipreg_u");
  });
});

describe("cuándo limpiar (sin cron)", () => {
  it("solo con probabilidad baja y como máximo cada 10 minutos", () => {
    expect(shouldCleanup(T0, 0.5, 0)).toBe(false); // sin suerte
    expect(shouldCleanup(T0, 0.001, 0)).toBe(true);
    expect(shouldCleanup(T0, 0.001, T0.getTime() - 5 * MIN)).toBe(false); // hace poco
    expect(shouldCleanup(T0, 0.001, T0.getTime() - 11 * MIN)).toBe(true);
  });
});
