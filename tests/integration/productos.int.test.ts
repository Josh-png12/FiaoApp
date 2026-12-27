// Sprint 2, paso 2a: catálogo (/api/productos).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/productos/route";
import * as porId from "@/app/api/productos/[id]/route";
import { call, logQueries } from "./api";
import { linea, montos, prisma, rejection, resetDb, seedTwoStores, type Seed } from "./helpers";

let A: Seed;
let B: Seed;
let empleado: string;
let db: ReturnType<typeof logQueries>;

beforeAll(() => {
  db = logQueries();
});
afterAll(async () => {
  await db.restore();
});
beforeEach(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
  empleado = (await prisma.user.create({ data: { storeId: A.storeId, name: "Caja", role: "EMPLOYEE", username: "caja", pinHash: "x" } })).id;
  await prisma.product.deleteMany({ where: { storeId: { in: [A.storeId, B.storeId] } } }); // se quita el de la siembra
}, 120_000);

const nuevo = (extra: Record<string, unknown> = {}) => ({
  clientId: randomUUID(),
  name: "Arroz",
  salePrice: "2200",
  unit: "UNIDAD",
  ...extra,
});
const crear = (userId: string, extra: Record<string, unknown> = {}) => call(POST, userId, { body: nuevo(extra) });
const crearOk = async (userId: string, extra: Record<string, unknown> = {}) => {
  const r = await crear(userId, extra);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.product.id as string;
};
const editar = (userId: string, id: string, body: unknown) => call(porId.PATCH, userId, { method: "PATCH", id, body });
const listar = async (userId: string, query = "") => (await call(GET, userId, { path: `/api/productos${query}` })).body;
const nombres = (r: { products: { name: string }[] }) => r.products.map((p) => p.name);

async function vender(s: Seed, userId: string, productId: string, quantity: string, extra: Record<string, unknown> = {}) {
  const sale = await prisma.sale.create({
    data: { storeId: s.storeId, createdByUserId: userId, ...montos("CASH", "1000"), ...extra },
  });
  await prisma.saleItem.create({ data: { storeId: s.storeId, saleId: sale.id, productId, ...linea(quantity) } });
  return sale.id;
}

