// Sprint 2, paso 2b: /api/ventas. docs/SPRINT2-VENTAS.md §2.
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as abonoPOST } from "@/app/api/abonos/route";
import * as ventasRoute from "@/app/api/ventas/route";
import * as ventaRoute from "@/app/api/ventas/[id]/route";
import { POST as anularPOST } from "@/app/api/ventas/[id]/anular/route";
import { listCustomers, listMovements, updateCustomer } from "@/lib/fiados";
import { updateProduct } from "@/lib/productos";
import { addStockEntry } from "@/lib/stock";
import { SESSION_COOKIE, signToken } from "@/lib/token";
import { productPatchSchema, stockEntrySchema } from "@/lib/validators/product";
import { middleware } from "@/middleware";
import { call, logQueries } from "./api";
import { prisma, rejection, resetDb, seedTwoStores, type Seed } from "./helpers";

let A: Seed;
let B: Seed;
let empleado: string;
/** Productos de A: huevo (unidad, $700, costo $500), queso (libra, $3.500, sin costo), pan ($1.399). */
let huevo: string;
let queso: string;
let pan: string;
let db: ReturnType<typeof logQueries>;

beforeAll(() => {
  process.env.JWT_SECRET ??= "una-clave-de-pruebas-larga-y-aleatoria-0123456789";
  db = logQueries();
});
afterAll(async () => {
  await db.restore();
});

const producto = async (name: string, salePrice: string, extra: Record<string, unknown> = {}, storeId = A.storeId) =>
  (await prisma.product.create({ data: { storeId, name, salePrice, ...extra } })).id;

beforeEach(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
  await prisma.sale.deleteMany({ where: { storeId: { in: [A.storeId, B.storeId] } } }); // se quita la venta de la siembra
  empleado = (await prisma.user.create({ data: { storeId: A.storeId, name: "Caja", role: "EMPLOYEE", username: "caja", pinHash: "x" } })).id;
  huevo = await producto("Huevo", "700", { unitCost: "500" });
  queso = await producto("Queso", "3500", { unit: "LIBRA" });
  pan = await producto("Pan", "1399");
}, 120_000);

// ---------- ayudas ----------
const item = (productId: string, quantity: string, listPrice: string, unitPrice = listPrice) => ({ productId, quantity, listPrice, unitPrice });
/** Venta en efectivo de N huevos, salvo que extra diga otra cosa. */
const venta = (extra: Record<string, unknown> = {}) => ({
  clientId: randomUUID(),
  items: [item(huevo, "2", "700")],
  amount: "1400",
  cash: "1400",
  ...extra,
});
const porValor = (extra: Record<string, unknown> = {}) => ({ clientId: randomUUID(), amount: "1000", cash: "1000", ...extra });
const fiada = (amount: string, extra: Record<string, unknown> = {}) => porValor({ amount, cash: "0", credit: amount, customerId: A.customerId, ...extra });

