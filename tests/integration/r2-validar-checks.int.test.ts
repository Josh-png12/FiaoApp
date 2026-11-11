// R2: la migración que VALIDA los CHECK de autoría y de anulación (antes NOT VALID).
// Se prueba en un schema aislado ("mig_r2v"): init -> r1 -> r2 -> [validar] -> down -> [validar].
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, sqlOf } from "./migration-harness";

const SCHEMA = "mig_r2v";
const R2 = "20261111120000_r2_auth_schema_autoria";
const VAL = "20261111130000_r2_validar_checks";
const TIMEOUT = 240_000;
const h = createHarness(SCHEMA);

const CHECKS = [
  "Payment_created_by_required_chk",
  "Payment_void_pair_chk",
  "Sale_created_by_required_chk",
  "Sale_void_pair_chk",
  "StockEntry_void_pair_chk",
];

async function validatedMap() {
  const r = await h.rows<{ conname: string; convalidated: boolean }>(
    `SELECT conname, convalidated FROM pg_constraint WHERE connamespace = '${SCHEMA}'::regnamespace AND conname = ANY(ARRAY[${CHECKS.map((c) => `'${c}'`).join(",")}]) ORDER BY 1`
  );
  return Object.fromEntries(r.map((x) => [x.conname, x.convalidated]));
}
const allValid = Object.fromEntries(CHECKS.map((c) => [c, true]));
const noneValid = Object.fromEntries(CHECKS.map((c) => [c, false]));

let structureBefore: Awaited<ReturnType<typeof h.structure>>;
let structureAfter: Awaited<ReturnType<typeof h.structure>>;

beforeAll(async () => {
  await h.create();
  await h.run(sqlOf("20260702045931_init"));
  await h.run(sqlOf("20261110120000_r1_aislamiento_tienda"));
  await h.exec(`INSERT INTO "_prisma_migrations"(migration_name) VALUES ('${R2}')`);
  await h.exec(`INSERT INTO "Store"(id,name,phone,"updatedAt") VALUES ('s1','T1','3000000001',now())`);
  await h.exec(`INSERT INTO "User"(id,"storeId",name,phone,"pinHash","updatedAt") VALUES ('u1','s1','D','3100000001','h',now())`);
  await h.exec(`INSERT INTO "Customer"(id,"storeId",name,"updatedAt") VALUES ('c1','s1','C',now())`);
  // Dato histórico SIN autor (legado de antes de R2), para probar que la verificación previa lo detecta.
  await h.exec(`INSERT INTO "Sale"(id,"storeId","paymentType",total) VALUES ('legacy','s1','CASH',1000)`);
  await h.run(sqlOf(R2));
  await h.exec(`INSERT INTO "_prisma_migrations"(migration_name) VALUES ('${VAL}')`);
  structureBefore = await h.structure();
}, TIMEOUT);

afterAll(async () => {
  await h.drop();
}, TIMEOUT);

describe("r2_validar_checks", () => {
  it(
    "antes de validar, los 5 CHECK están NOT VALID",
    async () => {
      expect(await validatedMap()).toEqual(noneValid);
    },
    TIMEOUT
  );

  it(
    "con una venta histórica sin autor, la migración se detiene con un mensaje claro y no cambia nada",
    async () => {
      await expect(h.run(sqlOf(VAL))).rejects.toThrow(/1 ventas sin autor/);
      expect(await validatedMap()).toEqual(noneValid);
      expect(await h.structure()).toEqual(structureBefore);
    },
    TIMEOUT
  );

  it(
    "con anulación incompleta histórica (voidedAt sin voidedByUserId) también se detiene",
    async () => {
      await h.exec(`DELETE FROM "Sale" WHERE id = 'legacy'`);
      await h.exec(`INSERT INTO "Sale"(id,"storeId","paymentType",total,"createdByUserId") VALUES ('sa','s1','CASH',100,'u1')`);
      // Fila histórica incompleta: se suelta el CHECK de StockEntry un momento para sembrarla y se restituye NOT VALID.
      await h.exec(`INSERT INTO "Product"(id,"storeId",name,"salePrice","updatedAt") VALUES ('p1','s1','P',100,now())`);
      await h.exec(`ALTER TABLE "StockEntry" DROP CONSTRAINT "StockEntry_void_pair_chk"`);
      await h.exec(`INSERT INTO "StockEntry"(id,"storeId","productId",quantity,"totalCost","unitCost","voidedAt") VALUES ('se','s1','p1',1,1,1,now())`);
      await h.exec(
        `ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_void_pair_chk" CHECK (("voidedAt" IS NULL) = ("voidedByUserId" IS NULL)) NOT VALID`
      );
      await expect(h.run(sqlOf(VAL))).rejects.toThrow(/anulación incompleta/);
      expect(await validatedMap()).toEqual(noneValid);
      await h.exec(`DELETE FROM "StockEntry" WHERE id = 'se'`);
    },
    TIMEOUT
  );

  it(
    "sin violaciones, valida los 5 CHECK (convalidated = true) y sigue rechazando filas malas",
    async () => {
      await h.run(sqlOf(VAL));
      expect(await validatedMap()).toEqual(allValid);

      await expect(
        h.exec(`INSERT INTO "Sale"(id,"storeId","paymentType",total) VALUES ('x1','s1','CASH',100)`)
      ).rejects.toThrow(/Sale_created_by_required_chk/);
      await expect(
        h.exec(`INSERT INTO "Payment"(id,"storeId","customerId",amount) VALUES ('x2','s1','c1',100)`)
      ).rejects.toThrow(/Payment_created_by_required_chk/);
      await expect(
        h.exec(`INSERT INTO "Sale"(id,"storeId","paymentType",total,"createdByUserId","voidedAt") VALUES ('x3','s1','CASH',100,'u1',now())`)
      ).rejects.toThrow(/Sale_void_pair_chk/);
      structureAfter = await h.structure();
    },
    TIMEOUT
  );

  it(
    "la migración no cambia datos",
    async () => {
      const n = await h.rows<{ n: number }>(`SELECT count(*)::int AS n FROM "Sale"`);
      expect(n[0].n).toBe(1); // solo 'sa'
    },
    TIMEOUT
  );

  it(
    "down los deja NOT VALID otra vez y la estructura queda idéntica a la de antes de validar",
    async () => {
      await h.run(sqlOf(VAL, "down.sql"));
      expect(await validatedMap()).toEqual(noneValid);
      expect(await h.structure()).toEqual(structureBefore);
      expect(await h.rows(`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '${VAL}'`)).toHaveLength(0);
      // los datos siguen ahí
      expect((await h.rows<{ n: number }>(`SELECT count(*)::int AS n FROM "Sale"`))[0].n).toBe(1);
    },
    TIMEOUT
  );

  it(
    "up de nuevo termina en el mismo estado que el primer up",
    async () => {
      await h.exec(`INSERT INTO "_prisma_migrations"(migration_name) VALUES ('${VAL}')`);
      await h.run(sqlOf(VAL));
      expect(await validatedMap()).toEqual(allValid);
      expect(await h.structure()).toEqual(structureAfter);
    },
    TIMEOUT
  );
});