describe("crear", () => {
  it("sin existencias: no lleva inventario y sin costo queda null, nunca 0", async () => {
    const r = await crear(A.userId);
    expect(r.status).toBe(201);
    expect(r.body.product).toMatchObject({ name: "Arroz", salePrice: "2200.00", unitCost: null, stock: null, isActive: true });
    const p = await prisma.product.findUniqueOrThrow({ where: { id: r.body.product.id } });
    expect([p.unitCost, p.trackStock, p.trackStockSince]).toEqual([null, false, null]);
    expect(await prisma.stockEntry.count()).toBe(0);
  });

  it("con existencias y costo: entrada con autor de la sesión y costo del lote", async () => {
    const id = await crearOk(A.userId, { unit: "LIBRA", initialStock: "2.5", unitCost: "3000", createdByUserId: B.userId, storeId: B.storeId });
    const entry = await prisma.stockEntry.findFirstOrThrow({ where: { productId: id } });
    expect([entry.storeId, entry.createdByUserId, entry.quantity.toString(), entry.totalCost?.toString(), entry.unitCost?.toString()]).toEqual(
      [A.storeId, A.userId, "2.5", "7500", "3000"]
    );
    expect((await listar(A.userId)).products[0]).toMatchObject({ stock: "2.5", unitCost: "3000.00" });
  });

  it("con existencias 0: lleva inventario sin entrada; sin costo la entrada va con null", async () => {
    const cero = await crearOk(A.userId, { initialStock: "0" });
    expect(await prisma.stockEntry.count({ where: { productId: cero } })).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: cero } })).trackStock).toBe(true);
    const id = await crearOk(A.userId, { name: "Sal", initialStock: "4" });
    const entry = await prisma.stockEntry.findFirstOrThrow({ where: { productId: id } });
    expect([entry.totalCost, entry.unitCost]).toEqual([null, null]);
  });

  it("es idempotente por clientId, también en paralelo", async () => {
    const body = nuevo({ initialStock: "3" });
    const [r1, r2] = await Promise.all([call(POST, A.userId, { body }), call(POST, A.userId, { body })]);
    const r3 = await call(POST, A.userId, { body });
    expect([r1.status, r2.status].sort()).toEqual([200, 201]);
    expect(r3.status).toBe(200);
    expect(new Set([r1, r2, r3].map((r) => r.body.product.id)).size).toBe(1);
    expect([await prisma.product.count(), await prisma.stockEntry.count()]).toEqual([1, 1]);
  });

  it("un nombre repetido avisa sin bloquear; el de otra tienda no cuenta", async () => {
    await crearOk(B.userId);
    expect((await crear(A.userId)).body.warnings).toEqual([]);
    const r = await crear(A.userId, { name: "  ARROZ " });
    expect(r.status).toBe(201);
    expect(r.body.warnings).toEqual([expect.objectContaining({ code: "DUPLICATE_NAME" })]);
  });

  it("sin tildes y con ñ como n sigue siendo el mismo nombre", async () => {
    await crearOk(A.userId, { name: "Piña" });
    for (const name of ["pina", "PIÑA", "Píña"]) {
      expect((await crear(A.userId, { name })).body.warnings).toEqual([expect.objectContaining({ code: "DUPLICATE_NAME" })]);
    }
    expect((await crear(A.userId, { name: "Pino" })).body.warnings).toEqual([]);
  });

  it.each([
    ["precio cero", { salePrice: "0" }, "NOT_POSITIVE_AMOUNT"],
    ["precio con puntos", { salePrice: "2.200" }, "INVALID_AMOUNT"],
    ["precio sobre el tope", { salePrice: "20000001" }, "TOO_LARGE_AMOUNT"],
    ["costo cero", { unitCost: "0" }, "NOT_POSITIVE_AMOUNT"],
    ["medio huevo", { initialStock: "0.5" }, "INVALID_QUANTITY"],
    ["4 decimales", { unit: "KILO", initialStock: "0.0005" }, "INVALID_QUANTITY"],
    ["cantidad negativa", { initialStock: "-1" }, "INVALID_QUANTITY"],
    ["cantidad con coma", { unit: "KILO", initialStock: "0,5" }, "INVALID_QUANTITY"],
    ["cantidad enorme", { initialStock: "100001" }, "INVALID_QUANTITY"],
    ["lote que cuesta más que el tope", { initialStock: "100000", unitCost: "1000" }, "TOO_LARGE_AMOUNT"],
    ["dibujo inventado", { iconKey: "unicornio" }, "INVALID_ICON"],
    ["unidad inventada", { unit: "GRAMO" }, "BAD_REQUEST"],
  ])("rechaza %s y no crea nada", async (_n, extra, code) => {
    const r = await crear(A.userId, extra);
    expect([r.status, r.body.code]).toEqual([400, code]);
    expect(await prisma.product.count()).toBe(0);
  });
});

describe("roles y tiendas", () => {
  it("el EMPLOYEE ve precio y stock, y el costo no viaja en ninguna lista", async () => {
    await crearOk(A.userId, { unitCost: "1500", initialStock: "5" });
    for (const query of ["", "?q=arr", "?frecuentes=1"]) {
      const r = await listar(empleado, query);
      expect(r.products).toHaveLength(1);
      expect(r.products[0]).toMatchObject({ salePrice: "2200.00", stock: "5" });
      expect(JSON.stringify(r)).not.toMatch(/unitCost|totalCost|1500/);
    }
    expect((await listar(A.userId)).products[0].unitCost).toBe("1500.00");
  });

  it("el EMPLOYEE no crea, edita, archiva ni ve archivados", async () => {
    const id = await crearOk(A.userId);
    for (const r of [
      await crear(empleado),
      await editar(empleado, id, { salePrice: "1" }),
      await editar(empleado, id, { archived: true }),
      await call(GET, empleado, { path: "/api/productos?archivados=1" }),
    ]) {
      expect([r.status, r.body.code]).toEqual([403, "FORBIDDEN"]);
    }
    expect((await prisma.product.findUniqueOrThrow({ where: { id } })).salePrice.toString()).toBe("2200");
  });

  it("aislamiento: cada tienda ve lo suyo y editar lo ajeno responde igual que lo inexistente", async () => {
    const deB = await crearOk(B.userId, { name: "Secreto de B" });
    expect((await listar(A.userId)).products).toEqual([]);
    expect((await listar(A.userId, "?q=secreto")).products).toEqual([]);
    const ajeno = await editar(A.userId, deB, { name: "Tomado" });
    const inexistente = await editar(A.userId, "no-existe", { name: "Tomado" });
    expect(ajeno).toEqual(inexistente);
    expect(ajeno.status).toBe(404);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: deB } })).name).toBe("Secreto de B");
  });
});