const vender = (body: unknown, userId = A.userId) => call(ventasRoute.POST, userId, { body });
const venderOk = async (body: unknown, userId = A.userId) => {
  const r = await vender(body, userId);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const ver = (id: string, userId = A.userId) => call(ventaRoute.GET, userId, { id });
const listar = async (query = "", userId = A.userId) => (await call(ventasRoute.GET, userId, { path: `/api/ventas${query}` })).body;
const anular = (id: string, userId = A.userId, reason = "Me equivoqué") => call(anularPOST, userId, { id, body: { reason } });
const abonar = (amount: string, userId = A.userId) =>
  call(abonoPOST, userId, { body: { clientId: randomUUID(), customerId: A.customerId, amount } });
const saldo = async () => (await listCustomers(A.storeId)).customers.find((c) => c.id === A.customerId)?.balance;
const agregarStock = (productId: string, quantity: string) =>
  addStockEntry(A.storeId, A.userId, productId, stockEntrySchema.parse({ clientId: randomUUID(), quantity }));
const stockDe = async (productId: string) => {
  const [r] = (await prisma.$queryRawUnsafe(
    `SELECT (COALESCE((SELECT SUM(quantity) FROM "StockEntry" WHERE "productId" = p.id AND "voidedAt" IS NULL), 0)
       - COALESCE((SELECT SUM(i.quantity) FROM "SaleItem" i JOIN "Sale" s ON s.id = i."saleId"
                    WHERE i."productId" = p.id AND s."voidedAt" IS NULL AND s."soldAt" >= p."trackStockSince"), 0))::text AS s
       FROM "Product" p WHERE p.id = $1`,
    productId
  )) as { s: string }[];
  return Number(r.s);
};
const dbSale = (id: string) => prisma.sale.findUniqueOrThrow({ where: { id }, include: { items: { orderBy: { id: "asc" } } } });
const nada = async () => expect([await prisma.sale.count(), await prisma.saleItem.count()]).toEqual([0, 0]);

/** total guardado = Σ líneas − descuento − redondeo, y los medios suman el total. La BD no puede comprobar lo primero. */
async function cuadra(id: string) {
  const [r] = (await prisma.$queryRawUnsafe(
    `SELECT (s.total = (SELECT SUM(i.subtotal) FROM "SaleItem" i WHERE i."saleId" = s.id) - s."discountAmount" - s."roundingAmount") AS lineas,
            (s.total = s."cashAmount" + s."transferAmount" + s."creditAmount") AS medios
       FROM "Sale" s WHERE s.id = $1`,
    id
  )) as { lineas: boolean; medios: boolean }[];
  expect(r).toEqual({ lineas: true, medios: true });
}

// ---------- crear ----------
describe("crear", () => {
  it("contado con productos: copia nombre, unidad, precio y costo; autor y tienda de la sesión", async () => {
    const r = await venderOk(venta({ storeId: B.storeId, createdByUserId: B.userId, note: "  a la vecina " }));
    expect(r).toMatchObject({ ok: true, created: true, warnings: [] });
    expect(r.balance).toBeUndefined();
    expect(r.sale).toMatchObject({
      total: "1400.00", cash: "1400.00", credit: "0.00", transfer: "0.00", roundingAmount: "0.00",
      paymentType: "CASH", note: "a la vecina", totalCost: "1000.00",
      items: [{ name: "Huevo", unit: "UNIDAD", quantity: "2", listPrice: "700.00", unitPrice: "700.00", subtotal: "1400.00", unitCost: "500.0000" }],
    });
    const s = await dbSale(r.sale.id);
    expect([s.storeId, s.createdByUserId, s.totalCost?.toString()]).toEqual([A.storeId, A.userId, "1000"]);
    expect((await ver(r.sale.id)).body.sale).toEqual(r.sale); // la respuesta de crear es la misma del detalle
    await cuadra(r.sale.id);
  });

  it("efectivo con redondeo, mixta con descuento y varias líneas, y precio cambiado: siempre cuadra", async () => {
    const redondeo = await venderOk(venta({ items: [item(pan, "1", "1399")], amount: "1399", cash: "1399" }));
    expect(redondeo.sale).toMatchObject({ total: "1350.00", cash: "1350.00", roundingAmount: "49.00" });

    const mixta = await venderOk(
      venta({
        items: [item(huevo, "3", "700"), item(queso, "0.335", "3500", "3300"), item(pan, "1", "1399")],
        discount: "4",
        amount: "4601", // 2100 + 1106 + 1399 − 4
        cash: "1601",
        transfer: "1000",
        transferMethod: "NEQUI",
        credit: "2000",
        customerId: A.customerId,
      })
    );
    expect(mixta.sale).toMatchObject({
      total: "4601.00", roundingAmount: "0.00", discount: "4.00", paymentType: "MIXED", transferMethod: "NEQUI",
      customer: { id: A.customerId, name: "Cliente A" }, totalCost: null, // el queso no tiene costo
    });
    expect(mixta.sale.items.map((i: { subtotal: string; unitCost: string | null }) => [i.subtotal, i.unitCost])).toEqual([
      ["2100.00", "500.0000"], ["1106.00", null], ["1399.00", null],
    ]);
    expect(mixta.balance).toBe("2000.00");

    const redondeoConDescuento = await venderOk(
      venta({ items: [item(huevo, "2", "700"), item(pan, "1", "1399")], discount: "100", amount: "2699", cash: "2699" })
    );
    expect(redondeoConDescuento.sale).toMatchObject({ total: "2650.00", roundingAmount: "49.00", discount: "100.00" });

    for (const r of [redondeo, mixta, redondeoConDescuento]) await cuadra(r.sale.id);
  });

  it("dos líneas del mismo producto: cada una se redondea por separado y el orden se conserva", async () => {
    await prisma.product.update({ where: { id: queso }, data: { salePrice: "1500" } });
    const r = await venderOk(venta({ items: [item(queso, "0.335", "1500"), item(queso, "0.335", "1500")], amount: "1006", cash: "1006" }));
    expect(r.sale.items.map((i: { subtotal: string }) => i.subtotal)).toEqual(["503.00", "503.00"]);
    expect([r.sale.total, r.sale.roundingAmount]).toEqual(["1000.00", "6.00"]);
    await cuadra(r.sale.id);
  });

  it("por valor: sin líneas, sin costo y sin mover stock; fiada pura queda como un fiado", async () => {
    const r = await venderOk(porValor({ amount: "1049", cash: "1049" }));
    expect(r.sale).toMatchObject({ total: "1000.00", roundingAmount: "49.00", items: [], totalCost: null });
    const f = await venderOk(fiada("3000"));
    expect(f.sale).toMatchObject({ paymentType: "CREDIT", credit: "3000.00" });
    expect(f.balance).toBe("3000.00");
    expect(await saldo()).toBe("3000.00");
  });

  it.each(["NEQUI", "DAVIPLATA", "TRANSFER"])("toda por transferencia (%s): no se redondea", async (canal) => {
    const r = await venderOk(porValor({ amount: "1049", cash: "0", transfer: "1049", transferMethod: canal }));
    expect(r.sale).toMatchObject({ total: "1049.00", paymentType: canal, roundingAmount: "0.00" });
  });

  it.each([
    ["items vacío", { items: [] }, 400, "BAD_REQUEST"],
    ["101 líneas", { items: Array(101).fill({ productId: "x", quantity: "1", listPrice: "1", unitPrice: "1" }) }, 400, "BAD_REQUEST"],
    ["medios que no suman", { cash: "1300" }, 400, "PAYMENT_MISMATCH"],
    ["fiado sin cliente", { cash: "0", credit: "1400" }, 400, "CUSTOMER_REQUIRED"],
    ["canal sin transferencia", { transferMethod: "NEQUI" }, 400, "BAD_REQUEST"],
    ["transferencia sin canal", { cash: "0", transfer: "1400" }, 400, "BAD_REQUEST"],
    ["canal OTHER", { cash: "0", transfer: "1400", transferMethod: "OTHER" }, 400, "BAD_REQUEST"],
    ["monto con puntos", { amount: "1.400" }, 400, "INVALID_AMOUNT"],
    ["medio negativo", { cash: "-1" }, 400, "INVALID_AMOUNT"],
    ["total distinto", { amount: "1300", cash: "1300" }, 409, "TOTAL_MISMATCH"],
  ])("rechaza %s y no guarda nada", async (_n, extra, status, code) => {
    const r = await vender(venta(extra));
    expect([r.status, r.body.code]).toEqual([status, code]);
    await nada();
  });

  it.each([
    ["medio huevo", () => ({ items: [item(huevo, "0.5", "700")], amount: "350", cash: "350" }), 400, "INVALID_QUANTITY"],
    ["cantidad 0", () => ({ items: [item(huevo, "0", "700")] }), 400, "INVALID_QUANTITY"],
    ["subtotal 0", () => ({ items: [item(queso, "0.001", "3500", "100")], amount: "1", cash: "1" }), 400, "INVALID_QUANTITY"],
    ["descuento igual a la venta", () => ({ discount: "1400" }), 400, "INVALID_AMOUNT"],
    ["más del tope", () => ({ items: [item(huevo, "100000", "700")], amount: "1400", cash: "1400" }), 400, "TOO_LARGE_AMOUNT"],
    ["descuento en venta por valor", () => ({ items: undefined, discount: "1" }), 400, "BAD_REQUEST"],
    ["producto inexistente", () => ({ items: [item("no-existe", "1", "700")] }), 422, "RELATED_ENTITY_NOT_FOUND"],
    ["cliente inexistente", () => ({ customerId: "no-existe" }), 422, "RELATED_ENTITY_NOT_FOUND"],
  ])("rechaza %s", async (_n, extra, status, code) => {
    const r = await vender(venta(extra()));
    expect([r.status, r.body.code]).toEqual([status, code]);
    await nada();
  });

  it("PRICE_CHANGED trae los productos afectados con su precio actual", async () => {
    await prisma.product.update({ where: { id: huevo }, data: { salePrice: "800" } });
    for (const userId of [A.userId, empleado]) {
      const r = await vender(venta({ items: [item(huevo, "1", "700"), item(huevo, "1", "700"), item(pan, "1", "1399")], amount: "2799", cash: "2799" }), userId);
      expect(r.status).toBe(409);
      expect(r.body).toEqual({ code: "PRICE_CHANGED", error: expect.any(String), products: [{ id: huevo, name: "Huevo", salePrice: "800.00" }] });
    }
    await nada();
  });

  it("si falla una línea no queda venta (todo o nada)", async () => {
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION test_falla_linea() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN IF NEW."productName" = 'Pan' THEN RAISE EXCEPTION 'falla de prueba'; END IF; RETURN NEW; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER test_falla_linea BEFORE INSERT ON "SaleItem" FOR EACH ROW EXECUTE FUNCTION test_falla_linea()`);
    try {
      const r = await vender(venta({ items: [item(huevo, "1", "700"), item(pan, "1", "1399")], amount: "2099", cash: "2099" }));
      expect([r.status, r.body.code]).toEqual([500, "INTERNAL"]);
      await nada();
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER test_falla_linea ON "SaleItem"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION test_falla_linea()`);
    }
  });
});

