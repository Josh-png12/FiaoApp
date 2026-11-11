// R2 paso 2: la sesión validada contra la BD y el envoltorio route(), contra Postgres real (BD de pruebas).
// Los handlers se invocan directamente con NextRequest (con su cookie), igual que lo hace Next.
import { SignJWT } from "jose";
import { NextRequest, NextResponse } from "next/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resolveSession } from "@/lib/auth";
import { route } from "@/lib/route";
import { SESSION_COOKIE, signToken } from "@/lib/token";
import { prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

const SECRET = "una-clave-de-pruebas-larga-y-aleatoria-0123456789";
let A: Seed;
let B: Seed;
let employeeA: string;

beforeAll(() => {
  process.env.JWT_SECRET = SECRET;
});
beforeAll(resetDb, 120_000);
beforeEach(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
  const emp = await prisma.user.create({
    data: { storeId: A.storeId, name: "Caja A", role: "EMPLOYEE", username: "caja", pinHash: "x" },
  });
  employeeA = emp.id;
});

const tokenFor = async (userId: string, tokenVersion = 0) => (await signToken({ userId, tokenVersion })).token;

const req = (token?: string, url = "http://localhost/api/x", init: { method?: string; body?: unknown } = {}) =>
  new NextRequest(url, {
    method: init.method ?? "GET",
    headers: { ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}), "content-type": "application/json" },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
const args = { params: Promise.resolve({}) };

// Handlers de ejemplo (los reales del Sprint 1 usarán exactamente esta forma).
const voidSale = route({ action: "sale.void" }, async ({ user, store }) =>
  NextResponse.json({ ok: true, role: user.role, name: user.name, store: store.id })
);
const listCustomers = route({ action: "customer.read" }, async ({ db, store }) => {
  const rows = await db.customer.findMany();
  return NextResponse.json({ ids: rows.map((r) => r.id), store: store.id });
});
const addPayment = route({ action: "payment.create" }, async ({ db, user }, r) => {
  const body = await r.json();
  await db.payment.create({ createdByUserId: user.id, customerId: body.customerId, amount: "1000" });
  return NextResponse.json({ ok: true });
});
const changePin = route({ action: "pin.change" }, async () => NextResponse.json({ ok: true }));
const registerSale = route({ action: "sale.create" }, async () => NextResponse.json({ ok: true }));
const boom = route({ action: "customer.read" }, async () => {
  throw new Error("detalle interno secreto de la BD");
});
const publicOne = route({ public: true }, async () => NextResponse.json({ public: true }));

