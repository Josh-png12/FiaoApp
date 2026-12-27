// Sprint 2, paso 2a: agregar, ver y anular entradas de inventario.
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as productosGET } from "@/app/api/productos/route";
import * as stockRoute from "@/app/api/productos/[id]/stock/route";
import { POST as anularPOST } from "@/app/api/stock/[id]/anular/route";
import { middleware } from "@/middleware";
import { SESSION_COOKIE, signToken } from "@/lib/token";
import { call, logQueries } from "./api";
import { linea, montos, prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

let A: Seed;
let B: Seed;
let empleado: string;
let db: ReturnType<typeof logQueries>;

beforeAll(() => {
  process.env.JWT_SECRET ??= "una-clave-de-pruebas-larga-y-aleatoria-0123456789";
  db = logQueries();
});
afterAll(async () => {
  await db.restore();
});
beforeEach(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
  empleado = (await prisma.user.create({ data: { storeId: A.storeId, name: "Caja", role: "EMPLOYEE", username: "caja", pinHash: "x" } })).id;
}, 120_000);

const agregar = (userId: string, productId: string, quantity: string, extra: Record<string, unknown> = {}) =>
  call(stockRoute.POST, userId, { id: productId, body: { clientId: randomUUID(), quantity, ...extra } });
const ver = (userId: string, productId: string, query = "") =>
  call(stockRoute.GET, userId, { id: productId, path: `/api/x${query}` });
const anular = (userId: string, entryId: string, reason: unknown = "Me equivoqué") =>
  call(anularPOST, userId, { id: entryId, body: { reason } });
const producto = (id: string) => prisma.product.findUniqueOrThrow({ where: { id } });
const stockEnLista = async (userId: string, id: string) =>
  (await call(productosGET, userId)).body.products.find((p: { id: string }) => p.id === id).stock;

async function vender(quantity: string, soldAt?: Date) {
  const sale = await prisma.sale.create({
    data: { storeId: A.storeId, createdByUserId: A.userId, ...montos("CASH", "1000"), ...(soldAt ? { soldAt } : {}) },
  });
  await prisma.saleItem.create({ data: { storeId: A.storeId, saleId: sale.id, productId: A.productId, ...linea(quantity) } });
}