// ---------- roles y tiendas ----------
describe("roles", () => {
  it("el EMPLOYEE vende, fía y cobra con redondeo, pero no cambia precio ni hace descuento", async () => {
    await venderOk(venta({ items: [item(pan, "1", "1399")], amount: "1399", cash: "1399" }), empleado);
    await venderOk(fiada("1000"), empleado);
    for (const extra of [
      { items: [item(huevo, "2", "700", "600")], amount: "1200", cash: "1200" },
      { items: [item(huevo, "2", "700", "800")], amount: "1600", cash: "1600" },
      { discount: "100", amount: "1300", cash: "1300" },
    ]) {
      const r = await vender(venta(extra), empleado);
      expect([r.status, r.body.code]).toEqual([403, "FORBIDDEN"]);
    }
    expect(await prisma.sale.count()).toBe(2);
  });

  it("el costo no viaja al EMPLOYEE: al crear, al reintentar, en la lista ni en el detalle", async () => {
    const body = venta();
    const creada = await venderOk(body, empleado);
    const respuestas = [creada, (await vender(body, empleado)).body, (await ver(creada.sale.id, empleado)).body, await listar("", empleado)];
    // Ni siquiera cuando la creó el dueño y el empleado reintenta con su clientId.
    const delDueno = venta();
    await venderOk(delDueno);
    respuestas.push((await vender(delDueno, empleado)).body);
    for (const r of respuestas) expect(JSON.stringify(r)).not.toMatch(/unitCost|totalCost/);
    expect((await ver(creada.sale.id)).body.sale.totalCost).toBe("1000.00");
  });

  it("el EMPLOYEE ve solo lo suyo; una ajena responde igual que una inexistente; no anula", async () => {
    const delDueno = (await venderOk(venta())).sale.id;
    const suya = (await venderOk(venta(), empleado)).sale.id;
    expect((await listar("", empleado)).sales.map((s: { id: string }) => s.id)).toEqual([suya]);
    expect((await listar()).sales).toHaveLength(2);
    const ajena = await ver(delDueno, empleado);
    expect(ajena).toEqual(await ver("no-existe", empleado));
    expect(ajena.status).toBe(404);
    const r = await anular(suya, empleado);
    expect([r.status, r.body.code]).toEqual([403, "FORBIDDEN"]);
    expect((await dbSale(suya)).voidedAt).toBeNull();
  });

  it("aislamiento: producto, cliente y venta de otra tienda responden como inexistentes", async () => {
    const productoB = await producto("De B", "700", {}, B.storeId);
    const conProducto = await vender(venta({ items: [item(productoB, "2", "700")] }));
    expect(conProducto).toEqual(await vender(venta({ items: [item("no-existe", "2", "700")] })));
    const conCliente = await vender(fiada("100", { customerId: B.customerId }));
    expect(conCliente).toEqual(await vender(fiada("100", { customerId: "no-existe" })));
    expect([conProducto.status, conCliente.status]).toEqual([422, 422]);
    await nada();

    const deB = (await venderOk(porValor(), B.userId)).sale.id;
    expect(await ver(deB)).toEqual(await ver("no-existe"));
    const anulada = await anular(deB);
    expect(anulada).toEqual(await anular("no-existe"));
    expect(anulada.status).toBe(404);
    expect((await dbSale(deB)).voidedAt).toBeNull();
    expect((await listar()).sales).toEqual([]);
    expect((await listar(`?cliente=${B.customerId}`)).sales).toEqual([]);
  });

  it("el mismo clientId en dos tiendas son dos ventas", async () => {
    const clientId = randomUUID();
    await venderOk(porValor({ clientId }));
    await venderOk(porValor({ clientId }), B.userId);
    expect(await prisma.sale.count()).toBe(2);
  });
});

