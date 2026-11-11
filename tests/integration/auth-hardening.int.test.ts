// R2 paso 3 contra la BD de PRUEBAS: login/registro endurecidos, límites, auditoría, limpieza.
// Se llama a los route handlers REALES (app/api/auth/*) con NextRequest.
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as registerPOST } from "@/app/api/auth/register/route";
import { resolveSession } from "@/lib/auth";
import { hashAccount, hashIp } from "@/lib/audit";
import { getEnv } from "@/lib/env";
import { hashPin, pepperedPin } from "@/lib/pin";
import {
  LIMITS,
  applyFailure,
  cleanupExpired,
  rateKeys,
  recordFailures,
  type RateState,
} from "@/lib/rate-limit";
import { generateStoreCode } from "@/lib/store-code";
import { signToken } from "@/lib/token";
import { prisma, resetDb } from "./helpers";

const PIN = "482915";
const args = { params: Promise.resolve({}) };
const IP = "203.0.113.10";
const OTHER_IP = "203.0.113.20";
const MIN = 60_000;

// Cliente con registro de consultas para contar las idas y vueltas a la BD del login.
const queries: string[] = [];
const original = (globalThis as { prisma?: PrismaClient }).prisma;
beforeAll(async () => {
  const logging = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  (logging as unknown as { $on: (e: string, cb: (q: { query: string }) => void) => void }).$on("query", (q) =>
    queries.push(q.query)
  );
  (globalThis as { prisma?: PrismaClient }).prisma = logging;
}, 120_000);
afterAll(async () => {
  await (globalThis as { prisma?: PrismaClient }).prisma?.$disconnect();
  (globalThis as { prisma?: PrismaClient }).prisma = original;
});

beforeEach(async () => {
  await resetDb();
  queries.length = 0;
}, 120_000);
afterEach(() => vi.restoreAllMocks());

let phoneN = 0;
const newPhone = () => `31${String(10000000 + ++phoneN * 7919 + (Date.now() % 1000)).padStart(8, "0")}`;

async function mkUser(opts: { phone?: string; pin?: string; version?: 1 | 2; isActive?: boolean } = {}) {
  const phone = opts.phone ?? newPhone();
  const pin = opts.pin ?? PIN;
  const version = opts.version ?? 2;
  const pinHash = version === 2 ? await hashPin(pin, getEnv().pinPepper) : await bcrypt.hash(pin, 10);
  const store = await prisma.store.create({ data: { name: "T", phone: `S${phone}`, code: generateStoreCode() } });
  const user = await prisma.user.create({
    data: {
      storeId: store.id,
      name: "Dueña",
      phone,
      pinHash,
      pinHashVersion: version,
      isActive: opts.isActive ?? true,
    },
  });
  return { phone, pin, user, store };
}

const post = (path: string, body: unknown, ip: string | null = IP) =>
  new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": "vitest-agent",
      ...(ip ? { "x-real-ip": ip } : {}),
    },
    body: JSON.stringify(body),
  });
const login = (phone: string, pin: string, ip: string | null = IP) =>
  loginPOST(post("/api/auth/login", { phone, pin }, ip), args);
const register = (body: Record<string, unknown>, ip: string | null = IP) =>
  registerPOST(post("/api/auth/register", body, ip), args);
const regBody = (phone: string, pin = PIN) => ({ storeName: "Tienda Nueva", ownerName: "Dueña Nueva", phone, pin });

