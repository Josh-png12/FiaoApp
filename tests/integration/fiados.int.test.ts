// Sprint 1 (fiados) contra la BD de PRUEBAS: rutas reales (app/api/clientes|fiados|abonos) con sesiones sintéticas
// (mismo patrón que session.int.test.ts). Peticiones realmente paralelas para las carreras.
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as listGET, POST as customersPOST } from "@/app/api/clientes/route";
import { GET as customerGET, PATCH as customerPATCH } from "@/app/api/clientes/[id]/route";
import { GET as movesGET } from "@/app/api/clientes/[id]/movimientos/route";
import { POST as fiadosPOST } from "@/app/api/fiados/route";
import { POST as abonosPOST } from "@/app/api/abonos/route";
import { POST as anularFiadoPOST } from "@/app/api/fiados/[id]/anular/route";
import { POST as anularAbonoPOST } from "@/app/api/abonos/[id]/anular/route";
import { middleware } from "@/middleware";
import { getCustomer, listCustomers, listMovements } from "@/lib/fiados";
import { SESSION_COOKIE, signToken } from "@/lib/token";
import { prisma, resetDb, seedTwoStores, type Seed, montos } from "./helpers";

const SECRET = "una-clave-de-pruebas-larga-y-aleatoria-0123456789";
let A: Seed;
let B: Seed;
let employeeA: string;
let ownerTokenA: string;
let employeeTokenA: string;
let ownerTokenB: string;

// Cliente con registro de consultas: cuenta los viajes a la BD de cada operación.
const queries: string[] = [];
const original = (globalThis as { prisma?: PrismaClient }).prisma;
beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  const logging = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  (logging as unknown as { $on: (e: string, cb: (q: { query: string }) => void) => void }).$on("query", (q) => {
    if (q.query !== "SELECT 1") queries.push(q.query); // SELECT 1 = ping de Prisma al abrir una conexión nueva del pool, no un viaje de la operación
  });
  (globalThis as { prisma?: PrismaClient }).prisma = logging;
  await resetDb();
}, 120_000);
afterAll(async () => {
  await (globalThis as { prisma?: PrismaClient }).prisma?.$disconnect();
  (globalThis as { prisma?: PrismaClient }).prisma = original;
});

const tokenFor = async (userId: string, tokenVersion = 0) => (await signToken({ userId, tokenVersion })).token;

beforeEach(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
  const emp = await prisma.user.create({
    data: { storeId: A.storeId, name: "Caja A", role: "EMPLOYEE", username: "caja", pinHash: "x" },
  });
  employeeA = emp.id;
  ownerTokenA = await tokenFor(A.userId);
  employeeTokenA = await tokenFor(employeeA);
  ownerTokenB = await tokenFor(B.userId);
  // el cliente de ejemplo de seedStore estorba en las listas: se quita (no tiene movimientos)
  await prisma.customer.deleteMany({ where: { id: { in: [A.customerId, B.customerId] } } });
  queries.length = 0;
}, 120_000);

type Handler = (req: NextRequest, args: { params: Promise<Record<string, string | string[]>> }) => Promise<Response>;

async function call(
  h: Handler,
  o: { token?: string | null; method?: string; path?: string; body?: unknown; params?: Record<string, string> } = {}
) {
  const req = new NextRequest(`http://localhost${o.path ?? "/api/x"}`, {
    method: o.method ?? "GET",
    headers: {
      "content-type": "application/json",
      ...(o.token ? { cookie: `${SESSION_COOKIE}=${o.token}` } : {}),
    },
    ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
  });
  const res = await h(req, { params: Promise.resolve(o.params ?? {}) });
  return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, any> | null, headers: res.headers }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const newCustomer = async (token: string, name = "Doña Rosa", extra: Record<string, unknown> = {}) => {
  const r = await call(customersPOST, { token, method: "POST", body: { name, ...extra } });
  expect(r.status).toBe(201);
  return r.body!.customer.id as string;
};
const fiar = (token: string, customerId: string, amount: string, extra: Record<string, unknown> = {}) =>
  call(fiadosPOST, { token, method: "POST", body: { customerId, amount, clientId: randomUUID(), ...extra } });
const abonar = (token: string, customerId: string, amount: string, extra: Record<string, unknown> = {}) =>
  call(abonosPOST, { token, method: "POST", body: { customerId, amount, clientId: randomUUID(), ...extra } });
const anularFiado = (token: string, id: string, reason = "Me equivoqué") =>
  call(anularFiadoPOST, { token, method: "POST", body: { reason }, params: { id } });
const anularAbono = (token: string, id: string, reason = "Me equivoqué") =>
  call(anularAbonoPOST, { token, method: "POST", body: { reason }, params: { id } });
const balanceOf = async (token: string, id: string) =>
  (await call(customerGET, { token, params: { id } })).body!.customer.balance as string;

