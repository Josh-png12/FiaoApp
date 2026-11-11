// Middleware (Edge, sin BD): rutas públicas EXACTAS, Origin en métodos que modifican, token por firma
// y renovación deslizante. Se invoca la función real con NextRequest.
import { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { middleware } from "../middleware";
import { SESSION_COOKIE, signToken } from "./token";

const SECRET = "una-clave-de-pruebas-larga-y-aleatoria-0123456789";
const DAY = 24 * 60 * 60;
const nowS = () => Math.floor(Date.now() / 1000);
const HOST = "localhost:3000";
const ORIGIN = "http://localhost:3000";

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});
afterEach(() => {
  delete process.env.APP_ORIGINS;
});

const mk = (path: string, init: { method?: string; origin?: string | null; cookie?: string } = {}) => {
  const headers: Record<string, string> = { host: HOST };
  if (init.origin !== null && init.origin !== undefined) headers.origin = init.origin;
  if (init.cookie) headers.cookie = `${SESSION_COOKIE}=${init.cookie}`;
  return new NextRequest(`http://${HOST}${path}`, { method: init.method ?? "GET", headers });
};

const passes = (res: Response) => res.headers.get("x-middleware-next") === "1";
const redirectsTo = (res: Response) => (res.status >= 300 && res.status < 400 ? new URL(res.headers.get("location")!).pathname : null);
const setCookie = (res: Response) => res.headers.get("set-cookie") ?? "";

const validToken = async () => (await signToken({ userId: "u1", tokenVersion: 0 })).token;
// Token con poca vida: emitido hace 20 días (le quedan 10 de 30 → toca renovar).
const staleToken = async () => (await signToken({ userId: "u1", tokenVersion: 0, now: nowS() - 20 * DAY })).token;

describe("rutas públicas: coincidencia EXACTA", () => {
  it.each(["/login", "/registro", "/login/", "/registro/"])("%s es pública (pasa sin sesión)", async (p) => {
    expect(passes(await middleware(mk(p)))).toBe(true);
  });

  it.each(["/api/auth/login", "/api/auth/register", "/api/auth/expired"])("%s es pública", async (p) => {
    const method = p.endsWith("expired") ? "GET" : "POST";
    expect(passes(await middleware(mk(p, { method, origin: ORIGIN })))).toBe(true);
  });

  it.each(["/login-lo-que-sea", "/loginx", "/login/otra", "/registro-x", "/registros", "/registro/abc", "/loginn"])(
    "%s NO es pública: sin sesión redirige a /login",
    async (p) => {
      const res = await middleware(mk(p));
      expect(passes(res)).toBe(false);
      expect(redirectsTo(res)).toBe("/login");
    }
  );

  it.each(["/api/auth/login-x", "/api/auth/loginx", "/api/auth/register/otra", "/api/auth/logins", "/api/auth/expired-x"])(
    "%s NO es pública: da 401",
    async (p) => {
      const res = await middleware(mk(p, { method: "POST", origin: ORIGIN }));
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe("UNAUTHORIZED");
    }
  );

  it("una ruta de la app sin sesión redirige a /login y una de /api responde 401", async () => {
    expect(redirectsTo(await middleware(mk("/hoy")))).toBe("/login");
    const res = await middleware(mk("/api/clientes"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "No autorizado", code: "UNAUTHORIZED" });
  });
});