describe("login: éxito, v1 → v2 y conteo de consultas", () => {
  it("login correcto: 200, cookie de sesión y LOGIN_OK auditado", async () => {
    const u = await mkUser();
    const res = await login(u.phone, u.pin);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/fiao_session=/);
    const events = await prisma.authEvent.findMany();
    expect(events.map((e) => e.type)).toEqual(["LOGIN_OK"]);
    expect(events[0].userId).toBe(u.user.id);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.user.id } })).lastLoginAt).not.toBeNull();
  });

  it("presupuesto: un login correcto cuesta ≤ 4 consultas a la BD (conteo real impreso)", async () => {
    const u = await mkUser();
    queries.length = 0;
    const res = await login(u.phone, u.pin);
    expect(res.status).toBe(200);
    const n = queries.length;
    console.log(`[conteo] login correcto = ${n} consultas a la BD`);
    console.log(queries.map((q) => q.slice(0, 40)).join(" | "));
    expect(n).toBeLessThanOrEqual(4);
    expect(n).toBe(3); // límites + usuario/tienda (JOIN) + una sentencia de éxito
    expect(queries.some((q) => /\bBEGIN\b|\bCOMMIT\b/i.test(q))).toBe(false); // sin transacciones extra
  });

  it("un hash v1 (sin pepper) entra como v1 y en ese mismo login queda v2", async () => {
    const u = await mkUser({ version: 1 });
    const before = (await prisma.user.findUniqueOrThrow({ where: { id: u.user.id } })).pinHash;
    expect((await login(u.phone, u.pin)).status).toBe(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: u.user.id } });
    expect(after.pinHashVersion).toBe(2);
    expect(after.pinHash).not.toBe(before);
    expect(await bcrypt.compare(u.pin, after.pinHash)).toBe(false); // ya no es el bcrypt del PIN a secas
    expect(await bcrypt.compare(pepperedPin(u.pin, getEnv().pinPepper), after.pinHash)).toBe(true);
    const ev = await prisma.authEvent.findFirstOrThrow({ where: { type: "LOGIN_OK" } });
    expect((ev.meta as Record<string, unknown>).rehashedToV2).toBe(true);
    // y el siguiente login ya es por la ruta v2, sin nuevo re-hash
    expect((await login(u.phone, u.pin)).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.user.id } })).pinHash).toBe(after.pinHash);
  });

  it("un v1 con PIN incorrecto NO se re-hashea", async () => {
    const u = await mkUser({ version: 1 });
    expect((await login(u.phone, "000099")).status).toBe(401);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.user.id } })).pinHashVersion).toBe(1);
  });
});

describe("sin enumeración: celular inexistente = PIN incorrecto = desactivado", () => {
  it("mismo status, mismo código, mismo mensaje y UN bcrypt.compare cada uno", async () => {
    const real = await mkUser();
    const off = await mkUser({ isActive: false });
    const spy = vi.spyOn(bcrypt, "compare");

    const calls: number[] = [];
    const bodies: unknown[] = [];
    for (const [phone, pin] of [
      [real.phone, "000099"], // PIN incorrecto
      ["3999999999", "000099"], // celular inexistente
      [off.phone, off.pin], // usuario desactivado (con su PIN correcto)
    ]) {
      spy.mockClear();
      const res = await login(phone, pin, `203.0.113.${100 + calls.length}`);
      expect(res.status).toBe(401);
      bodies.push(await res.json());
      calls.push(spy.mock.calls.length);
    }
    expect(calls).toEqual([1, 1, 1]);
    expect(bodies[0]).toEqual(bodies[1]);
    expect(bodies[1]).toEqual(bodies[2]);
    expect(bodies[0]).toEqual({ error: "El celular o el PIN no coinciden", code: "INVALID_CREDENTIALS" });
  });

  it("el inexistente se bloquea igual que el real: 5.º fallo → 429 con el mismo Retry-After", async () => {
    const real = await mkUser();
    const outcome = async (phone: string, ip: string) => {
      const statuses: number[] = [];
      let retry = "";
      for (let i = 0; i < 5; i++) {
        const res = await login(phone, "000099", ip);
        statuses.push(res.status);
        if (res.status === 429) retry = res.headers.get("retry-after") ?? "";
      }
      return { statuses, retry };
    };
    const a = await outcome(real.phone, "203.0.113.31");
    const b = await outcome("3888888888", "203.0.113.32");
    expect(a.statuses).toEqual([401, 401, 401, 401, 429]);
    expect(b.statuses).toEqual(a.statuses);
    expect(Number(a.retry)).toBeGreaterThan(290);
    expect(Number(a.retry)).toBeLessThanOrEqual(300);
    expect(b.retry).toBe(a.retry);
  });
});