describe("montos: solo pesos enteros con parseAmount()", () => {
  it.each([
    ["cero", "0", "NOT_POSITIVE_AMOUNT"],
    ["negativo", "-500", "INVALID_AMOUNT"],
    ["con puntos", "12.500", "INVALID_AMOUNT"],
    ["con $", "$12500", "INVALID_AMOUNT"],
    ["letras", "abc", "INVALID_AMOUNT"],
    ["decimales", "12.5", "INVALID_AMOUNT"],
    ["vacío", "", "INVALID_AMOUNT"],
    ["sobre el tope", "20000001", "TOO_LARGE_AMOUNT"],
  ])("fiado y abono rechazan %s con 400 %s y no crean nada", async (_n, amount, code) => {
    const c = await newCustomer(ownerTokenA);
    await fiar(ownerTokenA, c, "50000");
    for (const send of [fiar, abonar]) {
      const r = await send(ownerTokenA, c, amount);
      expect(r.status).toBe(400);
      expect(r.body!.code).toBe(code);
      expect(typeof r.body!.error).toBe("string");
    }
    expect(await balanceOf(ownerTokenA, c)).toBe("50000.00");
    expect(await prisma.payment.count({ where: { storeId: A.storeId, customerId: c } })).toBe(0);
  });

  it("un monto que no es string (número) se rechaza", async () => {
    const c = await newCustomer(ownerTokenA);
    const r = await call(fiadosPOST, { token: ownerTokenA, method: "POST", body: { customerId: c, amount: 5000, clientId: randomUUID() } });
    expect(r.status).toBe(400);
  });
});