// ---------- idempotencia ----------
describe("idempotencia", () => {
  it("el clientId se mira PRIMERO: precio cambiado, producto y cliente archivados → 200 con la misma venta", async () => {
    await agregarStock(huevo, "10");
    const body = venta({ cash: "400", credit: "1000", customerId: A.customerId });
    const primera = await venderOk(body);
    await prisma.product.update({ where: { id: huevo }, data: { salePrice: "900" } });
    let r = await vender(body);
    expect([r.status, r.body.created, r.body.sale.id, r.body.balance]).toEqual([200, false, primera.sale.id, "1000.00"]);
    await prisma.product.update({ where: { id: huevo }, data: { isActive: false } });
    await prisma.customer.update({ where: { id: A.customerId }, data: { isActive: false } });
    r = await vender(body);
    expect([r.status, r.body.sale]).toEqual([200, primera.sale]);
    expect([await prisma.sale.count(), await stockDe(huevo)]).toEqual([1, 8]);
  });

  it.each([
    ["contado por valor (sin bloqueos)", () => porValor()],
    ["contado con productos", () => venta()],
    ["fiada", () => fiada("500")],
  ])("en paralelo, %s: una sola venta", async (_n, crear) => {
    await agregarStock(huevo, "10");
    const body = crear();
    const rs = await Promise.all([vender(body), vender(body), vender(body)]);
    expect(rs.map((r) => r.status).sort(), JSON.stringify(rs.map((r) => r.body))).toEqual([200, 200, 201]);
    expect(new Set(rs.map((r) => r.body.sale.id)).size).toBe(1);
    expect(await prisma.sale.count()).toBe(1);
    if ("items" in body) expect(await stockDe(huevo)).toBe(8);
  });
});