describe("bloqueo y Retry-After reales", () => {
  it("5 fallos bloquean 5 min el par (cuenta, IP), incluso con el PIN correcto", async () => {
    const u = await mkUser();
    for (let i = 0; i < 4; i++) expect((await login(u.phone, "000099")).status).toBe(401);
    const fifth = await login(u.phone, "000099");
    expect(fifth.status).toBe(429);
    expect(Number(fifth.headers.get("retry-after"))).toBeGreaterThan(290);
    expect((await fifth.json()).error).toMatch(/^Demasiados intentos\. Intenta de nuevo en 5 minutos$/);

    const withRight = await login(u.phone, u.pin); // el PIN correcto tampoco entra mientras dure
    expect(withRight.status).toBe(429);
    expect(withRight.headers.get("retry-after")).toBeTruthy();
    const types = (await prisma.authEvent.findMany({ orderBy: { createdAt: "asc" } })).map((e) => e.type);
    expect(types.filter((t) => t === "LOGIN_FAIL")).toHaveLength(4);
    expect(types.filter((t) => t === "LOGIN_LOCKED")).toHaveLength(2);
  });

  it("un tercero no deja fuera al dueño: otra IP entra con el PIN correcto", async () => {
    const u = await mkUser();
    for (let i = 0; i < 5; i++) await login(u.phone, "000099", IP); // el atacante, desde su IP
    expect((await login(u.phone, u.pin, IP)).status).toBe(429);
    expect((await login(u.phone, u.pin, OTHER_IP)).status).toBe(200); // el dueño, desde la suya
  });

  it("un login correcto reinicia el contador (cuenta, IP)", async () => {
    const u = await mkUser();
    for (let i = 0; i < 3; i++) await login(u.phone, "000099");
    expect((await login(u.phone, u.pin)).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await login(u.phone, "000099")).status).toBe(401); // otra vez 4 permitidos
    expect(await prisma.rateLimit.count({ where: { key: { startsWith: "acctip:" } } })).toBe(1);
  });

  it("la IP 'unknown' (sin header) es un cubo compartido holgado (100 fallos) y queda anotada en AuthEvent", async () => {
    const max = LIMITS.iplogin_u.max;
    expect(max).toBe(100);
    // 3 tenderos distintos se equivocan de PIN desde "unknown": NADIE queda bloqueado
    for (let i = 0; i < 3; i++) expect((await login(newPhone(), "000099", null)).status).toBe(401);
    // con el cubo en el límite, el siguiente fallo lo bloquea (se pre-carga la fila para no hacer 100 bcrypt)
    await prisma.rateLimit.upsert({
      where: { key: "iplogin_u:unknown" },
      create: { key: "iplogin_u:unknown", fails: max - 1, windowStart: new Date() },
      update: { fails: max - 1, windowStart: new Date() },
    });
    expect((await login(newPhone(), "000099", null)).status).toBe(429);
    const ev = await prisma.authEvent.findFirstOrThrow({ where: { type: "LOGIN_FAIL" } });
    expect((ev.meta as Record<string, unknown>).ipUnknown).toBe(true);
  });

  it("un login correcto desde 'unknown' también queda marcado ipUnknown", async () => {
    const u = await mkUser();
    expect((await login(u.phone, u.pin, null)).status).toBe(200);
    const ev = await prisma.authEvent.findFirstOrThrow({ where: { type: "LOGIN_OK" } });
    expect((ev.meta as Record<string, unknown>).ipUnknown).toBe(true);
  });

  it("un header de IP inválido o falsificado cae en 'unknown'", async () => {
    await login(newPhone(), "000099", "no-es-una-ip");
    const ev = await prisma.authEvent.findFirstOrThrow();
    expect((ev.meta as Record<string, unknown>).ipUnknown).toBe(true);
  });
});