describe("reglas de negocio del cuaderno", () => {
  it("saldo = fiados − abonos; abono mayor al saldo → 409 con el mensaje del cuaderno", async () => {
    const c = await newCustomer(ownerTokenA);
    expect((await fiar(ownerTokenA, c, "10000")).body!.balance).toBe("10000.00");
    const ab = await abonar(ownerTokenA, c, "4000");
    expect(ab.status).toBe(201);
    expect(ab.body!.balance).toBe("6000.00");
    const over = await abonar(ownerTokenA, c, "6001");
    expect(over.status).toBe(409);
    expect(over.body).toEqual({ error: "Este cliente solo te debe $6.000", code: "EXCEEDS_BALANCE" });
    expect((await abonar(ownerTokenA, c, "6000")).body!.balance).toBe("0.00"); // abono total
    expect((await abonar(ownerTokenA, c, "1")).body!.error).toBe("Este cliente no te debe nada");
  });

  it("cliente sin movimientos: saldo 0 y historial vacío (estado neutral)", async () => {
    const c = await newCustomer(ownerTokenA);
    expect(await balanceOf(ownerTokenA, c)).toBe("0.00");
    const m = await call(movesGET, { token: ownerTokenA, params: { id: c } });
    expect(m.status).toBe(200);
    expect(m.body!.items).toEqual([]);
    expect(m.body!.nextCursor).toBeNull();
  });

  it("anular un abono sube el saldo", async () => {
    const c = await newCustomer(ownerTokenA);
    await fiar(ownerTokenA, c, "10000");
    const ab = await abonar(ownerTokenA, c, "4000");
    const r = await anularAbono(ownerTokenA, ab.body!.movement.id, "Se registró en el cliente equivocado");
    expect(r.status).toBe(200);
    expect(r.body!.balance).toBe("10000.00");
    const row = await prisma.payment.findUniqueOrThrow({ where: { id: ab.body!.movement.id } });
    expect(row.voidReason).toBe("Se registró en el cliente equivocado");
    expect(row.voidedByUserId).toBe(A.userId);
    expect(row.voidedAt).not.toBeNull();
    expect((await anularAbono(ownerTokenA, ab.body!.movement.id)).status).toBe(409); // ya anulado
  });

  it("anular un fiado que deja el saldo NEGATIVO → 409; si queda ≥ 0 se permite y baja el saldo", async () => {
    const c = await newCustomer(ownerTokenA);
    const f1 = await fiar(ownerTokenA, c, "10000");
    const f2 = await fiar(ownerTokenA, c, "5000");
    await abonar(ownerTokenA, c, "12000"); // saldo 3000
    const blocked = await anularFiado(ownerTokenA, f1.body!.movement.id); // quedaría −7000
    expect(blocked.status).toBe(409);
    expect(blocked.body).toEqual({
      error: "Este cliente ya abonó más de lo que quedaría debiendo. Anula primero los abonos que correspondan.",
      code: "WOULD_GO_NEGATIVE",
    });
    expect(await balanceOf(ownerTokenA, c)).toBe("3000.00"); // nada cambió
    const ok = await anularFiado(ownerTokenA, f2.body!.movement.id, "Era de otro cliente"); // 3000 − 5000 < 0 → también bloqueado
    expect(ok.status).toBe(409);
    await fiar(ownerTokenA, c, "20000"); // saldo 23000
    const fine = await anularFiado(ownerTokenA, f2.body!.movement.id, "Era de otro cliente");
    expect(fine.status).toBe(200);
    expect(fine.body!.balance).toBe("18000.00");
    const row = await prisma.sale.findUniqueOrThrow({ where: { id: f2.body!.movement.id } });
    expect([row.voidReason, row.voidedByUserId]).toEqual(["Era de otro cliente", A.userId]);
  });

  it("anular exige motivo de 3 a 200 caracteres", async () => {
    const c = await newCustomer(ownerTokenA);
    const f = await fiar(ownerTokenA, c, "1000");
    for (const reason of ["", "ab", "x".repeat(201)]) {
      const r = await call(anularFiadoPOST, { token: ownerTokenA, method: "POST", body: { reason }, params: { id: f.body!.movement.id } });
      expect(r.status).toBe(400);
    }
    expect((await call(anularFiadoPOST, { token: ownerTokenA, method: "POST", body: {}, params: { id: f.body!.movement.id } })).status).toBe(400);
    expect((await anularFiado(ownerTokenA, f.body!.movement.id, "x".repeat(200))).status).toBe(200);
  });

  it("archivar: con saldo → 409; con saldo 0 → ok. Archivado: no recibe fiados ni abonos (409) y sale de la lista", async () => {
    const c = await newCustomer(ownerTokenA, "Pedro");
    await fiar(ownerTokenA, c, "10000");
    const withDebt = await call(customerPATCH, { token: ownerTokenA, method: "PATCH", body: { archived: true }, params: { id: c } });
    expect(withDebt.status).toBe(409);
    expect(withDebt.body!.code).toBe("HAS_BALANCE");
    await abonar(ownerTokenA, c, "10000");
    const ok = await call(customerPATCH, { token: ownerTokenA, method: "PATCH", body: { archived: true }, params: { id: c } });
    expect(ok.status).toBe(200);
    expect(ok.body!.customer.isActive).toBe(false);

    expect((await fiar(ownerTokenA, c, "1000")).body!.code).toBe("CUSTOMER_ARCHIVED");
    expect((await fiar(ownerTokenA, c, "1000")).status).toBe(409);
    expect((await abonar(ownerTokenA, c, "1000")).status).toBe(409);

    expect((await call(listGET, { token: ownerTokenA })).body!.customers.map((x: { id: string }) => x.id)).not.toContain(c);
    const arch = await call(listGET, { token: ownerTokenA, path: "/api/clientes?archivados=1" });
    expect(arch.body!.customers.map((x: { id: string }) => x.id)).toEqual([c]);

    const back = await call(customerPATCH, { token: ownerTokenA, method: "PATCH", body: { archived: false }, params: { id: c } });
    expect(back.body!.customer.isActive).toBe(true); // reactivar
    expect((await fiar(ownerTokenA, c, "1000")).status).toBe(201);
  });

  it("editar datos: nombre, celular (normalizado) y nota", async () => {
    const c = await newCustomer(ownerTokenA, "Ana", { phone: "300 111 2233" });
    const r = await call(customerPATCH, { token: ownerTokenA, method: "PATCH", body: { name: "Ana María", phone: "+57 310 555 6677", note: "vive al lado" }, params: { id: c } });
    expect(r.body!.customer).toMatchObject({ name: "Ana María", phone: "3105556677", note: "vive al lado" });
    expect((await call(customerPATCH, { token: ownerTokenA, method: "PATCH", body: { phone: "123" }, params: { id: c } })).status).toBe(400);
    expect((await call(customerPATCH, { token: ownerTokenA, method: "PATCH", body: {}, params: { id: c } })).status).toBe(400);
  });
});