// ---------- fiado, concurrencia y archivado ----------
describe("fiado y concurrencia", () => {
  it("cliente archivado: 409 solo si hay parte fiada", async () => {
    await prisma.customer.update({ where: { id: A.customerId }, data: { isActive: false } });
    const r = await vender(fiada("100"));
    expect([r.status, r.body.code]).toEqual([409, "CUSTOMER_ARCHIVED"]);
    await venderOk(porValor({ customerId: A.customerId }));
  });

  it("producto archivado → 422 y sin venta", async () => {
    await prisma.product.update({ where: { id: huevo }, data: { isActive: false } });
    const r = await vender(venta());
    expect([r.status, r.body.code]).toEqual([422, "RELATED_ENTITY_NOT_FOUND"]);
    await nada();
  });

  it("ventas fiadas y abonos a la vez: el saldo cuadra en cada respuesta", async () => {
    await venderOk(fiada("1000"));
    const rs = await Promise.all([vender(fiada("500")), abonar("1000"), vender(fiada("700")), abonar("200")]);
    expect(rs.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(await saldo()).toBe("1000.00");
  });

  it("venta fiada contra archivar: nunca queda un archivado con saldo", async () => {
    for (let i = 0; i < 3; i++) {
      await prisma.customer.update({ where: { id: A.customerId }, data: { isActive: true } });
      await prisma.sale.deleteMany({ where: { storeId: A.storeId } });
      const [r, u] = await Promise.all([vender(fiada("100")), updateCustomer(A.storeId, A.customerId, { archived: true })]);
      expect([[201, "has_balance"], [409, "ok"]]).toContainEqual([r.status, u.kind]);
    }
  });

  it("vender mientras se cambian precios, unidad, archivo y stock: sin interbloqueos y sin errores 500", async () => {
    const patch = (id: string, p: unknown) => updateProduct(A.storeId, id, productPatchSchema.parse(p)).then(() => 200);
    const dos = (a: string, pa: string, b: string, pb: string, total: string) =>
      vender(fiada(total, { items: [item(a, "1", pa), item(b, "1", pb)] }));
    const resultados = await Promise.all([
      dos(huevo, "700", pan, "1399", "2099"),
      dos(pan, "1399", huevo, "700", "2099"), // mismo par, en el orden contrario
      vender(venta()),
      patch(huevo, { salePrice: "700" }),
      patch(pan, { name: "Pan francés" }),
      agregarStock(huevo, "1").then(() => 201),
      agregarStock(pan, "1").then(() => 201),
      patch(queso, { unit: "KILO" }),
      dos(huevo, "700", queso, "3500", "4200"),
      dos(queso, "3500", pan, "1399", "4899"),
    ]);
    for (const r of resultados) {
      if (typeof r !== "number") expect([201, 409], JSON.stringify(r.body)).toContain(r.status);
    }
  });

  it("venta que espera a que se active el inventario: queda después del corte y descuenta", async () => {
    let enviada!: Promise<Awaited<ReturnType<typeof vender>>>;
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRawUnsafe(`SELECT id FROM "Product" WHERE id = $1 FOR UPDATE`, huevo);
        enviada = vender(venta());
        await new Promise((ok) => setTimeout(ok, 1500)); // la venta ya está esperando el bloqueo
        await tx.stockEntry.create({ data: { storeId: A.storeId, productId: huevo, createdByUserId: A.userId, quantity: "1" } });
        await tx.product.update({ where: { id: huevo }, data: { trackStock: true, trackStockSince: new Date() } });
      },
      { timeout: 15_000, maxWait: 10_000 }
    );
    const r = await enviada;
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const { trackStockSince } = await prisma.product.findUniqueOrThrow({ where: { id: huevo } });
    expect(new Date(r.body.sale.at).getTime()).toBeGreaterThanOrEqual(trackStockSince!.getTime());
    expect(r.body.warnings).toEqual([{ productId: huevo, name: "Huevo", stock: "-1" }]);
    expect(await stockDe(huevo)).toBe(-1);
  });

  it("una venta justo después de activar el inventario siempre descuenta", async () => {
    await agregarStock(huevo, "5");
    await venderOk(venta());
    expect(await stockDe(huevo)).toBe(3);
  });
});