describe("D15: IP conocida salta SOLO el contador por cuenta", () => {
  const lockedFuture = () => new Date(Date.now() + 10 * MIN);
  const acctKey = (phone: string) => rateKeys.acct(hashAccount(phone));

  it("con el contador de cuenta bloqueado: la IP conocida entra, otra IP no", async () => {
    const u = await mkUser();
    expect((await login(u.phone, u.pin, IP)).status).toBe(200); // ahora IP es "conocida" para esta cuenta
    await prisma.rateLimit.create({ data: { key: acctKey(u.phone), fails: 0, strikes: 1, lockedUntil: lockedFuture() } });
    expect((await login(u.phone, u.pin, IP)).status).toBe(200); // conocida: salta el contador de cuenta
    const blocked = await login(u.phone, u.pin, OTHER_IP); // desconocida: bloqueada por el de cuenta
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });

  it("nunca da acceso extra: el límite del par (cuenta, IP) aplica también a la IP conocida", async () => {
    const u = await mkUser();
    expect((await login(u.phone, u.pin, IP)).status).toBe(200);
    for (let i = 0; i < 5; i++) await login(u.phone, "000099", IP);
    expect((await login(u.phone, u.pin, IP)).status).toBe(429);
  });

  it("los fallos desde una IP conocida no suman al contador de cuenta; desde una desconocida sí", async () => {
    const u = await mkUser();
    await login(u.phone, u.pin, IP);
    await login(u.phone, "000099", IP);
    expect(await prisma.rateLimit.findUnique({ where: { key: acctKey(u.phone) } })).toBeNull();
    await login(u.phone, "000099", OTHER_IP);
    expect((await prisma.rateLimit.findUniqueOrThrow({ where: { key: acctKey(u.phone) } })).fails).toBe(1);
  });

  it("una IP conocida de OTRA cuenta no vale", async () => {
    const a = await mkUser();
    const b = await mkUser();
    expect((await login(a.phone, a.pin, IP)).status).toBe(200);
    await prisma.rateLimit.create({ data: { key: acctKey(b.phone), fails: 0, strikes: 1, lockedUntil: lockedFuture() } });
    expect((await login(b.phone, b.pin, IP)).status).toBe(429);
  });
});

describe("el SQL atómico aplica la misma regla que applyFailure (reloj inyectable)", () => {
  it("5 min → 15 min → 60 min, y vuelve a 5 min tras 24 h", async () => {
    const key = "acctip:paridad:test";
    const cfg = LIMITS.acctip;
    let now = new Date("2026-11-11T12:00:00Z");
    let expected: RateState | null = null;
    const durations: number[] = [];
    const sameState = (got: RateState, want: RateState) => {
      expect(got.fails).toBe(want.fails);
      expect(got.strikes).toBe(want.strikes);
      expect(got.windowStart.getTime()).toBe(want.windowStart.getTime());
      expect(got.updatedAt.getTime()).toBe(want.updatedAt.getTime());
      expect(got.lockedUntil?.getTime() ?? null).toBe(want.lockedUntil?.getTime() ?? null);
    };
    const step = async (at: Date) => {
      expected = applyFailure(expected, cfg, at);
      const got = (await recordFailures([key], at)).get(key)!;
      sameState(got, expected);
      return got;
    };
    for (let cycle = 0; cycle < 4; cycle++) {
      let s!: RateState;
      for (let i = 0; i < 5; i++) {
        now = new Date(now.getTime() + 1000);
        s = await step(now);
      }
      durations.push(s.lockedUntil!.getTime() - now.getTime());
      now = new Date(s.lockedUntil!.getTime() + 1000);
    }
    expect(durations).toEqual([5 * MIN, 15 * MIN, 60 * MIN, 60 * MIN]);

    // bloqueado: un fallo más no cambia nada; y tras 25 h sin actividad, vuelve a empezar en 5 min
    now = new Date(now.getTime() + 25 * 60 * MIN);
    let s!: RateState;
    for (let i = 0; i < 5; i++) {
      now = new Date(now.getTime() + 1000);
      s = await step(now);
    }
    expect(s.lockedUntil!.getTime() - now.getTime()).toBe(5 * MIN);
    expect(s.strikes).toBe(1);
  });

  it("un fallo mientras está bloqueado no cambia la fila", async () => {
    const key = "acctip:paridad:bloqueo";
    const t = new Date("2026-11-11T12:00:00Z");
    let s!: RateState;
    for (let i = 0; i < 5; i++) s = (await recordFailures([key], new Date(t.getTime() + i * 1000))).get(key)!;
    const again = (await recordFailures([key], new Date(t.getTime() + 60_000))).get(key)!;
    expect(again).toEqual(s);
  });
});

