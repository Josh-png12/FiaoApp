// Sprint 1: migración que agrega "voidReason" a Sale y Payment. Schema aislado "mig_s1vr":
// init -> r1 -> r2 -> r2_validar_checks -> [up] -> [down] -> [up].
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, sqlOf } from "./migration-harness";

const SCHEMA = "mig_s1vr";
const MIG = "20261112120000_sprint1_void_reason";
const TIMEOUT = 240_000;
const h = createHarness(SCHEMA);

let structureBefore: Awaited<ReturnType<typeof h.structure>>;
let structureUp: Awaited<ReturnType<typeof h.structure>>;

const reasonCols = () =>
  h.rows<{ table_name: string }>(
    `SELECT table_name FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND column_name = 'voidReason' ORDER BY 1`
  );
const checks = () =>
  h.rows<{ conname: string; convalidated: boolean }>(
    `SELECT conname, convalidated FROM pg_constraint WHERE connamespace = '${SCHEMA}'::regnamespace AND conname LIKE '%void_reason%' ORDER BY 1`
  );

beforeAll(async () => {
  await h.create();
  for (const d of [
    "20260702045931_init",
    "20261110120000_r1_aislamiento_tienda",
    "20261111120000_r2_auth_schema_autoria",
    "20261111130000_r2_validar_checks",
  ]) {
    await h.run(sqlOf(d));
    await h.exec(`INSERT INTO "_prisma_migrations"(migration_name) VALUES ('${d}')`);
  }
  await h.exec(`INSERT INTO "Store"(id,name,phone,code,"updatedAt") VALUES ('s1','T1','3000000001','AAAAAA',now())`);
  await h.exec(`INSERT INTO "User"(id,"storeId",name,phone,"pinHash","updatedAt") VALUES ('u1','s1','D','3100000001','h',now())`);
  await h.exec(`INSERT INTO "Customer"(id,"storeId",name,"updatedAt") VALUES ('c1','s1','C',now())`);
  await h.exec(`INSERT INTO "Sale"(id,"storeId","paymentType",total,"customerId","createdByUserId") VALUES ('sa1','s1','CREDIT',1000,'c1','u1')`);
  await h.exec(`INSERT INTO "Payment"(id,"storeId","customerId",amount,"createdByUserId") VALUES ('pa1','s1','c1',500,'u1')`);
  structureBefore = await h.structure();
  await h.run(sqlOf(MIG));
  await h.exec(`INSERT INTO "_prisma_migrations"(migration_name) VALUES ('${MIG}')`);
  structureUp = await h.structure();
}, TIMEOUT);

afterAll(async () => {
  await h.drop();
}, TIMEOUT);

describe("sprint1_void_reason: up", () => {
  it("agrega la columna a Sale y Payment, con ambos CHECK validados (no había anulaciones)", async () => {
    expect((await reasonCols()).map((r) => r.table_name)).toEqual(["Payment", "Sale"]);
    expect(await checks()).toEqual([
      { conname: "Payment_void_reason_chk", convalidated: true },
      { conname: "Sale_void_reason_chk", convalidated: true },
    ]);
  }, TIMEOUT);

  it("no toca los datos: las filas existentes siguen igual y sin motivo", async () => {
    const r = await h.rows<{ n: number }>(`SELECT count(*)::int AS n FROM "Sale" WHERE "voidReason" IS NULL AND "voidedAt" IS NULL`);
    expect(r[0].n).toBe(1);
    const p = await h.rows<{ n: number }>(`SELECT count(*)::int AS n FROM "Payment" WHERE "voidReason" IS NULL AND "voidedAt" IS NULL`);
    expect(p[0].n).toBe(1);
  }, TIMEOUT);

  it.each([
    ["Sale", "sa1"],
    ["Payment", "pa1"],
  ])("%s: anular exige motivo de 3 a 200 caracteres, junto con voidedAt y voidedByUserId", async (table, id) => {
    const bad = (set: string) => h.exec(`UPDATE "${table}" SET ${set} WHERE id = '${id}'`);
    await expect(bad(`"voidedAt" = now(), "voidedByUserId" = 'u1'`)).rejects.toThrow(/void_reason_chk/); // sin motivo
    await expect(bad(`"voidedAt" = now(), "voidedByUserId" = 'u1', "voidReason" = 'ab'`)).rejects.toThrow(/void_reason_chk/); // 2 car.
    await expect(bad(`"voidedAt" = now(), "voidedByUserId" = 'u1', "voidReason" = '${"x".repeat(201)}'`)).rejects.toThrow(/void_reason_chk/);
    await expect(bad(`"voidReason" = 'sin anulación'`)).rejects.toThrow(/void_reason_chk/); // motivo sin anular
    await bad(`"voidedAt" = now(), "voidedByUserId" = 'u1', "voidReason" = '${"x".repeat(200)}'`); // 200: ok
    await bad(`"voidedAt" = NULL, "voidedByUserId" = NULL, "voidReason" = NULL`); // deja la fila como estaba
  }, TIMEOUT);
});

describe("sprint1_void_reason: down y up otra vez", () => {
  it("down deja la estructura IDÉNTICA a la de antes y quita el registro de _prisma_migrations", async () => {
    await h.run(sqlOf(MIG, "down.sql"));
    expect(await reasonCols()).toHaveLength(0);
    expect(await checks()).toHaveLength(0);
    expect(await h.structure()).toEqual(structureBefore);
    const reg = await h.rows(`SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '${MIG}'`);
    expect(reg).toHaveLength(0);
    const n = await h.rows<{ n: number }>(`SELECT (SELECT count(*) FROM "Sale")::int + (SELECT count(*) FROM "Payment")::int AS n`);
    expect(n[0].n).toBe(2); // ningún dato se perdió
  }, TIMEOUT);

  it("up de nuevo deja la misma estructura que el primer up", async () => {
    await h.run(sqlOf(MIG));
    expect(await h.structure()).toEqual(structureUp);
  }, TIMEOUT);
});

describe("sprint1_void_reason: anulaciones previas", () => {
  it("si ya había anuladas (sin motivo), el CHECK queda NOT VALID y NO falla", async () => {
    await h.run(sqlOf(MIG, "down.sql"));
    await h.exec(`UPDATE "Sale" SET "voidedAt" = now(), "voidedByUserId" = 'u1' WHERE id = 'sa1'`); // legado sin motivo
    await h.run(sqlOf(MIG));
    const c = await checks();
    expect(c.find((x) => x.conname === "Sale_void_reason_chk")!.convalidated).toBe(false);
    expect(c.find((x) => x.conname === "Payment_void_reason_chk")!.convalidated).toBe(true);
  }, TIMEOUT);
});