// ---------- stock ----------
describe("stock", () => {
  it("permite quedar en negativo y avisa sumando las líneas; anular lo devuelve", async () => {
    await agregarStock(huevo, "3");
    const r = await venderOk(venta({ items: [item(huevo, "2", "700"), item(huevo, "2", "700")], amount: "2800", cash: "2800" }));
    expect(r.warnings).toEqual([{ productId: huevo, name: "Huevo", stock: "-1" }]);
    expect(await stockDe(huevo)).toBe(-1);
    await anular(r.sale.id);
    expect(await stockDe(huevo)).toBe(3);
  });

  it("llegar justo a 0 no avisa; sin inventario no avisa; inicial 0 sí", async () => {
    await agregarStock(huevo, "2");
    expect((await venderOk(venta())).warnings).toEqual([]);
    expect((await venderOk(venta({ items: [item(pan, "50", "1399")], amount: "69950", cash: "69950" }))).warnings).toEqual([]);
    const cero = await producto("Sal", "1000", { trackStock: true, trackStockSince: new Date() });
    expect((await venderOk(venta({ items: [item(cero, "1", "1000")], amount: "1000", cash: "1000" }))).warnings).toEqual([
      { productId: cero, name: "Sal", stock: "-1" },
    ]);
  });

  it("dos ventas simultáneas descuentan las dos", async () => {
    await agregarStock(huevo, "10");
    const rs = await Promise.all([vender(venta()), vender(venta())]);
    expect(rs.map((r) => r.status)).toEqual([201, 201]);
    expect(await stockDe(huevo)).toBe(6);
  });

  it("una venta fechada antes de activar el inventario no descuenta ni avisa", async () => {
    await agregarStock(huevo, "1");
    const r = await venderOk(venta({ occurredAt: new Date(Date.now() - 3600_000).toISOString() }));
    expect([r.warnings, await stockDe(huevo)]).toEqual([[], 1]);
  });

  it("cambiar el precio o el costo del producto no altera las ventas pasadas", async () => {
    const id = (await venderOk(venta())).sale.id;
    const antes = (await ver(id)).body;
    await prisma.product.update({ where: { id: huevo }, data: { salePrice: "9999", unitCost: "1", name: "Otro" } });
    expect((await ver(id)).body).toEqual(antes);
  });
});

// ---------- anular ----------
describe("anular", () => {
  it("guarda motivo y autor, no cambia nada más, y la segunda vez 409 (también a la vez)", async () => {
    const id = (await venderOk(venta())).sale.id;
    const antes = await dbSale(id);
    for (const motivo of ["", "ab", "x".repeat(201)]) expect((await anular(id, A.userId, motivo)).status).toBe(400);
    const rs = await Promise.all([anular(id), anular(id)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 200)!.body).toEqual({ ok: true });
    expect((await anular(id)).body.code).toBe("ALREADY_VOIDED");
    const despues = await dbSale(id);
    expect(despues).toEqual({ ...antes, voidedAt: despues.voidedAt, voidedByUserId: A.userId, voidReason: "Me equivoqué" });
    expect((await ver(id)).body.sale).toMatchObject({ voided: true, voidReason: "Me equivoqué", voidedBy: "Dueño A" });
    expect((await listar()).sales[0].voided).toBe(true);
  });

  it("con abonos (§2h): bloqueada si el saldo quedaría negativo, permitida si no", async () => {
    const id = (await venderOk(fiada("10000"))).sale.id;
    await abonar("6000");
    let r = await anular(id);
    expect([r.status, r.body.code]).toEqual([409, "WOULD_GO_NEGATIVE"]);
    expect((await dbSale(id)).voidedAt).toBeNull();
    await venderOk(fiada("8000"));
    r = await anular(id);
    expect([r.status, r.body]).toEqual([200, { ok: true, balance: "2000.00" }]);
    expect(await saldo()).toBe("2000.00");
  });

  it("anular contra abono a la vez: el saldo nunca queda negativo", async () => {
    const id = (await venderOk(fiada("1000"))).sale.id;
    const [a, b] = await Promise.all([anular(id), abonar("1000")]);
    expect([[200, 409], [409, 201]]).toContainEqual([a.status, b.status]);
    expect(await saldo()).toBe("0.00");
  });
});