describe("registro", () => {
  it("éxito: 200 (no 201), PIN v2 con pepper, STORE_REGISTERED y sin PIN en la bitácora", async () => {
    const phone = newPhone();
    const res = await register(regBody(phone));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/fiao_session=/);
    const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
    expect(user.pinHashVersion).toBe(2);
    expect(user.role).toBe("OWNER");
    expect(await bcrypt.compare(PIN, user.pinHash)).toBe(false);
    expect((await login(phone, PIN)).status).toBe(200);
    const events = await prisma.authEvent.findMany({ orderBy: { createdAt: "asc" } });
    expect(events.map((e) => e.type)).toEqual(["STORE_REGISTERED", "LOGIN_OK"]);
  });

  it("PIN trivial → 400 WEAK_PIN con el mensaje para el tendero; formato malo → 400 INVALID_PIN", async () => {
    const weak = await register(regBody(newPhone(), "1234"));
    expect(weak.status).toBe(400);
    expect(await weak.json()).toEqual({ error: "Ese PIN es muy fácil de adivinar. Prueba con otro", code: "WEAK_PIN" });
    const bad = await register(regBody(newPhone(), "12"));
    expect(bad.status).toBe(400);
    expect((await bad.json()).code).toBe("INVALID_PIN");
    expect(await prisma.store.count()).toBe(0);
  });

  it("CARRERA: dos registros simultáneos del mismo celular → exactamente un 200 y un 409 (no 500)", async () => {
    const phone = newPhone();
    const [a, b] = await Promise.all([register(regBody(phone), "203.0.113.41"), register(regBody(phone), "203.0.113.42")]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await prisma.user.count({ where: { phone } })).toBe(1);
    expect(await prisma.store.count({ where: { phone } })).toBe(1);
    const loser = a.status === 409 ? a : b;
    expect((await loser.json()).code).toBe("PHONE_TAKEN");
  });

  it("los errores de VALIDACIÓN (PIN trivial, formato, celular) NO consumen el cupo de 5 registros/hora", async () => {
    const ip = "203.0.113.60";
    for (let i = 0; i < 6; i++) expect((await register(regBody(newPhone(), "1234"), ip)).status).toBe(400); // PIN trivial
    for (let i = 0; i < 3; i++) expect((await register(regBody(newPhone(), "12"), ip)).status).toBe(400); // formato
    expect((await register(regBody("123", PIN), ip)).status).toBe(400); // celular inválido
    expect(await prisma.rateLimit.count({ where: { key: { startsWith: "ipreg" } } })).toBe(0);
    for (let i = 0; i < 5; i++) expect((await register(regBody(newPhone()), ip)).status).toBe(200); // los 5 siguen disponibles
    expect((await register(regBody(newPhone()), ip)).status).toBe(429);
  });

  it("registro secuencial con celular repetido → 409", async () => {
    const phone = newPhone();
    expect((await register(regBody(phone))).status).toBe(200);
    expect((await register(regBody(phone), OTHER_IP)).status).toBe(409);
  });

  it("5 registros por hora por IP: el 6.º → 429 con Retry-After de ~1 hora", async () => {
    for (let i = 0; i < 5; i++) expect((await register(regBody(newPhone()), "203.0.113.50")).status).toBe(200);
    const sixth = await register(regBody(newPhone()), "203.0.113.50");
    expect(sixth.status).toBe(429);
    const retry = Number(sixth.headers.get("retry-after"));
    expect(retry).toBeGreaterThan(3500);
    expect(retry).toBeLessThanOrEqual(3600);
    expect((await sixth.json()).error).toBe("Demasiados intentos. Intenta de nuevo en 60 minutos");
    expect((await register(regBody(newPhone()), "203.0.113.51")).status).toBe(200); // otra IP no se ve afectada
  });
});