describe("agregar stock", () => {
  it("la primera entrada activa el inventario; las ventas anteriores no descuentan", async () => {
    await vender("7", new Date(Date.now() - 60_000));
    expect((await producto(A.productId)).trackStock).toBe(false);
    const r = await agregar(A.userId, A.productId, "10", { createdByUserId: B.userId, storeId: B.storeId });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ created: true, stock: "10", entry: { quantity: "10", totalCost: null, unitCost: null, voided: false } });
    const p = await producto(A.productId);
    expect([p.trackStock, p.trackStockSince !== null, p.unitCost]).toEqual([true, true, null]);
    const e = await prisma.stockEntry.findUniqueOrThrow({ where: { id: r.body.entry.id } });
    expect([e.storeId, e.createdByUserId]).toEqual([A.storeId, A.userId]); // de la sesión, no del body
    await vender("12");
    expect(await stockEnLista(A.userId, A.productId)).toBe("-2");
  });

  it("dos primeras entradas a la vez dejan UNA fecha de corte y suman las dos", async () => {
    const [r1, r2] = await Promise.all([agregar(A.userId, A.productId, "3"), agregar(A.userId, A.productId, "4")]);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    expect([r1.body.stock, r2.body.stock].sort()).toContain("7"); // la segunda ya vio la primera
    const since = (await producto(A.productId)).trackStockSince!;
    await agregar(A.userId, A.productId, "1");
    expect((await producto(A.productId)).trackStockSince).toEqual(since); // nunca se mueve
    expect(await stockEnLista(A.userId, A.productId)).toBe("8");
  });

  it("con costo actualiza el costo del producto; sin costo lo conserva; las líneas vendidas no cambian", async () => {
    await vender("1");
    const lineas = await prisma.saleItem.findMany();
    const r = await agregar(A.userId, A.productId, "3", { totalCost: "1000" });
    expect(r.body.entry).toMatchObject({ totalCost: "1000.00", unitCost: "333.3333" });
    expect((await producto(A.productId)).unitCost?.toString()).toBe("333.33");
    await agregar(A.userId, A.productId, "5");
    expect((await producto(A.productId)).unitCost?.toString()).toBe("333.33");
    expect(await prisma.saleItem.findMany()).toEqual(lineas);
  });

  it("es idempotente por clientId (seguido y en paralelo) aunque el producto ya esté archivado", async () => {
    const clientId = randomUUID();
    const enviar = () => agregar(A.userId, A.productId, "5", { clientId });
    const [r1, r2] = await Promise.all([enviar(), enviar()]);
    expect([r1.status, r2.status].sort()).toEqual([200, 201]);
    await prisma.product.update({ where: { id: A.productId }, data: { isActive: false } });
    const r3 = await enviar();
    expect([r3.status, r3.body.created, r3.body.stock]).toEqual([200, false, "5"]);
    expect(new Set([r1, r2, r3].map((r) => r.body.entry.id)).size).toBe(1);
    expect(await prisma.stockEntry.count()).toBe(1);
  });

  it("UNIDAD exige enteros; LIBRA y KILO aceptan hasta 3 decimales", async () => {
    for (const [q, extra, code] of [
      ["0.5", {}, "INVALID_QUANTITY"],
      ["0", {}, "INVALID_QUANTITY"],
      ["-1", {}, "INVALID_QUANTITY"],
      ["1.0005", {}, "INVALID_QUANTITY"],
      ["1", { totalCost: "0" }, "NOT_POSITIVE_AMOUNT"],
      ["100000", { totalCost: "1" }, "INVALID_AMOUNT"],
    ] as const) {
      const r = await agregar(A.userId, A.productId, q, extra);
      expect([r.status, r.body.code], q).toEqual([400, code]);
    }
    expect([await prisma.stockEntry.count(), (await producto(A.productId)).trackStock]).toEqual([0, false]);

    for (const unit of ["LIBRA", "KILO"] as const) {
      await prisma.product.update({ where: { id: A.productId }, data: { unit } });
      expect((await agregar(A.userId, A.productId, "0.125")).status).toBe(201);
    }
    expect(await stockEnLista(A.userId, A.productId)).toBe("0.25");
    // costo por unidad que no cabe en la columna
    const r = await agregar(A.userId, A.productId, "0.001", { totalCost: "20000000" });
    expect([r.status, r.body.code]).toEqual([400, "TOO_LARGE_AMOUNT"]);
  });

  it("producto archivado → 422; inexistente o de otra tienda → 404 idéntico", async () => {
    const ajeno = await agregar(A.userId, B.productId, "1");
    expect(ajeno).toEqual(await agregar(A.userId, "no-existe", "1"));
    expect(ajeno.status).toBe(404);
    await prisma.product.update({ where: { id: A.productId }, data: { isActive: false } });
    const r = await agregar(A.userId, A.productId, "1");
    expect([r.status, r.body.code]).toEqual([422, "RELATED_ENTITY_NOT_FOUND"]);
    expect(await prisma.stockEntry.count()).toBe(0);
  });
});

describe("anular una entrada", () => {
  it("baja el stock (puede quedar negativo), guarda motivo y autor, y no desactiva el inventario", async () => {
    const id = (await agregar(A.userId, A.productId, "5", { totalCost: "500" })).body.entry.id;
    await vender("2");
    const antes = await producto(A.productId);
    const r = await anular(A.userId, id);
    expect(r).toEqual({ status: 200, body: { ok: true, stock: "-2" } });
    const e = await prisma.stockEntry.findUniqueOrThrow({ where: { id } });
    expect([e.voidReason, e.voidedByUserId, e.voidedAt !== null, e.quantity.toString()]).toEqual(["Me equivoqué", A.userId, true, "5"]);
    const despues = await producto(A.productId);
    expect([despues.trackStock, despues.trackStockSince, despues.unitCost?.toString()]).toEqual([true, antes.trackStockSince, "100"]);
    expect((await ver(A.userId, A.productId)).body.entries).toEqual([expect.objectContaining({ id, voided: true, voidReason: "Me equivoqué" })]);
  });

  it("motivo obligatorio; dos anulaciones a la vez → una gana y la otra 409", async () => {
    const id = (await agregar(A.userId, A.productId, "5")).body.entry.id;
    for (const motivo of ["", "ab", null, "x".repeat(201)]) expect((await anular(A.userId, id, motivo)).status).toBe(400);
    const rs = await Promise.all([anular(A.userId, id), anular(A.userId, id)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await anular(A.userId, id)).body.code).toBe("ALREADY_VOIDED");
  });
});