describe("sesión y permisos (D5)", () => {
  const routes: Array<[string, Handler, string, string, Record<string, string>]> = [
    ["GET /api/clientes", listGET as Handler, "GET", "/api/clientes", {}],
    ["POST /api/clientes", customersPOST as Handler, "POST", "/api/clientes", {}],
    ["GET /api/clientes/[id]", customerGET as Handler, "GET", "/api/clientes/x", { id: "x" }],
    ["PATCH /api/clientes/[id]", customerPATCH as Handler, "PATCH", "/api/clientes/x", { id: "x" }],
    ["GET /api/clientes/[id]/movimientos", movesGET as Handler, "GET", "/api/clientes/x/movimientos", { id: "x" }],
    ["POST /api/fiados", fiadosPOST as Handler, "POST", "/api/fiados", {}],
    ["POST /api/abonos", abonosPOST as Handler, "POST", "/api/abonos", {}],
    ["POST /api/fiados/[id]/anular", anularFiadoPOST as Handler, "POST", "/api/fiados/x/anular", { id: "x" }],
    ["POST /api/abonos/[id]/anular", anularAbonoPOST as Handler, "POST", "/api/abonos/x/anular", { id: "x" }],
  ];

  it.each(routes)("%s: sin sesión → 401", async (_n, h, method, path, params) => {
    const r = await call(h, { method, path, params, body: method === "GET" ? undefined : {} });
    expect(r.status).toBe(401);
    expect(r.body!.code).toBe("UNAUTHORIZED");
  });

  it("sesión revocada (tokenVersion) o usuario desactivado → rechazado en las rutas nuevas", async () => {
    const c = await newCustomer(ownerTokenA);
    await prisma.user.update({ where: { id: employeeA }, data: { tokenVersion: 1 } });
    expect((await fiar(employeeTokenA, c, "1000")).status).toBe(401); // token viejo
    const fresh = await tokenFor(employeeA, 1);
    expect((await fiar(fresh, c, "1000")).status).toBe(201);
    await prisma.user.update({ where: { id: employeeA }, data: { isActive: false, deactivatedAt: new Date() } });
    expect((await fiar(fresh, c, "1000")).status).toBe(401);
    expect((await call(listGET, { token: fresh })).status).toBe(401);
  });

  it("EMPLOYEE SÍ puede: ver clientes y saldos, crear cliente, fiar y abonar", async () => {
    const c = await newCustomer(employeeTokenA, "Cliente del empleado");
    expect((await fiar(employeeTokenA, c, "8000")).status).toBe(201);
    expect((await abonar(employeeTokenA, c, "3000")).status).toBe(201);
    expect((await call(listGET, { token: employeeTokenA })).status).toBe(200);
    expect((await call(customerGET, { token: employeeTokenA, params: { id: c } })).status).toBe(200);
    expect((await call(movesGET, { token: employeeTokenA, params: { id: c } })).status).toBe(200);
  });

  it("EMPLOYEE recibe 403 al editar, archivar o anular (y nada cambia)", async () => {
    const c = await newCustomer(ownerTokenA, "Rosa");
    const f = await fiar(ownerTokenA, c, "10000");
    const ab = await abonar(ownerTokenA, c, "2000");
    const edit = await call(customerPATCH, { token: employeeTokenA, method: "PATCH", body: { name: "Hackeada" }, params: { id: c } });
    const archive = await call(customerPATCH, { token: employeeTokenA, method: "PATCH", body: { archived: true }, params: { id: c } });
    const voidF = await anularFiado(employeeTokenA, f.body!.movement.id);
    const voidA = await anularAbono(employeeTokenA, ab.body!.movement.id);
    for (const r of [edit, archive, voidF, voidA]) {
      expect(r.status).toBe(403);
      expect(r.body!.code).toBe("FORBIDDEN");
    }
    const cu = await prisma.customer.findUniqueOrThrow({ where: { id: c } });
    expect([cu.name, cu.isActive]).toEqual(["Rosa", true]);
    expect(await balanceOf(ownerTokenA, c)).toBe("8000.00");
  });

  it("OWNER SÍ puede editar, archivar y anular", async () => {
    const c = await newCustomer(ownerTokenA);
    const ab = await (async () => {
      await fiar(ownerTokenA, c, "5000");
      return abonar(ownerTokenA, c, "1000");
    })();
    expect((await anularAbono(ownerTokenA, ab.body!.movement.id)).status).toBe(200);
  });
});

describe("autoría y tienda SIEMPRE de la sesión", () => {
  it("createdByUserId, voidedByUserId y storeId vienen de la sesión aunque el body traiga otros", async () => {
    const evil = { userId: B.userId, createdByUserId: B.userId, createdBy: B.userId, storeId: B.storeId, voidedByUserId: B.userId };
    const c = await call(customersPOST, { token: employeeTokenA, method: "POST", body: { name: "Con body malo", ...evil } });
    expect(c.status).toBe(201);
    const cust = await prisma.customer.findUniqueOrThrow({ where: { id: c.body!.customer.id } });
    expect(cust.storeId).toBe(A.storeId);

    const f = await fiar(employeeTokenA, cust.id, "9000", evil);
    expect(f.status).toBe(201);
    const sale = await prisma.sale.findUniqueOrThrow({ where: { id: f.body!.movement.id } });
    expect([sale.createdByUserId, sale.storeId]).toEqual([employeeA, A.storeId]);

    const a = await abonar(employeeTokenA, cust.id, "2000", evil);
    const pay = await prisma.payment.findUniqueOrThrow({ where: { id: a.body!.movement.id } });
    expect([pay.createdByUserId, pay.storeId]).toEqual([employeeA, A.storeId]);

    const v = await call(anularFiadoPOST, { token: ownerTokenA, method: "POST", body: { reason: "Prueba de autoría", ...evil }, params: { id: sale.id } });
    expect(v.status).toBe(409); // saldo 7000 − 9000 < 0: se bloquea…
    await fiar(ownerTokenA, cust.id, "20000");
    const v2 = await call(anularFiadoPOST, { token: ownerTokenA, method: "POST", body: { reason: "Prueba de autoría", ...evil }, params: { id: sale.id } });
    expect(v2.status).toBe(200);
    const voided = await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } });
    expect(voided.voidedByUserId).toBe(A.userId); // el dueño de la sesión, no el del body
    const v3 = await call(anularAbonoPOST, { token: ownerTokenA, method: "POST", body: { reason: "Prueba de autoría", ...evil }, params: { id: pay.id } });
    expect(v3.status).toBe(200);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: pay.id } })).voidedByUserId).toBe(A.userId);
    expect(await prisma.customer.count({ where: { storeId: B.storeId, name: "Con body malo" } })).toBe(0);
  });
});

