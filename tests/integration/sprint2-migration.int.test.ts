// Sprint 2: enums + venta mixta, catálogo e inventario. Schema aislado "mig_s2": migraciones anteriores ->
// datos "de Sprint 1" -> up -> down -> up, y los casos en que el down debe negarse.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allMigrations, createHarness, sqlOf } from "./migration-harness";

const SCHEMA = "mig_s2";
const ENUMS = "20261226120000_sprint2_ventas_enums";
const MIG = "20261226120100_sprint2_ventas";
const TIMEOUT = 240_000;
const h = createHarness(SCHEMA);

type Structure = Awaited<ReturnType<typeof h.structure>>;
let before: Structure;
let after: Structure;

async function up(dir: string) {
  await h.run(sqlOf(dir));
  await h.exec(`INSERT INTO "_prisma_migrations"(migration_name) VALUES ('${dir}')`);
}

beforeAll(async () => {
  await h.create();
  for (const d of allMigrations().filter((m) => m < ENUMS)) await up(d);
  await h.exec(`INSERT INTO "Store"(id,name,phone,code,"updatedAt") VALUES ('s1','T1','3000000001','AAAAAA',now())`);
  await h.exec(`INSERT INTO "User"(id,"storeId",name,phone,"pinHash","updatedAt") VALUES ('u1','s1','D','3100000001','h',now())`);
  await h.exec(`INSERT INTO "Customer"(id,"storeId",name,"updatedAt") VALUES ('c1','s1','C',now())`);
  await h.exec(`INSERT INTO "Product"(id,"storeId",name,"salePrice","updatedAt") VALUES ('p1','s1','Arroz',2200,now())`);
  await h.exec(`INSERT INTO "Sale"(id,"storeId","paymentType",total,"customerId","createdByUserId") VALUES
    ('cr','s1','CREDIT',1000,'c1','u1'), ('ca','s1','CASH',2000,NULL,'u1'),
    ('ne','s1','NEQUI',3000,NULL,'u1'), ('da','s1','DAVIPLATA',4000,NULL,'u1')`);
  // Venta anulada "vieja", sin motivo: el CHECK del motivo queda NOT VALID, como podría estar una base real.
  await h.exec(`ALTER TABLE "Sale" DROP CONSTRAINT "Sale_void_reason_chk"`);
  await h.exec(`INSERT INTO "Sale"(id,"storeId","paymentType",total,"createdByUserId","voidedAt","voidedByUserId")
    VALUES ('an','s1','CASH',500,'u1',now(),'u1')`);
  await h.exec(`ALTER TABLE "Sale" ADD CONSTRAINT "Sale_void_reason_chk" CHECK (
    ("voidedAt" IS NULL AND "voidReason" IS NULL)
    OR ("voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL AND char_length("voidReason") BETWEEN 3 AND 200)) NOT VALID`);
  before = await h.structure();
  await up(ENUMS);
  await up(MIG);
  after = await h.structure();
}, TIMEOUT);

afterAll(async () => {
  await h.drop();
}, TIMEOUT);

