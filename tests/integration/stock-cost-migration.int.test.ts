// CHECK de costos no negativos en StockEntry. Schema aislado "mig_cost": up -> down -> up sobre datos.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allMigrations, createHarness, sqlOf } from "./migration-harness";

const MIG = "20261226130000_stock_entry_cost_nonneg";
const TIMEOUT = 240_000;
const h = createHarness("mig_cost");

type Structure = Awaited<ReturnType<typeof h.structure>>;
let before: Structure;
let after: Structure;

async function up(dir: string) {
  await h.run(sqlOf(dir));
  await h.exec(`INSERT INTO "_prisma_migrations"(migration_name) VALUES ('${dir}')`);
}

const entrada = (id: string, total: string, unit: string) =>
  h.exec(
    `INSERT INTO "StockEntry"(id,"storeId","productId",quantity,"createdByUserId","totalCost","unitCost")
     VALUES ('${id}','s1','p1',1,'u1',${total},${unit})`
  );

beforeAll(async () => {
  await h.create();
  for (const d of allMigrations().filter((m) => m < MIG)) await up(d);
  await h.exec(`INSERT INTO "Store"(id,name,phone,code,"updatedAt") VALUES ('s1','T1','3000000001','AAAAAA',now())`);
  await h.exec(`INSERT INTO "User"(id,"storeId",name,phone,"pinHash","updatedAt") VALUES ('u1','s1','D','3100000001','h',now())`);
  await h.exec(`INSERT INTO "Product"(id,"storeId",name,"salePrice","updatedAt") VALUES ('p1','s1','Arroz',2200,now())`);
  await entrada("e1", "1000", "1000");
  await entrada("e2", "NULL", "NULL");
  before = await h.structure();
  await up(MIG);
  after = await h.structure();
}, TIMEOUT);

afterAll(async () => {
  await h.drop();
}, TIMEOUT);

describe("StockEntry_cost_nonneg_chk", () => {
  it.each([
    ["ambos negativos", "-1", "-1"],
    ["total negativo", "-1", "1"],
    ["unitario negativo", "1", "-1"],
  ])("rechaza: %s", async (_n, total, unit) => {
    await expect(entrada("x", total, unit)).rejects.toThrow(/StockEntry_cost_nonneg_chk/);
  }, TIMEOUT);

  it("down deja la estructura anterior sin tocar datos; up otra vez, la misma que el primer up", async () => {
    await h.run(sqlOf(MIG, "down.sql"));
    expect(await h.structure()).toEqual(before);
    expect(await h.rows(`SELECT count(*)::int AS n FROM "StockEntry"`)).toEqual([{ n: 2 }]);
    expect(await h.rows(`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '${MIG}'`)).toHaveLength(0);
    await up(MIG);
    expect(await h.structure()).toEqual(after);
  }, TIMEOUT);
});