// ---------- ficha del cliente ----------
describe("movimientos del cliente", () => {
  it("marca los fiados que no se anulan desde la ficha y muestra solo la parte fiada", async () => {
    const libre = (await venderOk(fiada("100"))).sale.id;
    const conProductos = (await venderOk(venta({ cash: "0", credit: "1400", customerId: A.customerId }))).sale.id;
    const parcial = (await venderOk(porValor({ cash: "700", credit: "300", customerId: A.customerId }))).sale.id;
    await abonar("50");
    const items = (await listMovements(A.storeId, A.customerId))!.items;
    const marca = Object.fromEntries(items.map((m) => [m.id, [m.amount, m.voidFromSale]]));
    expect(marca[libre]).toEqual(["100.00", false]);
    expect(marca[conProductos]).toEqual(["1400.00", true]);
    expect(marca[parcial]).toEqual(["300.00", true]);
    expect(items.find((m) => m.kind === "ABONO")!.voidFromSale).toBe(false);
  });
});

// ---------- fecha ----------
describe("fecha (§2j)", () => {
  it("nunca se rechaza: hace 10 días o ilegible quedan con fecha de hoy y marcadas; dentro de 72 h se respeta", async () => {
    const vieja = new Date(Date.now() - 10 * 24 * 3600_000).toISOString();
    const antes = Date.now();
    const r = await venderOk(porValor({ occurredAt: vieja }));
    expect(r.sale).toMatchObject({ dateNeedsReview: true, occurredAtDevice: vieja });
    expect(new Date(r.sale.at).getTime()).toBeGreaterThanOrEqual(antes);
    const s = await dbSale(r.sale.id);
    expect([s.occurredAtDevice?.toISOString(), s.soldAt.toISOString()]).toEqual([vieja, r.sale.at]);

    for (const basura of ["ayer", 123, { a: 1 }, "0000-01-01T00:00:00Z"]) {
      expect((await venderOk(porValor({ occurredAt: basura }))).sale).toMatchObject({ dateNeedsReview: true, occurredAtDevice: null });
    }
    const ayer = new Date(Date.now() - 24 * 3600_000).toISOString();
    expect((await venderOk(porValor({ occurredAt: ayer }))).sale).toMatchObject({ at: ayer, dateNeedsReview: false });
    expect((await venderOk(porValor())).sale).toMatchObject({ occurredAtDevice: null, dateNeedsReview: false });
  });
});

// ---------- lista ----------
describe("lista", () => {
  it("filtra por medio, cliente y día de Bogotá; resume las líneas", async () => {
    await venderOk(venta({ items: [item(huevo, "1", "700"), item(pan, "1", "1399"), item(queso, "1", "3500"), item(huevo, "1", "700")], amount: "6299", cash: "6299" }));
    await venderOk(porValor({ cash: "500", transfer: "500", transferMethod: "NEQUI" }));
    await venderOk(fiada("100"));
    const de = async (q: string) => (await listar(q)).sales.map((s: { total: string }) => s.total);
    expect(await de("?medio=efectivo")).toEqual(["1000.00", "6250.00"]);
    expect(await de("?medio=transferencia")).toEqual(["1000.00"]);
    expect(await de("?medio=fiado")).toEqual(["100.00"]);
    expect(await de(`?cliente=${A.customerId}`)).toEqual(["100.00"]);
    const todas = (await listar()).sales;
    expect(todas[2]).toMatchObject({ itemCount: 4, itemNames: ["Huevo", "Pan", "Queso"], createdBy: { name: "Dueño A" } });
    expect(todas[0]).toMatchObject({ itemCount: 0, itemNames: [] });
  });

  it("los límites del día son los de Bogotá", async () => {
    const insertar = (id: string, soldAt: string) =>
      prisma.sale.create({
        data: { id, storeId: A.storeId, createdByUserId: A.userId, soldAt: new Date(soldAt), paymentType: "CASH", total: "100", cashAmount: "100" },
      });
    await insertar("antes", "2026-03-10T23:59:59-05:00");
    await insertar("inicio", "2026-03-11T00:00:00-05:00");
    await insertar("fin", "2026-03-11T23:59:59-05:00");
    await insertar("despues", "2026-03-12T00:00:00-05:00");
    const ids = async (q: string) => (await listar(q)).sales.map((s: { id: string }) => s.id);
    expect(await ids("?desde=2026-03-11&hasta=2026-03-11")).toEqual(["fin", "inicio"]);
    expect(await ids("?hasta=2026-03-10")).toEqual(["antes"]);
    expect(await ids("?desde=2026-03-12")).toEqual(["despues"]);
  });

  it("30 por página con fechas repetidas, sin saltar ni repetir", async () => {
    const base = Date.now();
    await prisma.sale.createMany({
      data: Array.from({ length: 65 }, (_, i) => ({
        storeId: A.storeId, createdByUserId: A.userId, soldAt: new Date(base - Math.floor(i / 7) * 1000),
        paymentType: "CASH" as const, total: "100", cashAmount: "100",
      })),
    });
    const vistos: string[] = [];
    let cursor: string | null = null;
    let paginas = 0;
    do {
      const r: { sales: { id: string }[]; nextCursor: string | null } = (await listar(cursor ? `?cursor=${cursor}` : "")) as never;
      vistos.push(...r.sales.map((s) => s.id));
      cursor = r.nextCursor;
      paginas++;
    } while (cursor && paginas < 10);
    expect([paginas, vistos.length, new Set(vistos).size]).toEqual([3, 65, 65]);
  });

  it.each(["?medio=cheque", "?desde=ayer", "?desde=2026-02-30", "?cursor=xx", `?cursor=${Buffer.from('["ayer","x"]').toString("base64url")}`])(
    "filtro inválido %s → 400",
    async (q) => {
      expect((await call(ventasRoute.GET, A.userId, { path: `/api/ventas${q}` })).status).toBe(400);
    }
  );
});