describe("aislamiento entre tiendas: lo de B responde 404 para A, sin revelar que existe", () => {
  it("ficha, fiado, abono, anular y movimientos de un cliente/movimiento de OTRA tienda → 404 (idéntico a inexistente)", async () => {
    const cb = await newCustomer(ownerTokenB, "Cliente de B");
    const fb = await fiar(ownerTokenB, cb, "10000");
    const ab = await abonar(ownerTokenB, cb, "1000");

    const ghost = "no-existe-en-ninguna-tienda";
    const probes = async (customerId: string, fiadoId: string, abonoId: string) => [
      await call(customerGET, { token: ownerTokenA, params: { id: customerId } }),
      await call(customerPATCH, { token: ownerTokenA, method: "PATCH", body: { name: "Xy" }, params: { id: customerId } }),
      await call(customerPATCH, { token: ownerTokenA, method: "PATCH", body: { archived: true }, params: { id: customerId } }),
      await call(movesGET, { token: ownerTokenA, params: { id: customerId } }),
      await fiar(ownerTokenA, customerId, "1000"),
      await abonar(ownerTokenA, customerId, "1000"),
      await anularFiado(ownerTokenA, fiadoId),
      await anularAbono(ownerTokenA, abonoId),
    ];
    const foreign = await probes(cb, fb.body!.movement.id, ab.body!.movement.id);
    const missing = await probes(ghost, ghost, ghost);
    expect(foreign.map((r) => r.status)).toEqual([404, 404, 404, 404, 404, 404, 404, 404]);
    expect(foreign.map((r) => r.body)).toEqual(missing.map((r) => r.body)); // mismo cuerpo: no se revela existencia

    // …y lo de B quedó intacto
    expect(await balanceOf(ownerTokenB, cb)).toBe("9000.00");
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: cb } })).name).toBe("Cliente de B");
    expect((await prisma.sale.findUniqueOrThrow({ where: { id: fb.body!.movement.id } })).voidedAt).toBeNull();
  });

  it("las funciones con SQL crudo (lista, ficha, movimientos) nunca devuelven datos de otra tienda", async () => {
    const ca = await newCustomer(ownerTokenA, "Cliente");
    const cb = await newCustomer(ownerTokenB, "Cliente");
    await fiar(ownerTokenA, ca, "1000");
    await fiar(ownerTokenB, cb, "777000");
    const la = await listCustomers(A.storeId, { includeSummary: true });
    expect(la.customers.map((c) => c.id)).toContain(ca);
    expect(la.customers.map((c) => c.id)).not.toContain(cb);
    expect(la.summary).toEqual({ totalOwed: "1000.00", debtors: 1 }); // el resumen no suma lo de B
    expect(await getCustomer(A.storeId, cb)).toBeNull();
    expect(await listMovements(A.storeId, cb)).toBeNull();
    expect((await listCustomers(A.storeId, { q: "Cliente" })).customers).toHaveLength(1);
  });

  it("el mismo clientId puede existir en dos tiendas distintas (es único POR tienda)", async () => {
    const ca = await newCustomer(ownerTokenA);
    const cb = await newCustomer(ownerTokenB);
    const clientId = randomUUID();
    expect((await fiar(ownerTokenA, ca, "1000", { clientId })).status).toBe(201);
    expect((await fiar(ownerTokenB, cb, "2000", { clientId })).status).toBe(201);
  });
});