describe("roles, tiendas y lista de entradas", () => {
  it("el EMPLOYEE no agrega, no ve entradas ni anula", async () => {
    const id = (await agregar(A.userId, A.productId, "5", { totalCost: "500" })).body.entry.id;
    for (const r of [await agregar(empleado, A.productId, "1"), await ver(empleado, A.productId), await anular(empleado, id)]) {
      expect([r.status, r.body.code]).toEqual([403, "FORBIDDEN"]);
      expect(JSON.stringify(r.body)).not.toMatch(/totalCost|unitCost/);
    }
    expect((await prisma.stockEntry.findUniqueOrThrow({ where: { id } })).voidedAt).toBeNull();
  });

  it("aislamiento: ver o anular lo ajeno responde igual que lo inexistente", async () => {
    const deB = (await agregar(B.userId, B.productId, "5")).body.entry.id;
    expect(await ver(A.userId, B.productId)).toEqual(await ver(A.userId, "no-existe"));
    expect((await ver(A.userId, B.productId)).status).toBe(404);
    const ajena = await anular(A.userId, deB);
    expect(ajena).toEqual(await anular(A.userId, "no-existe"));
    expect(ajena.status).toBe(404);
    expect((await prisma.stockEntry.findUniqueOrThrow({ where: { id: deB } })).voidedAt).toBeNull();
    expect((await ver(A.userId, A.productId)).body).toEqual({ entries: [], nextCursor: null });
  });

  it("30 por página, de la más reciente a la más vieja, con fechas repetidas; cursor inventado → 400", async () => {
    const base = Date.now();
    await prisma.stockEntry.createMany({
      data: Array.from({ length: 35 }, (_, i) => ({
        storeId: A.storeId, productId: A.productId, createdByUserId: A.userId, quantity: "1", enteredAt: new Date(base - Math.floor(i / 5) * 1000),
      })),
    });
    const p1 = (await ver(A.userId, A.productId)).body;
    const p2 = (await ver(A.userId, A.productId, `?cursor=${p1.nextCursor}`)).body;
    expect([p1.entries.length, p2.entries.length, p2.nextCursor]).toEqual([30, 5, null]);
    const todas = [...p1.entries, ...p2.entries];
    expect(new Set(todas.map((e) => e.id)).size).toBe(35);
    expect(todas.map((e) => e.at)).toEqual([...todas.map((e) => e.at)].sort().reverse());
    const malo = Buffer.from('["ayer","x"]').toString("base64url");
    expect((await ver(A.userId, A.productId, `?cursor=${malo}`)).body.code).toBe("INVALID_CURSOR");
  });
});

describe("viajes a la BD y Origin", () => {
  it("cumplen el presupuesto", async () => {
    let id = "";
    const viajes = {
      primera: await db.trips(async () => {
        id = (await agregar(A.userId, A.productId, "1")).body.entry.id;
      }),
      siguiente: await db.trips(() => agregar(A.userId, A.productId, "1")),
      ver: await db.trips(() => ver(A.userId, A.productId)),
      anular: await db.trips(() => anular(A.userId, id)),
    };
    process.stdout.write(`VIAJES stock ${JSON.stringify(viajes)}\n`);
    expect(viajes).toEqual({ primera: 6, siguiente: 5, ver: 1, anular: 2 });
  });

  it.each([
    ["POST", "/api/productos"],
    ["PATCH", "/api/productos/abc"],
    ["POST", "/api/productos/abc/stock"],
    ["POST", "/api/stock/abc/anular"],
  ])("%s %s: Origin ausente o ajeno → 403", async (method, path) => {
    const { token } = await signToken({ userId: A.userId, tokenVersion: 0 });
    const mk = (origin: string | null) =>
      new NextRequest(`http://localhost:3000${path}`, {
        method,
        headers: { host: "localhost:3000", cookie: `${SESSION_COOKIE}=${token}`, ...(origin === null ? {} : { origin }) },
      });
    for (const origin of [null, "https://evil.example", "null"]) {
      expect((await middleware(mk(origin))).status).toBe(403);
    }
    expect((await middleware(mk("http://localhost:3000"))).headers.get("x-middleware-next")).toBe("1");
  });
});