describe("resolveSession: una lectura a la BD y reglas de revocación", () => {
  it("devuelve usuario y tienda LEÍDOS DE LA BD (rol, nombre, código de tienda)", async () => {
    const s = await resolveSession(await tokenFor(A.userId));
    expect(s).not.toBeNull();
    expect(s!.user).toEqual({ id: A.userId, name: "Dueño A", role: "OWNER", mustChangePin: false });
    expect(s!.store.id).toBe(A.storeId);
    expect(s!.store.code).toMatch(/^[2-9A-HJKMNP-TV-Z]{6}$/);
  });

  it("tokenVersion viejo: la sesión revocada deja de funcionar", async () => {
    const old = await tokenFor(A.userId, 0);
    expect(await resolveSession(old)).not.toBeNull();
    await prisma.user.update({ where: { id: A.userId }, data: { tokenVersion: { increment: 1 } } });
    expect(await resolveSession(old)).toBeNull();
    // Un token nuevo, con la versión vigente, sí vale (re-login).
    expect(await resolveSession(await tokenFor(A.userId, 1))).not.toBeNull();
  });

  it("un tokenVersion DISTINTO del de la BD no vale (ni mayor ni menor)", async () => {
    expect(await resolveSession(await tokenFor(A.userId, 7))).toBeNull();
  });

  it("usuario desactivado: rechazado", async () => {
    const t = await tokenFor(employeeA);
    expect(await resolveSession(t)).not.toBeNull();
    await prisma.user.update({ where: { id: employeeA }, data: { isActive: false, deactivatedAt: new Date() } });
    expect(await resolveSession(t)).toBeNull();
  });

  it("tienda desactivada: rechazado", async () => {
    const t = await tokenFor(A.userId);
    await prisma.store.update({ where: { id: A.storeId }, data: { isActive: false } });
    expect(await resolveSession(t)).toBeNull();
  });

  it("usuario inexistente: rechazado", async () => {
    expect(await resolveSession(await tokenFor("no-existe"))).toBeNull();
  });

  it("el rol cambiado en la BD se refleja SIN re-login (el token no se vuelve a emitir)", async () => {
    const t = await tokenFor(A.userId);
    expect((await resolveSession(t))!.user.role).toBe("OWNER");
    await prisma.user.update({ where: { id: A.userId }, data: { role: "EMPLOYEE", username: "ex.dueno" } });
    expect((await resolveSession(t))!.user.role).toBe("EMPLOYEE");
  });

  it("el nombre también sale de la BD, no del token", async () => {
    const t = await tokenFor(A.userId);
    await prisma.user.update({ where: { id: A.userId }, data: { name: "Nombre Nuevo" } });
    expect((await resolveSession(t))!.user.name).toBe("Nombre Nuevo");
  });

  it("token manipulado con otro rol/nombre/tienda (firma válida): se IGNORA lo del token y manda la BD", async () => {
    const now = Math.floor(Date.now() / 1000);
    const forged = await new SignJWT({ tv: 0, auth_at: now, role: "OWNER", name: "Hacker", storeId: B.storeId })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(employeeA)
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(new TextEncoder().encode(SECRET));
    const s = (await resolveSession(forged))!;
    expect(s.user.role).toBe("EMPLOYEE");
    expect(s.user.name).toBe("Caja A");
    expect(s.store.id).toBe(A.storeId); // la tienda sale de la BD (la del usuario), no del claim
  });

  it("token de formato anterior a R2 (userId/role/name): rechazado", async () => {
    const now = Math.floor(Date.now() / 1000);
    const legacy = await new SignJWT({ userId: A.userId, storeId: A.storeId, role: "OWNER", name: "Dueño A" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(new TextEncoder().encode(SECRET));
    expect(await resolveSession(legacy)).toBeNull();
  });

  it("firma alterada o basura: rechazado", async () => {
    const t = await tokenFor(A.userId);
    expect(await resolveSession(t.slice(0, -3) + "abc")).toBeNull();
    expect(await resolveSession("basura")).toBeNull();
  });
});

describe("route(): sesión, rol y errores con formato único", () => {
  it("sin cookie → 401 con { error, code }", async () => {
    const res = await voidSale(req(), args);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "No autorizado", code: "UNAUTHORIZED" });
  });

  it("OWNER puede una acción de OWNER; el handler recibe user, store y db ya resueltos", async () => {
    const res = await voidSale(req(await tokenFor(A.userId)), args);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, role: "OWNER", name: "Dueño A", store: A.storeId });
  });

  it("un EMPLOYEE recibe 403 en una acción de OWNER (anular)", async () => {
    const res = await voidSale(req(await tokenFor(employeeA)), args);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "No tienes permiso para hacer esto", code: "FORBIDDEN" });
  });

  it("el EMPLOYEE sí puede lo que la matriz le permite (registrar venta)", async () => {
    expect((await registerSale(req(await tokenFor(employeeA)), args)).status).toBe(200);
  });

  it("token con rol OWNER falsificado en el claim, de un EMPLOYEE: sigue siendo 403", async () => {
    const now = Math.floor(Date.now() / 1000);
    const forged = await new SignJWT({ tv: 0, auth_at: now, role: "OWNER" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(employeeA)
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(new TextEncoder().encode(SECRET));
    expect((await voidSale(req(forged), args)).status).toBe(403);
  });

  it("sesión revocada (tokenVersion viejo) → 401 y se limpia la cookie vieja", async () => {
    const old = await tokenFor(A.userId, 0);
    await prisma.user.update({ where: { id: A.userId }, data: { tokenVersion: 1 } });
    const res = await voidSale(req(old), args);
    expect(res.status).toBe(401);
    const sc = res.headers.get("set-cookie") ?? "";
    expect(sc).toMatch(new RegExp(`${SESSION_COOKIE}=;`));
    expect(sc).toMatch(/Max-Age=0/i);
  });

  it("empleado desactivado: su siguiente petición da 401 (cierre inmediato)", async () => {
    const t = await tokenFor(employeeA);
    expect((await registerSale(req(t), args)).status).toBe(200);
    await prisma.user.update({
      where: { id: employeeA },
      data: { isActive: false, deactivatedAt: new Date(), tokenVersion: { increment: 1 } },
    });
    expect((await registerSale(req(t), args)).status).toBe(401);
  });

  it("mustChangePin: solo se permite pin.change, lo demás da 403 PIN_CHANGE_REQUIRED", async () => {
    await prisma.user.update({ where: { id: employeeA }, data: { mustChangePin: true } });
    const t = await tokenFor(employeeA);
    const blocked = await registerSale(req(t), args);
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).code).toBe("PIN_CHANGE_REQUIRED");
    expect((await changePin(req(t), args)).status).toBe(200);
  });

  it("una ruta pública no exige sesión", async () => {
    const res = await publicOne(req(), args);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ public: true });
  });

  it("un error no controlado es 500 genérico: no filtra el detalle", async () => {
    const res = await boom(req(await tokenFor(A.userId)), args);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: "Algo salió mal. Intenta de nuevo.", code: "INTERNAL" });
    expect(JSON.stringify(body)).not.toContain("secreto");
  });
});