describe("editar, archivar y restaurar", () => {
  it("cambiar nombre, precio y costo no altera las ventas pasadas; el costo se puede quitar", async () => {
    const id = await crearOk(A.userId, { unitCost: "1500" });
    await vender(A, A.userId, id, "2");
    const antes = await prisma.saleItem.findMany();
    const r = await editar(A.userId, id, { name: "Arroz premium", salePrice: "9900", unitCost: null, iconKey: "arroz" });
    expect(r.body.product).toMatchObject({ name: "Arroz premium", salePrice: "9900.00", unitCost: null, iconKey: "arroz" });
    expect(await prisma.saleItem.findMany()).toEqual(antes);
  });

  it("archivar lo saca de la lista y de los frecuentes, sin borrarlo; restaurar lo devuelve", async () => {
    const id = await crearOk(A.userId);
    expect((await editar(A.userId, id, { archived: true })).body.product.isActive).toBe(false);
    expect((await listar(A.userId)).products).toEqual([]);
    expect((await listar(A.userId, "?frecuentes=1")).products).toEqual([]);
    expect(nombres(await listar(A.userId, "?archivados=1") as never)).toEqual(["Arroz"]);
    await editar(A.userId, id, { archived: false });
    expect(nombres((await listar(A.userId)) as never)).toEqual(["Arroz"]);
    expect("DELETE" in porId).toBe(false);
  });

  it("la unidad cambia solo si no hay ventas ni entradas (anuladas incluidas)", async () => {
    const libre = await crearOk(A.userId, { initialStock: "0" });
    expect((await editar(A.userId, libre, { unit: "LIBRA" })).body.product.unit).toBe("LIBRA");

    const conEntrada = await crearOk(A.userId, { name: "Con entrada", initialStock: "1" });
    await prisma.stockEntry.updateMany({ where: { productId: conEntrada }, data: { voidedAt: new Date(), voidedByUserId: A.userId, voidReason: "error" } });
    const conVenta = await crearOk(A.userId, { name: "Con venta" });
    await vender(A, A.userId, conVenta, "1", { voidedAt: new Date(), voidedByUserId: A.userId, voidReason: "error" });
    for (const id of [conEntrada, conVenta]) {
      const r = await editar(A.userId, id, { unit: "KILO", salePrice: "1" });
      expect([r.status, r.body.code]).toEqual([409, "UNIT_LOCKED"]);
      const p = await prisma.product.findUniqueOrThrow({ where: { id } });
      expect([p.unit, p.salePrice.toString()]).toEqual(["UNIDAD", "2200"]); // nada cambió
      expect((await editar(A.userId, id, { unit: "UNIDAD", salePrice: "2300" })).status).toBe(200); // misma unidad: sí
    }
  });

  it("sin cambios → 400", async () => {
    const id = await crearOk(A.userId);
    expect((await editar(A.userId, id, { stock: "99" })).status).toBe(400);
  });
});

describe("stock derivado en la lista", () => {
  it("resta solo ventas no anuladas desde trackStockSince y puede quedar negativo", async () => {
    const id = await crearOk(A.userId, { initialStock: "3" });
    const { trackStockSince } = await prisma.product.findUniqueOrThrow({ where: { id } });
    await vender(A, A.userId, id, "1", { soldAt: new Date(trackStockSince!.getTime() - 60_000) }); // anterior: no descuenta
    await vender(A, A.userId, id, "1", { voidedAt: new Date(), voidedByUserId: A.userId, voidReason: "error" });
    await vender(A, A.userId, id, "5");
    expect((await listar(A.userId)).products[0].stock).toBe("-2");
  });

  it("sin inventario es null aunque haya ventas", async () => {
    const id = await crearOk(A.userId);
    await vender(A, A.userId, id, "5");
    expect((await listar(A.userId)).products[0].stock).toBeNull();
  });
});