describe("AuthEvent: sin PIN, token ni IP en claro", () => {
  it("tras varios eventos, nada sensible aparece en la bitácora ni en las claves de RateLimit", async () => {
    const u = await mkUser();
    await login(u.phone, "000099", IP);
    const ok = await login(u.phone, u.pin, IP);
    const token = /fiao_session=([^;]+)/.exec(ok.headers.get("set-cookie") ?? "")![1];
    await register(regBody(newPhone(), "739406"), IP);
    for (let i = 0; i < 5; i++) await login("3777777777", "000099", OTHER_IP);

    const events = await prisma.authEvent.findMany();
    expect(events.length).toBeGreaterThanOrEqual(5);
    const dump = JSON.stringify(events) + JSON.stringify(await prisma.rateLimit.findMany());
    for (const secret of [PIN, "000099", "739406", token, IP, OTHER_IP, u.phone, "3777777777", "vitest-agent-secret"]) {
      expect(dump).not.toContain(secret);
    }
    for (const e of events) {
      if (e.ipHash) expect(e.ipHash).toMatch(/^[0-9a-f]{64}$/);
      expect(e.ipHash).not.toBe(hashAccount(u.phone)); // claves distintas para IP y celular
    }
    const meta = events.find((e) => e.type === "LOGIN_FAIL")!.meta as Record<string, unknown>;
    expect(meta.phoneLast4).toBe(u.phone.slice(-4));
    expect(meta.acct).toMatch(/^[0-9a-f]{64}$/);
    expect(events.find((e) => e.type === "LOGIN_OK")!.ipHash).toBe(hashIp(IP));
  });

  it("nada de esto va a la consola", async () => {
    const logs = [vi.spyOn(console, "log"), vi.spyOn(console, "info"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
    const u = await mkUser();
    await login(u.phone, "000099");
    await login(u.phone, u.pin, OTHER_IP);
    for (const l of logs) expect(l).not.toHaveBeenCalled();
  });
});

describe("limpieza oportunista", () => {
  it("borra RateLimit de >48 h y AuthEvent de >180 días; respeta lo reciente y lo bloqueado", async () => {
    const now = new Date("2026-11-11T12:00:00Z");
    const ago = (ms: number) => new Date(now.getTime() - ms);
    const H = 60 * MIN;
    await prisma.rateLimit.createMany({
      data: [
        { key: "viejo", fails: 1, updatedAt: ago(50 * H) },
        { key: "reciente", fails: 1, updatedAt: ago(1 * H) },
        { key: "limite-48h", fails: 1, updatedAt: ago(47 * H) },
        { key: "viejo-pero-bloqueado", fails: 0, updatedAt: ago(60 * H), lockedUntil: new Date(now.getTime() + 10 * MIN) },
      ],
    });
    await prisma.authEvent.createMany({
      data: [
        { type: "LOGIN_FAIL", ok: false, createdAt: ago(181 * 24 * H) },
        { type: "LOGIN_OK", ok: true, createdAt: ago(179 * 24 * H) },
        { type: "LOGIN_OK", ok: true, createdAt: ago(1 * H) },
      ],
    });
    const r = await cleanupExpired(now);
    expect(r).toEqual({ rateLimit: 1, authEvent: 1 });
    const keys = (await prisma.rateLimit.findMany()).map((x) => x.key).sort();
    expect(keys).toEqual(["limite-48h", "reciente", "viejo-pero-bloqueado"]);
    expect(await prisma.authEvent.count()).toBe(2);
  });
});

describe("sesión de usuario desactivado", () => {
  it("resolveSession cuesta UNA consulta (usuario + tienda en un JOIN)", async () => {
    const u = await mkUser();
    const { token } = await signToken({ userId: u.user.id, tokenVersion: 0 });
    queries.length = 0;
    expect(await resolveSession(token)).not.toBeNull();
    expect(queries).toHaveLength(1);
  });

  it("una sesión ya emitida deja de valer apenas el usuario se desactiva", async () => {
    const u = await mkUser();
    const { token } = await signToken({ userId: u.user.id, tokenVersion: 0 });
    expect(await resolveSession(token)).not.toBeNull();
    await prisma.user.update({ where: { id: u.user.id }, data: { isActive: false, deactivatedAt: new Date() } });
    expect(await resolveSession(token)).toBeNull();
    expect((await login(u.phone, u.pin)).status).toBe(401); // y tampoco puede entrar de nuevo
  });
});