describe("aislamiento entre tiendas por el storeId de la SESIÓN", () => {
  it("db del handler solo ve la tienda de la sesión, aunque la URL traiga el storeId de otra", async () => {
    const t = await tokenFor(A.userId);
    const res = await listCustomers(req(t, `http://localhost/api/x?storeId=${B.storeId}`), args);
    const body = await res.json();
    expect(body.store).toBe(A.storeId);
    expect(body.ids).toEqual([A.customerId]);
    expect(body.ids).not.toContain(B.customerId);
  });

  it("lo mismo para un empleado de A: ve los clientes de A y nunca los de B", async () => {
    const res = await listCustomers(req(await tokenFor(employeeA), `http://localhost/api/x?storeId=${B.storeId}`), args);
    expect((await res.json()).ids).toEqual([A.customerId]);
  });

  it("un dueño de B ve solo lo de B (misma ruta, otra sesión)", async () => {
    const res = await listCustomers(req(await tokenFor(B.userId)), args);
    const body = await res.json();
    expect(body.store).toBe(B.storeId);
    expect(body.ids).toEqual([B.customerId]);
  });

  it("el body con storeId/clientes de otra tienda no cruza: RelatedEntityError → 422 genérico", async () => {
    const t = await tokenFor(A.userId);
    const res = await addPayment(
      req(t, "http://localhost/api/x", { method: "POST", body: { customerId: B.customerId, storeId: B.storeId } }),
      args
    );
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe("RELATED_ENTITY_NOT_FOUND");
    expect(await prisma.payment.count({ where: { storeId: B.storeId } })).toBe(0);
  });

  it("un abono propio se guarda con el autor de la sesión (storeDb recibe createdByUserId desde el handler)", async () => {
    const t = await tokenFor(employeeA);
    const res = await addPayment(
      req(t, "http://localhost/api/x", { method: "POST", body: { customerId: A.customerId } }),
      args
    );
    expect(res.status).toBe(200);
    const p = await prisma.payment.findFirstOrThrow({ where: { storeId: A.storeId } });
    expect(p.createdByUserId).toBe(employeeA);
  });
});