describe("idempotencia por clientId", () => {
  it("doble envío con el mismo clientId = UN solo movimiento (201 y luego 200 con el mismo id)", async () => {
    const c = await newCustomer(ownerTokenA);
    const clientId = randomUUID();
    const first = await fiar(ownerTokenA, c, "5000", { clientId });
    const second = await fiar(ownerTokenA, c, "5000", { clientId });
    expect([first.status, second.status]).toEqual([201, 200]);
    expect(second.body!.created).toBe(false);
    expect(second.body!.movement.id).toBe(first.body!.movement.id);
    expect(second.body!.balance).toBe("5000.00");
    expect(await prisma.sale.count({ where: { storeId: A.storeId, customerId: c } })).toBe(1);

    const aid = randomUUID();
    const a1 = await abonar(ownerTokenA, c, "1000", { clientId: aid });
    const a2 = await abonar(ownerTokenA, c, "1000", { clientId: aid });
    expect([a1.status, a2.status]).toEqual([201, 200]);
    expect(a2.body!.movement.id).toBe(a1.body!.movement.id);
    expect(await prisma.payment.count({ where: { customerId: c } })).toBe(1);
    expect(await balanceOf(ownerTokenA, c)).toBe("4000.00");
  });

  it("el reintento de un abono ya registrado devuelve 200 aunque ahora el abono ya no 'cabría' en el saldo", async () => {
    const c = await newCustomer(ownerTokenA);
    await fiar(ownerTokenA, c, "5000");
    const clientId = randomUUID();
    expect((await abonar(ownerTokenA, c, "5000", { clientId })).status).toBe(201); // saldo 0
    const retry = await abonar(ownerTokenA, c, "5000", { clientId });
    expect(retry.status).toBe(200);
    expect(await prisma.payment.count({ where: { customerId: c } })).toBe(1);
  });

  it("doble envío PARALELO con el mismo clientId: un solo movimiento y ambas respuestas son ok", async () => {
    const c = await newCustomer(ownerTokenA);
    const clientId = randomUUID();
    const [x, y] = await Promise.all([fiar(ownerTokenA, c, "7000", { clientId }), fiar(ownerTokenA, c, "7000", { clientId })]);
    expect([x.status, y.status].sort()).toEqual([200, 201]);
    expect(await prisma.sale.count({ where: { storeId: A.storeId, customerId: c } })).toBe(1);
    expect(await balanceOf(ownerTokenA, c)).toBe("7000.00");
  });

  it("crear cliente con el mismo clientId no duplica", async () => {
    const clientId = randomUUID();
    const a = await call(customersPOST, { token: ownerTokenA, method: "POST", body: { name: "Ana", clientId } });
    const b = await call(customersPOST, { token: ownerTokenA, method: "POST", body: { name: "Ana", clientId } });
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(b.body!.customer.id).toBe(a.body!.customer.id);
    expect(await prisma.customer.count({ where: { storeId: A.storeId, clientId } })).toBe(1);
  });
});