describe("Origin en POST/PUT/PATCH/DELETE sobre /api", () => {
  it.each(["POST", "PUT", "PATCH", "DELETE"])("%s con Origin ajeno → 403 BAD_ORIGIN", async (method) => {
    const res = await middleware(mk("/api/clientes", { method, origin: "https://evil.com", cookie: await validToken() }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Origen no permitido", code: "BAD_ORIGIN" });
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])("%s SIN Origin → 403", async (method) => {
    const res = await middleware(mk("/api/clientes", { method, cookie: await validToken() }));
    expect(res.status).toBe(403);
  });

  it("Origin 'null' (iframe sandbox, archivo local) → 403", async () => {
    expect((await middleware(mk("/api/clientes", { method: "POST", origin: "null", cookie: await validToken() }))).status).toBe(403);
  });

  it("también protege las rutas públicas (login con Origin ajeno → 403)", async () => {
    expect((await middleware(mk("/api/auth/login", { method: "POST", origin: "https://evil.com" }))).status).toBe(403);
    expect((await middleware(mk("/api/auth/register", { method: "POST" }))).status).toBe(403);
  });

  it("Origin propio y sesión válida → pasa", async () => {
    expect(passes(await middleware(mk("/api/clientes", { method: "POST", origin: ORIGIN, cookie: await validToken() })))).toBe(true);
  });

  it("los GET no se validan por Origin", async () => {
    expect(passes(await middleware(mk("/api/clientes", { cookie: await validToken() })))).toBe(true);
    expect((await middleware(mk("/api/clientes"))).status).toBe(401); // 401 por falta de sesión, no 403
  });

  it("con APP_ORIGINS solo valen los orígenes configurados", async () => {
    process.env.APP_ORIGINS = "https://fiao.midominio.com";
    const cookie = await validToken();
    expect((await middleware(mk("/api/clientes", { method: "POST", origin: ORIGIN, cookie }))).status).toBe(403);
    expect(passes(await middleware(mk("/api/clientes", { method: "POST", origin: "https://fiao.midominio.com", cookie })))).toBe(true);
  });
});

describe("token y sesión (solo firma: el middleware no toca la BD)", () => {
  it("con token de firma válida, /hoy pasa", async () => {
    expect(passes(await middleware(mk("/hoy", { cookie: await validToken() })))).toBe(true);
  });

  it("con cookie basura: se trata como sin sesión y se borra la cookie", async () => {
    const res = await middleware(mk("/hoy", { cookie: "basura" }));
    expect(redirectsTo(res)).toBe("/login");
    expect(setCookie(res)).toMatch(new RegExp(`${SESSION_COOKIE}=;`));
    const api = await middleware(mk("/api/clientes", { cookie: "basura" }));
    expect(api.status).toBe(401);
  });

  it("un token del formato anterior a R2 no cuenta como sesión (re-login)", async () => {
    const { SignJWT } = await import("jose");
    const legacy = await new SignJWT({ userId: "u1", storeId: "s1", role: "OWNER", name: "X" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("30d")
      .sign(new TextEncoder().encode(SECRET));
    expect(redirectsTo(await middleware(mk("/hoy", { cookie: legacy })))).toBe("/login");
  });

  it("en una página pública con firma válida manda a /hoy", async () => {
    expect(redirectsTo(await middleware(mk("/login", { cookie: await validToken() })))).toBe("/hoy");
  });

  it("/api/auth/expired deja pasar aun con firma válida (para poder borrar la cookie)", async () => {
    expect(passes(await middleware(mk("/api/auth/expired", { cookie: await validToken() })))).toBe(true);
  });
});

describe("renovación deslizante", () => {
  it("token reciente: no se renueva (no hay Set-Cookie)", async () => {
    expect(setCookie(await middleware(mk("/hoy", { cookie: await validToken() })))).toBe("");
  });

  it("token al que le queda menos de la mitad: se renueva con la cookie correcta", async () => {
    const res = await middleware(mk("/hoy", { cookie: await staleToken() }));
    const c = setCookie(res);
    expect(c).toMatch(new RegExp(`^${SESSION_COOKIE}=`));
    expect(c.toLowerCase()).toContain("httponly");
    expect(c.toLowerCase()).toContain("samesite=lax");
    expect(c).toMatch(/Max-Age=259\d{4}/); // ~30 días
  });

  it("no renueva encima de logout ni de expired (esas respuestas manejan su propia cookie)", async () => {
    const t = await staleToken();
    expect(setCookie(await middleware(mk("/api/auth/logout", { method: "POST", origin: ORIGIN, cookie: t })))).toBe("");
    expect(setCookie(await middleware(mk("/api/auth/expired", { cookie: t })))).toBe("");
  });
});