// ---------- BD, viajes y Origin ----------
describe("CHECK de la BD con inserciones directas", () => {
  const base = () => ({ storeId: A.storeId, createdByUserId: A.userId, paymentType: "CASH" as const, total: "100", cashAmount: "100" });
  it.each([
    ["Sale_amounts_sum_chk", { cashAmount: "99", paymentType: "MIXED" as const, transferAmount: "0" }],
    ["Sale_credit_amount_customer_chk", { paymentType: "CREDIT" as const, cashAmount: "0", creditAmount: "100" }],
    ["Sale_transfer_method_chk", { transferMethod: "NEQUI" as const }],
    ["Sale_rounding_chk", { roundingAmount: "50" }],
  ])("%s", async (check, extra) => {
    const err = await rejection(prisma.sale.create({ data: { ...base(), ...extra } }));
    expect(err.message).toContain("violates check constraint");
    expect(err.message).toMatch(new RegExp(`${check}|Sale_payment_type_amounts_chk`));
  });

  it("subtotal que no es cantidad × precio", async () => {
    const sale = await prisma.sale.create({ data: base() });
    const err = await rejection(
      prisma.saleItem.create({
        data: { storeId: A.storeId, saleId: sale.id, productId: huevo, productName: "x", unit: "UNIDAD", quantity: "2", listPrice: "50", unitPrice: "50", subtotal: "99" },
      })
    );
    expect(err.message).toContain("SaleItem_subtotal_chk");
  });
});

describe("viajes a la BD (§2i) y Origin", () => {
  it("cumplen el presupuesto", async () => {
    await agregarStock(huevo, "100");
    const t: Record<string, number> = {};
    let contado = "";
    let conFiado = "";
    t.contado = await db.trips(async () => {
      contado = (await venderOk(venta({ items: [item(huevo, "1", "700"), item(pan, "1", "1399")], amount: "2099", cash: "2099" }))).sale.id;
    });
    t.fiado = await db.trips(async () => {
      conFiado = (await venderOk(venta({ cash: "0", credit: "1400", customerId: A.customerId }))).sale.id;
    });
    t.libre = await db.trips(() => venderOk(porValor()));
    t.libreFiada = await db.trips(() => venderOk(fiada("100")));
    const repetida = venta();
    const repetidaFiada = fiada("100");
    await venderOk(repetida);
    await venderOk(repetidaFiada);
    t.reintento = await db.trips(() => vender(repetida));
    t.reintentoFiado = await db.trips(() => vender(repetidaFiada));
    t.contadoConCliente = await db.trips(() => venderOk(venta({ customerId: A.customerId })));
    t.listar = await db.trips(() => listar());
    t.detalle = await db.trips(() => ver(contado));
    t.anular = await db.trips(() => anular(contado));
    t.anularFiado = await db.trips(() => anular(conFiado));
    process.stdout.write(`VIAJES ventas ${JSON.stringify(t)}\n`);
    expect(t).toEqual({ contado: 5, fiado: 6, libre: 4, libreFiada: 5, reintento: 5, reintentoFiado: 6, contadoConCliente: 6, listar: 1, detalle: 1, anular: 4, anularFiado: 5 });
  });

  it.each(["/api/ventas", "/api/ventas/abc/anular"])("POST %s: Origin ausente o ajeno → 403", async (path) => {
    const { token } = await signToken({ userId: A.userId, tokenVersion: 0 });
    const mk = (origin: string | null) =>
      new NextRequest(`http://localhost:3000${path}`, {
        method: "POST",
        headers: { host: "localhost:3000", cookie: `${SESSION_COOKIE}=${token}`, ...(origin === null ? {} : { origin }) },
      });
    for (const origin of [null, "https://evil.example", "null"]) expect((await middleware(mk(origin))).status).toBe(403);
    expect((await middleware(mk("http://localhost:3000"))).headers.get("x-middleware-next")).toBe("1");
  });
});