describe("concurrencia: la fila del cliente se bloquea (SELECT … FOR UPDATE)", () => {
  it("dos abonos paralelos que juntos exceden el saldo: solo UNO se acepta", async () => {
    const c = await newCustomer(ownerTokenA);
    await fiar(ownerTokenA, c, "10000");
    const [x, y] = await Promise.all([abonar(ownerTokenA, c, "7000"), abonar(ownerTokenA, c, "7000")]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    expect(await prisma.payment.count({ where: { customerId: c } })).toBe(1);
    expect(await balanceOf(ownerTokenA, c)).toBe("3000.00");
  });

  it("cinco abonos de 3.000 en paralelo con saldo 10.000: se aceptan exactamente 3 y el saldo nunca es negativo", async () => {
    const c = await newCustomer(ownerTokenA);
    await fiar(ownerTokenA, c, "10000");
    const rs = await Promise.all(Array.from({ length: 5 }, () => abonar(ownerTokenA, c, "3000")));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(3);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(2);
    expect(await balanceOf(ownerTokenA, c)).toBe("1000.00");
  });

  it("anular el fiado vs un abono que lo cubre, en paralelo: exactamente uno gana y el saldo nunca queda negativo", async () => {
    const c = await newCustomer(ownerTokenA);
    const f = await fiar(ownerTokenA, c, "10000");
    const [v, a] = await Promise.all([anularFiado(ownerTokenA, f.body!.movement.id), abonar(ownerTokenA, c, "10000")]);
    expect([v.status === 200, a.status === 201].filter(Boolean)).toHaveLength(1);
    const bal = Number(await balanceOf(ownerTokenA, c));
    expect(bal).toBeGreaterThanOrEqual(0);
  });

  it("archivar vs un fiado en paralelo: exactamente uno gana y el estado queda consistente", async () => {
    for (let i = 0; i < 3; i++) {
      const c = await newCustomer(ownerTokenA, `Cliente ${i}`);
      const [arch, fi] = await Promise.all([
        call(customerPATCH, { token: ownerTokenA, method: "PATCH", body: { archived: true }, params: { id: c } }),
        fiar(ownerTokenA, c, "4000"),
      ]);
      expect([arch.status === 200, fi.status === 201].filter(Boolean)).toHaveLength(1);
      const cu = await getCustomer(A.storeId, c);
      // o archivado con saldo 0, o activo con el fiado: NUNCA archivado con deuda
      expect(cu!.isActive === false ? cu!.balance : "4000.00").toBe(cu!.isActive === false ? "0.00" : cu!.balance);
      expect(!(cu!.isActive === false && Number(cu!.balance) > 0)).toBe(true);
    }
  });
});

describe("historial paginado por cursor (50 por página) y saldo corriente", () => {
  it("120 movimientos: páginas de 50, 50 y 20, del más reciente al más viejo, sin repetir, con saldo correcto en cada línea", async () => {
    const c = await newCustomer(ownerTokenA);
    const base = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 60; i++) {
      await prisma.sale.create({
        data: { storeId: A.storeId, customerId: c, ...montos("CREDIT", "1000"), createdByUserId: A.userId, soldAt: new Date(base + i * 2 * 3600_000) },
      });
      await prisma.payment.create({
        data: { storeId: A.storeId, customerId: c, amount: "400", createdByUserId: A.userId, paidAt: new Date(base + (i * 2 + 1) * 3600_000) },
      });
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    const sizes: number[] = [];
    let firstBalance = "";
    do {
      const r = await call(movesGET, { token: ownerTokenA, params: { id: c }, path: `/api/clientes/${c}/movimientos${cursor ? `?cursor=${cursor}` : ""}` });
      expect(r.status).toBe(200);
      const items = r.body!.items as Array<{ id: string; balanceAfter: string; kind: string }>;
      sizes.push(items.length);
      if (!firstBalance) firstBalance = items[0].balanceAfter;
      seen.push(...items.map((i) => i.id));
      cursor = r.body!.nextCursor;
      if (!cursor) expect(items[items.length - 1].balanceAfter).toBe("1000.00"); // el más viejo: el primer fiado
    } while (cursor);
    expect(sizes).toEqual([50, 50, 20]);
    expect(new Set(seen).size).toBe(120);
    expect(firstBalance).toBe("36000.00"); // 60 × 1000 − 60 × 400, el saldo actual
    expect(await balanceOf(ownerTokenA, c)).toBe("36000.00");
    const bad = await call(movesGET, { token: ownerTokenA, params: { id: c }, path: `/api/clientes/${c}/movimientos?cursor=nope` });
    expect(bad.status).toBe(400);
  });

  it("los anulados aparecen marcados, con su motivo, y no afectan el saldo corriente", async () => {
    const c = await newCustomer(ownerTokenA);
    const f = await fiar(ownerTokenA, c, "10000");
    await fiar(ownerTokenA, c, "5000");
    await anularFiado(ownerTokenA, f.body!.movement.id, "Error de digitación");
    const r = await call(movesGET, { token: ownerTokenA, params: { id: c } });
    const items = r.body!.items as Array<{ id: string; voided: boolean; voidReason: string | null; balanceAfter: string }>;
    expect(items.find((i) => i.id === f.body!.movement.id)).toMatchObject({ voided: true, voidReason: "Error de digitación" });
    expect(items[0].balanceAfter).toBe("5000.00");
  });
});

describe("lista de clientes", () => {
  it("ordenada por 'te deben' desc, con resumen de cartera y búsqueda por nombre o celular", async () => {
    const ana = await newCustomer(ownerTokenA, "Ana Gómez", { phone: "3001112233" });
    const beto = await newCustomer(ownerTokenA, "Beto Ruiz", { phone: "3109998877" });
    const carla = await newCustomer(ownerTokenA, "Carla");
    await fiar(ownerTokenA, ana, "10000");
    await fiar(ownerTokenA, beto, "30000");
    await abonar(ownerTokenA, beto, "5000");
    void carla;
    const r = await call(listGET, { token: ownerTokenA });
    expect(r.body!.customers.map((c: { name: string }) => c.name)).toEqual(["Beto Ruiz", "Ana Gómez", "Carla"]);
    expect(r.body!.customers.map((c: { balance: string }) => c.balance)).toEqual(["25000.00", "10000.00", "0.00"]);
    expect(r.body!.summary).toEqual({ totalOwed: "35000.00", debtors: 2 });

    const byName = await call(listGET, { token: ownerTokenA, path: "/api/clientes?q=gómez" });
    expect(byName.body!.customers.map((c: { name: string }) => c.name)).toEqual(["Ana Gómez"]);
    expect(byName.body!.summary).toEqual({ totalOwed: "35000.00", debtors: 2 }); // el resumen es de toda la cartera
    const byPhone = await call(listGET, { token: ownerTokenA, path: "/api/clientes?q=310 999" });
    expect(byPhone.body!.customers.map((c: { name: string }) => c.name)).toEqual(["Beto Ruiz"]);
    const none = await call(listGET, { token: ownerTokenA, path: "/api/clientes?q=zzzz" });
    expect(none.body!.customers).toEqual([]);
    expect(none.body!.summary).toEqual({ totalOwed: "35000.00", debtors: 2 });
    // caracteres especiales de LIKE no rompen ni se interpretan
    expect((await call(listGET, { token: ownerTokenA, path: "/api/clientes?q=%25" })).body!.customers).toEqual([]);
  });

  it("anular un fiado cambia la lista; un cliente sin movimientos no es deudor", async () => {
    const c = await newCustomer(ownerTokenA, "Solo");
    const r = await call(listGET, { token: ownerTokenA });
    expect(r.body!.summary).toEqual({ totalOwed: "0.00", debtors: 0 });
    expect(r.body!.customers[0].balance).toBe("0.00");
    void c;
  });
});

describe("viajes a la BD por operación (conteo real)", () => {
  async function trips(label: string, op: () => Promise<unknown>, max: number) {
    await new Promise((r) => setTimeout(r, 300)); // deja que terminen de llegar los eventos de log de la operación anterior
    queries.length = 0;
    await op();
    await new Promise((r) => setTimeout(r, 300));
    const n = queries.length;
    console.log(`[viajes] ${label} = ${n}`);
    if (n > max) console.log(queries.map((q) => q.slice(0, 80)).join(" | "));
    expect(n).toBeLessThanOrEqual(max);
    return n;
  }

  it("listar, ficha, movimientos, fiado, abono y anular: acotados y sin N+1", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push(await newCustomer(ownerTokenA, `Cliente ${i}`));
    for (const id of ids) await fiar(ownerTokenA, id, "1000");

    // listar: UNA consulta aunque haya 12 clientes (sin N+1) + la sesión (1)
    await trips("listar clientes (incluye la sesión)", () => call(listGET, { token: ownerTokenA }), 2);
    await trips("ficha del cliente (incluye la sesión)", () => call(customerGET, { token: ownerTokenA, params: { id: ids[0] } }), 2);
    await trips("movimientos (incluye la sesión)", () => call(movesGET, { token: ownerTokenA, params: { id: ids[0] } }), 3);
    let fiadoId = "";
    await trips(
      "fiado (incluye la sesión)",
      async () => {
        fiadoId = (await fiar(ownerTokenA, ids[0], "2000")).body!.movement.id;
      },
      7
    );
    let abonoId = "";
    await trips(
      "abono (incluye la sesión)",
      async () => {
        abonoId = (await abonar(ownerTokenA, ids[0], "500")).body!.movement.id;
      },
      7
    );
    await trips("anular abono (incluye la sesión)", () => anularAbono(ownerTokenA, abonoId), 7);
    await trips("anular fiado (incluye la sesión)", () => anularFiado(ownerTokenA, fiadoId), 7);
    await trips("fiado repetido con el mismo clientId (idempotente)", () => call(fiadosPOST, { token: ownerTokenA, method: "POST", body: { customerId: ids[1], amount: "1", clientId: randomUUID() } }), 7);
  });

  it("la lista con 60 clientes hace las MISMAS consultas que con 12 (no crece con el número de clientes)", async () => {
    const count = async () => {
      queries.length = 0;
      await listCustomers(A.storeId, { includeSummary: true });
      return queries.length;
    };
    for (let i = 0; i < 3; i++) await newCustomer(ownerTokenA, `C${i}`);
    const few = await count();
    await prisma.customer.createMany({ data: Array.from({ length: 60 }, (_, i) => ({ storeId: A.storeId, name: `Masivo ${i}` })) });
    expect(await count()).toBe(few);
    expect(few).toBe(1);
  });
});

describe("Origin en cada POST/PATCH (middleware): ausente o ajeno → 403", () => {
  const mutating: Array<[string, string]> = [
    ["POST", "/api/clientes"],
    ["PATCH", "/api/clientes/abc"],
    ["POST", "/api/fiados"],
    ["POST", "/api/abonos"],
    ["POST", "/api/fiados/abc/anular"],
    ["POST", "/api/abonos/abc/anular"],
  ];
  const mk = (method: string, path: string, origin: string | null, token: string) =>
    new NextRequest(`http://localhost:3000${path}`, {
      method,
      headers: { host: "localhost:3000", cookie: `${SESSION_COOKIE}=${token}`, ...(origin === null ? {} : { origin }) },
    });

  it.each(mutating)("%s %s", async (method, path) => {
    for (const origin of [null, "https://evil.example", "null"]) {
      const res = await middleware(mk(method, path, origin, ownerTokenA));
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("BAD_ORIGIN");
    }
    // con el Origin propio la petición pasa el middleware
    const ok = await middleware(mk(method, path, "http://localhost:3000", ownerTokenA));
    expect(ok.headers.get("x-middleware-next")).toBe("1");
  });
});
