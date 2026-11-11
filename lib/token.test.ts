import { SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import {
  SESSION_MAX_SECONDS,
  SESSION_TTL_SECONDS,
  renewToken,
  renewalDue,
  sessionCookieName,
  sessionCookieOptions,
  signToken,
  verifyToken,
} from "./token";

const SECRET = "una-clave-de-pruebas-larga-y-aleatoria-0123456789";
const NOW = 1_800_000_000;
const DAY = 24 * 60 * 60;
const key = () => new TextEncoder().encode(SECRET);
const payloadOf = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});

describe("claims mínimos", () => {
  it("el token lleva solo sub, tv, auth_at, iat y exp: sin rol, nombre ni tienda", async () => {
    const { token } = await signToken({ userId: "u1", tokenVersion: 3, now: NOW });
    const p = payloadOf(token);
    expect(Object.keys(p).sort()).toEqual(["auth_at", "exp", "iat", "sub", "tv"]);
    expect(p.sub).toBe("u1");
    expect(p.tv).toBe(3);
    expect(p.auth_at).toBe(NOW);
    expect(p).not.toHaveProperty("role");
    expect(p).not.toHaveProperty("name");
    expect(p).not.toHaveProperty("storeId");
  });

  it("verifyToken devuelve los claims", async () => {
    const { token, maxAge } = await signToken({ userId: "u1", tokenVersion: 3, now: NOW });
    const c = await verifyToken(token, NOW + 10);
    expect(c).toEqual({ userId: "u1", tokenVersion: 3, authAt: NOW, iat: NOW, exp: NOW + 30 * DAY });
    expect(maxAge).toBe(30 * DAY);
  });
});

describe("vigencia: 30 días deslizantes con tope de 90 (D2)", () => {
  it("las constantes son las de la decisión D2", () => {
    expect(SESSION_TTL_SECONDS).toBe(30 * DAY);
    expect(SESSION_MAX_SECONDS).toBe(90 * DAY);
  });

  it("vence a los 30 días", async () => {
    const { token } = await signToken({ userId: "u1", tokenVersion: 0, now: NOW });
    expect(await verifyToken(token, NOW + 30 * DAY - 1)).not.toBeNull();
    expect(await verifyToken(token, NOW + 30 * DAY + 1)).toBeNull();
  });

  it("NO renueva mientras falte la mitad o más de la vigencia", async () => {
    const { token } = await signToken({ userId: "u1", tokenVersion: 0, now: NOW });
    const c = (await verifyToken(token, NOW))!;
    expect(renewalDue(c, NOW)).toBe(false);
    expect(renewalDue(c, NOW + 10 * DAY)).toBe(false);
    expect(renewalDue(c, NOW + 15 * DAY)).toBe(false); // falta exactamente la mitad
    expect(await renewToken(c, NOW + 10 * DAY)).toBeNull();
  });

  it("renueva cuando falta menos de la mitad, conservando tv y el login original", async () => {
    const { token } = await signToken({ userId: "u1", tokenVersion: 5, now: NOW });
    const c = (await verifyToken(token, NOW))!;
    const at = NOW + 15 * DAY + 1;
    expect(renewalDue(c, at)).toBe(true);
    const renewed = (await renewToken(c, at))!;
    const c2 = (await verifyToken(renewed.token, at))!;
    expect(c2.tokenVersion).toBe(5);
    expect(c2.authAt).toBe(NOW); // el login original NO se mueve
    expect(c2.exp).toBe(at + 30 * DAY);
    expect(renewed.maxAge).toBe(30 * DAY);
  });

  it("tope de 90 días: renovar encadenado nunca pasa de auth_at + 90 días", async () => {
    const first = await signToken({ userId: "u1", tokenVersion: 0, now: NOW });
    let c = (await verifyToken(first.token, NOW))!;
    const seen: number[] = [c.exp];
    // El usuario abre la app cada 20 días.
    for (const day of [20, 40, 60, 80]) {
      const at = NOW + day * DAY;
      const r = await renewToken(c, at);
      if (r) {
        c = (await verifyToken(r.token, at))!;
        seen.push(c.exp);
      }
    }
    expect(seen.every((e) => e <= NOW + 90 * DAY)).toBe(true);
    expect(c.exp).toBe(NOW + 90 * DAY); // llegó exactamente al tope
    expect(c.authAt).toBe(NOW);
  });

  it("ya en el tope no hay nada que renovar", async () => {
    const { token } = await signToken({ userId: "u1", tokenVersion: 0, authAt: NOW, now: NOW + 70 * DAY });
    const c = (await verifyToken(token, NOW + 70 * DAY))!;
    expect(c.exp).toBe(NOW + 90 * DAY); // min(now+30d, auth_at+90d)
    expect(renewalDue(c, NOW + 80 * DAY)).toBe(false);
    expect(await renewToken(c, NOW + 80 * DAY)).toBeNull();
  });

  it("pasado el tope de 90 días el token ya no vale", async () => {
    const { token } = await signToken({ userId: "u1", tokenVersion: 0, authAt: NOW, now: NOW + 70 * DAY });
    expect(await verifyToken(token, NOW + 89 * DAY)).not.toBeNull();
    expect(await verifyToken(token, NOW + 90 * DAY)).toBeNull();
  });

  it("un token firmado con exp más allá del tope se rechaza (aunque la firma sea buena)", async () => {
    const token = await new SignJWT({ tv: 0, auth_at: NOW })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u1")
      .setIssuedAt(NOW)
      .setExpirationTime(NOW + 100 * DAY)
      .sign(key());
    expect(await verifyToken(token, NOW + DAY)).toBeNull();
  });
});