describe("sprint2: up sobre datos de Sprint 1", () => {
  it("rellena los montos según el tipo de pago, sin cambiar totales", async () => {
    const rows = await h.rows(
      `SELECT id, total::text, "cashAmount"::text AS cash, "transferAmount"::text AS transfer, "creditAmount"::text AS credit,
              "transferMethod"::text AS method FROM "Sale" ORDER BY id`
    );
    const fila = (id: string, total: string, cash: string, transfer: string, credit: string, method: string | null) =>
      ({ id, total, cash, transfer, credit, method });
    expect(rows).toEqual([
      fila("an", "500.00", "500.00", "0.00", "0.00", null),
      fila("ca", "2000.00", "2000.00", "0.00", "0.00", null),
      fila("cr", "1000.00", "0.00", "0.00", "1000.00", null),
      fila("da", "4000.00", "0.00", "4000.00", "0.00", "DAVIPLATA"),
      fila("ne", "3000.00", "0.00", "3000.00", "0.00", "NEQUI"),
    ]);
  }, TIMEOUT);

  it("repone el CHECK del motivo como estaba (NOT VALID si hay anuladas sin motivo)", async () => {
    const r = await h.rows(
      `SELECT convalidated FROM pg_constraint WHERE connamespace = '${SCHEMA}'::regnamespace AND conname = 'Sale_void_reason_chk'`
    );
    expect(r).toEqual([{ convalidated: false }]);
  }, TIMEOUT);

  it.each([
    ["montos que no suman el total", `UPDATE "Sale" SET "cashAmount" = 1 WHERE id = 'ca'`, /_chk/],
    ["fiado sin cliente", `UPDATE "Sale" SET "paymentType" = 'MIXED', "cashAmount" = 1000, "creditAmount" = 1000 WHERE id = 'ca'`, /Sale_credit_amount_customer_chk/],
    ["MIXED con un solo medio", `UPDATE "Sale" SET "paymentType" = 'MIXED' WHERE id = 'ca'`, /Sale_payment_type_amounts_chk/],
    ["transferencia sin canal", `UPDATE "Sale" SET "transferMethod" = NULL WHERE id = 'ne'`, /_chk/],
    ["redondeo negativo", `UPDATE "Sale" SET "roundingAmount" = -1 WHERE id = 'ca'`, /Sale_rounding_chk/],
    ["redondeo de 50 o más", `UPDATE "Sale" SET "roundingAmount" = 50 WHERE id = 'ca'`, /Sale_rounding_chk/],
    ["redondeo con centavos", `UPDATE "Sale" SET "roundingAmount" = 0.5 WHERE id = 'ca'`, /Sale_rounding_chk/],
    ["redondeo con total que no es múltiplo de 50", `UPDATE "Sale" SET "total" = 1999, "cashAmount" = 1999, "roundingAmount" = 1 WHERE id = 'ca'`, /Sale_rounding_chk/],
    ["redondeo en un fiado", `UPDATE "Sale" SET "roundingAmount" = 1 WHERE id = 'cr'`, /Sale_rounding_chk/],
    ["redondeo en una transferencia", `UPDATE "Sale" SET "roundingAmount" = 1 WHERE id = 'ne'`, /Sale_rounding_chk/],
    ["redondeo en una venta mixta", `UPDATE "Sale" SET "paymentType" = 'MIXED', "cashAmount" = 1000, "creditAmount" = 1000, "customerId" = 'c1', "roundingAmount" = 1 WHERE id = 'ca'`, /Sale_rounding_chk/],
    ["precio de producto en cero", `UPDATE "Product" SET "salePrice" = 0`, /Product_sale_price_positive_chk/],
    ["inventario sin fecha de inicio", `UPDATE "Product" SET "trackStock" = true`, /Product_track_stock_since_chk/],
    ["entrada sin autor", `INSERT INTO "StockEntry"(id,"storeId","productId",quantity) VALUES ('x','s1','p1',1)`, /StockEntry_created_by_required_chk/],
    ["entrada en cero", `INSERT INTO "StockEntry"(id,"storeId","productId",quantity,"createdByUserId") VALUES ('x','s1','p1',0,'u1')`, /StockEntry_quantity_positive_chk/],
    ["costo total sin costo unitario", `INSERT INTO "StockEntry"(id,"storeId","productId",quantity,"createdByUserId","totalCost") VALUES ('x','s1','p1',1,'u1',5)`, /StockEntry_cost_pair_chk/],
    ["subtotal que no cuadra", `INSERT INTO "SaleItem"(id,"storeId","saleId","productId","productName",unit,quantity,"listPrice","unitPrice",subtotal) VALUES ('x','s1','ca','p1','Arroz','UNIDAD',2,2200,2200,1)`, /SaleItem_subtotal_chk/],
  ])("rechaza: %s", async (_n, sql, error) => {
    await expect(h.exec(sql)).rejects.toThrow(error);
  }, TIMEOUT);

  it("acepta el redondeo (1.399 -> 1.350, 49 descontados) en una venta 100 % en efectivo", async () => {
    await h.exec(`INSERT INTO "Sale"(id,"storeId","paymentType",total,"cashAmount","roundingAmount","createdByUserId") VALUES ('rd','s1','CASH',1350,1350,49,'u1')`);
    await h.exec(`DELETE FROM "Sale" WHERE id = 'rd'`);
  }, TIMEOUT);

  it("las ventas que ya existían quedan sin redondeo", async () => {
    expect(await h.rows(`SELECT count(*)::int AS n FROM "Sale" WHERE "roundingAmount" <> 0`)).toEqual([{ n: 0 }]);
  }, TIMEOUT);

  it("acepta una entrada sin costo (NULL, nunca 0) y exige motivo al anularla", async () => {
    await h.exec(`INSERT INTO "StockEntry"(id,"storeId","productId",quantity,"createdByUserId") VALUES ('e1','s1','p1',5,'u1')`);
    expect(await h.rows(`SELECT "totalCost", "unitCost" FROM "StockEntry" WHERE id = 'e1'`)).toEqual([{ totalCost: null, unitCost: null }]);
    await expect(h.exec(`UPDATE "StockEntry" SET "voidedAt" = now(), "voidedByUserId" = 'u1' WHERE id = 'e1'`)).rejects.toThrow(/StockEntry_void_reason_chk/);
    await h.exec(`DELETE FROM "StockEntry" WHERE id = 'e1'`);
  }, TIMEOUT);
});

describe("sprint2: down", () => {
  it("se niega (sin cambiar nada) si hay datos que no caben en el esquema anterior", async () => {
    await h.exec(`INSERT INTO "StockEntry"(id,"storeId","productId",quantity,"createdByUserId") VALUES ('e2','s1','p1',5,'u1')`);
    await expect(h.run(sqlOf(MIG, "down.sql"))).rejects.toThrow(/down abortado/);
    expect(await h.structure()).toEqual(after);
    await h.exec(`DELETE FROM "StockEntry" WHERE id = 'e2'`);
  }, TIMEOUT);

  it("up -> down deja la estructura de antes y los datos; up otra vez, la misma que el primer up", async () => {
    await h.run(sqlOf(MIG, "down.sql"));
    await h.run(sqlOf(ENUMS, "down.sql"));
    expect(await h.structure()).toEqual(before);
    expect(await h.rows(`SELECT count(*)::int AS n FROM "Sale"`)).toEqual([{ n: 5 }]);
    expect(await h.rows(`SELECT 1 FROM "_prisma_migrations" WHERE migration_name IN ('${ENUMS}', '${MIG}')`)).toHaveLength(0);
    await up(ENUMS);
    await up(MIG);
    expect(await h.structure()).toEqual(after);
  }, TIMEOUT);
});