describe("búsqueda, cursor y frecuentes", () => {
  it("pagina de 30 en 30 sin repetir ni saltar, con nombres repetidos, en UNA consulta", async () => {
    await prisma.product.createMany({
      data: Array.from({ length: 65 }, (_, i) => ({ storeId: A.storeId, name: `Prod ${String(i % 40).padStart(2, "0")}`, salePrice: "100" })),
    });
    const vistos: string[] = [];
    let cursor: string | null = null;
    let paginas = 0;
    do {
      const r: { products: { id: string }[]; nextCursor: string | null } = (await listar(
        A.userId,
        cursor ? `?cursor=${cursor}` : ""
      )) as never;
      vistos.push(...r.products.map((p) => p.id));
      cursor = r.nextCursor;
      paginas++;
    } while (cursor && paginas < 10);
    expect([paginas, vistos.length, new Set(vistos).size]).toEqual([3, 65, 65]);
    expect(await db.trips(() => listar(A.userId))).toBe(1);
    expect(await db.trips(() => listar(empleado, "?q=Prod"))).toBe(1);
  });

  it("la búsqueda no interpreta comodines y un cursor inventado → 400", async () => {
    await crearOk(A.userId, { name: "Leche 100%" });
    await crearOk(A.userId, { name: "Leche 1000" });
    expect(nombres((await listar(A.userId, "?q=100%25")) as never)).toEqual(["Leche 100%"]);
    for (const c of ["xx", Buffer.from('["a"]').toString("base64url")]) {
      const r = await call(GET, A.userId, { path: `/api/productos?cursor=${c}` });
      expect([r.status, r.body.code]).toEqual([400, "INVALID_CURSOR"]);
    }
  });

  it("frecuentes: por líneas vendidas en 30 días (sin anuladas) y luego alfabético, máximo 8", async () => {
    const ids: Record<string, string> = {};
    for (const n of ["Aa", "Bb", "Cc", "Dd", "Ee", "Ff", "Gg", "Hh", "Ii", "Jj"]) ids[n] = await crearOk(A.userId, { name: n });
    await vender(A, A.userId, ids.Jj, "1");
    await vender(A, A.userId, ids.Jj, "1");
    await vender(A, A.userId, ids.Ii, "1");
    await vender(A, A.userId, ids.Hh, "1", { voidedAt: new Date(), voidedByUserId: A.userId, voidReason: "error" });
    await vender(A, A.userId, ids.Gg, "1", { soldAt: new Date(Date.now() - 31 * 24 * 3600_000) });
    expect(nombres((await listar(A.userId, "?frecuentes=1")) as never)).toEqual(["Jj", "Ii", "Aa", "Bb", "Cc", "Dd", "Ee", "Ff"]);
    expect(await db.trips(() => listar(A.userId, "?frecuentes=1"))).toBe(1);
  });
});

describe("viajes y base de datos", () => {
  it("crear y editar cumplen el presupuesto", async () => {
    const viajes = {
      sinExistencias: await db.trips(() => crear(A.userId)),
      conExistencias: await db.trips(() => crear(A.userId, { initialStock: "1" })),
    };
    const id = await crearOk(A.userId);
    const todo = {
      ...viajes,
      editarPrecio: await db.trips(() => editar(A.userId, id, { salePrice: "1" })),
      editarNombreYUnidad: await db.trips(() => editar(A.userId, id, { name: "Otro", unit: "KILO" })),
    };
    process.stdout.write(`VIAJES productos ${JSON.stringify(todo)}\n`);
    expect(todo).toEqual({ sinExistencias: 4, conExistencias: 5, editarPrecio: 5, editarNombreYUnidad: 7 });
  });

  it("la BD sigue rechazando un precio en cero", async () => {
    const err = await rejection(prisma.product.create({ data: { storeId: A.storeId, name: "x", salePrice: "0" } }));
    expect(err.message).toMatch(/Product_sale_price_positive_chk/);
  });
});