describe("tokens inválidos", () => {
  const forge = (claims: Record<string, unknown>, opts: { sub?: string | null; alg?: string } = {}) => {
    let jwt = new SignJWT(claims)
      .setProtectedHeader({ alg: opts.alg ?? "HS256" })
      .setIssuedAt(NOW)
      .setExpirationTime(NOW + DAY);
    if (opts.sub !== null) jwt = jwt.setSubject(opts.sub ?? "u1");
    return jwt.sign(key());
  };

  it("los tokens de antes de R2 (userId/storeId/role/name, sin tv) quedan inválidos: re-login (D11)", async () => {
    const legacy = await forge({ userId: "u1", storeId: "s1", role: "OWNER", name: "Dueño" }, { sub: null });
    expect(await verifyToken(legacy, NOW + 10)).toBeNull();
    // aunque llevara sub, sin tv ni auth_at tampoco vale
    const legacy2 = await forge({ userId: "u1", storeId: "s1", role: "OWNER", name: "Dueño" });
    expect(await verifyToken(legacy2, NOW + 10)).toBeNull();
  });

  it.each([
    ["sin tv", { auth_at: NOW }],
    ["sin auth_at", { tv: 0 }],
    ["tv negativo", { tv: -1, auth_at: NOW }],
    ["tv decimal", { tv: 1.5, auth_at: NOW }],
    ["tv como texto", { tv: "0", auth_at: NOW }],
    ["auth_at como texto", { tv: 0, auth_at: "hoy" }],
  ])("rechaza un token %s", async (_n, claims) => {
    expect(await verifyToken(await forge(claims), NOW + 10)).toBeNull();
  });

  it("rechaza un token sin sub o con sub vacío", async () => {
    expect(await verifyToken(await forge({ tv: 0, auth_at: NOW }, { sub: null }), NOW + 10)).toBeNull();
    expect(await verifyToken(await forge({ tv: 0, auth_at: NOW }, { sub: "" }), NOW + 10)).toBeNull();
  });

  it("rechaza firma alterada, otro secreto y otro algoritmo", async () => {
    const { token } = await signToken({ userId: "u1", tokenVersion: 0, now: NOW });
    const tampered = token.slice(0, -2) + (token.endsWith("AA") ? "BB" : "AA");
    expect(await verifyToken(tampered, NOW + 10)).toBeNull();

    const other = await new SignJWT({ tv: 0, auth_at: NOW })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u1")
      .setIssuedAt(NOW)
      .setExpirationTime(NOW + DAY)
      .sign(new TextEncoder().encode("otro-secreto-completamente-distinto-1234567890"));
    expect(await verifyToken(other, NOW + 10)).toBeNull();

    expect(await verifyToken(await forge({ tv: 0, auth_at: NOW }, { alg: "HS512" }), NOW + 10)).toBeNull();
  });

  it("rechaza basura y alg none", async () => {
    expect(await verifyToken("", NOW)).toBeNull();
    expect(await verifyToken("no-es-un-jwt", NOW)).toBeNull();
    const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(
      JSON.stringify({ sub: "u1", tv: 0, auth_at: NOW, iat: NOW, exp: NOW + DAY })
    ).toString("base64url")}.`;
    expect(await verifyToken(none, NOW + 10)).toBeNull();
  });
});

describe("cookie", () => {
  it("httpOnly, SameSite=Lax y path / siempre; Secure solo en producción", () => {
    const dev = sessionCookieOptions(100, false);
    const prod = sessionCookieOptions(100, true);
    for (const o of [dev, prod]) {
      expect(o.httpOnly).toBe(true);
      expect(o.sameSite).toBe("lax");
      expect(o.path).toBe("/");
      expect(o.maxAge).toBe(100);
    }
    expect(dev.secure).toBe(false);
    expect(prod.secure).toBe(true);
  });

  it("en producción el nombre lleva el prefijo __Host-", () => {
    expect(sessionCookieName(true)).toBe("__Host-fiao_session");
    expect(sessionCookieName(false)).toBe("fiao_session");
  });
});
