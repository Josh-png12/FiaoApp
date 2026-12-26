// El arnés reintenta SOLO errores de conexión: la siembra y las operaciones sobre schemas aislados.
// Las caídas de conexión se simulan (cliente falso); los errores de SQL son reales, contra la BD de pruebas.
import { Prisma, type PrismaClient } from "@prisma/client";
import { afterEach, describe, expect, it } from "vitest";
import { insertWithColdRetry, isColdStartError, type ColdRetryOptions } from "./cold";
import { prisma, seedStore } from "./helpers";
import { createHarness } from "./migration-harness";

const retries: number[] = [];
const fast: ColdRetryOptions = { sleep: async () => {}, onRetry: (i) => retries.push(i) };
const down = () => Object.assign(new Error("Can't reach database server at `x:5432`"), { code: "P1001" });
const dropped = () => Object.assign(new Error("Server has closed the connection."), { code: "P1017" });
const duplicate = () => Object.assign(new Error("Unique constraint failed"), { code: "P2002" });

type Global = { prisma?: PrismaClient };
const original = (globalThis as Global).prisma;
afterEach(() => {
  (globalThis as Global).prisma = original;
  retries.length = 0;
});

/** Cliente falso para la siembra: `plan[modelo]` son los errores que lanza cada create, en orden. */
function fakeSeedClient(plan: Record<string, (Error | undefined)[]>) {
  const calls: Record<string, string[]> = {};
  const client = Object.fromEntries(
    ["store", "user", "customer", "category", "supplier", "product", "sale"].map((model) => [
      model,
      {
        create: async ({ data }: { data: { id: string } }) => {
          (calls[model] ??= []).push(data.id);
          const error = plan[model]?.[calls[model].length - 1];
          if (error) throw error;
          return data;
        },
      },
    ])
  );
  (globalThis as Global).prisma = client as unknown as PrismaClient;
  return calls;
}

describe("siembra (helpers)", () => {
  it("una caída de conexión se reintenta con el MISMO id y la siembra termina", async () => {
    const calls = fakeSeedClient({ store: [down()], user: [down(), down()] });
    const seed = await seedStore("A", fast);
    expect(calls.store).toEqual([seed.storeId, seed.storeId]);
    expect(calls.user).toEqual([seed.userId, seed.userId, seed.userId]);
    expect(calls.customer).toHaveLength(1);
    expect(retries).toHaveLength(3);
  });

  it("si la BD sí guardó antes de caerse, el reintento (P2002) no duplica ni falla", async () => {
    const calls = fakeSeedClient({ sale: [dropped(), duplicate()] });
    const seed = await seedStore("A", fast);
    expect(calls.sale).toEqual([seed.saleId, seed.saleId]);
  });

  it("un choque único en el primer intento es un fallo real: no se reintenta ni se traga", async () => {
    const calls = fakeSeedClient({ store: [duplicate()] });
    await expect(seedStore("A", fast)).rejects.toMatchObject({ code: "P2002" });
    expect(calls.store).toHaveLength(1);
    expect(retries).toHaveLength(0);
  });

  it("se rinde tras los intentos acotados", async () => {
    const calls = fakeSeedClient({ store: [down(), down(), down(), down(), down()] });
    await expect(seedStore("A", { ...fast, attempts: 3 })).rejects.toMatchObject({ code: "P1001" });
    expect(calls.store).toHaveLength(3);
  });

  it("una aserción fallida dentro de una inserción no se reintenta", async () => {
    let n = 0;
    await expect(insertWithColdRetry(async () => { n++; expect(1).toBe(2); }, fast)).rejects.toThrow(/expected/);
    expect(n).toBe(1);
  });
});

describe("arnés de schemas aislados", () => {
  /** Cliente falso: las primeras `failures` operaciones fallan por conexión. */
  function flaky(failures: number) {
    const state = { calls: 0 };
    const attempt = async <T>(value: T) => {
      if (++state.calls <= failures) throw down();
      return value;
    };
    const tx = { $executeRawUnsafe: async () => 0, $queryRawUnsafe: async () => [{ ok: 1 }] };
    const db = {
      $transaction: async (fn: (t: unknown) => Promise<unknown>) => {
        await attempt(null);
        return fn(tx);
      },
      $executeRawUnsafe: () => attempt(0),
    } as unknown as PrismaClient;
    return { state, h: createHarness("falso", { db, retry: fast }) };
  }

  it.each(["inSchema", "run", "exec", "rows", "drop"] as const)("%s reintenta la caída de conexión", async (name) => {
    const { state, h } = flaky(2);
    const ops = {
      inSchema: () => h.inSchema(async () => 1),
      run: () => h.run("SELECT 1; SELECT 2"),
      exec: () => h.exec("SELECT 1"),
      rows: () => h.rows("SELECT 1"),
      drop: () => h.drop(),
    };
    await ops[name]();
    expect(state.calls).toBe(3);
    expect(retries).toEqual([1, 2]);
  });
});

describe("errores REALES de la BD de pruebas: nunca se reintentan", () => {
  const h = createHarness("public", { retry: fast });

  it.each([
    ["SQL inválido", "SELECT * FROM tabla_que_no_existe_xyz"],
    ["división por cero", "SELECT 1/0"],
  ])("%s", async (_n, sql) => {
    await expect(h.rows(sql)).rejects.toBeTruthy();
    expect(retries).toHaveLength(0);
  });

  it("violación de un CHECK (tabla temporal)", async () => {
    let runs = 0;
    await expect(
      h.inSchema(async (tx) => {
        runs++;
        await tx.$executeRawUnsafe("CREATE TEMP TABLE tmp_retry (x int CHECK (x > 0)) ON COMMIT DROP");
        await tx.$executeRawUnsafe("INSERT INTO tmp_retry VALUES (-1)");
      })
    ).rejects.toThrow(/check constraint/i);
    expect(runs).toBe(1);
    expect(retries).toHaveLength(0);
  });

  it("choque único y llave foránea de Prisma", async () => {
    const seed = await seedStore("R", fast);
    const unique = await prisma.user
      .create({ data: { id: seed.userId, storeId: seed.storeId, name: "x", phone: "Ux", pinHash: "x" } })
      .catch((e: Prisma.PrismaClientKnownRequestError) => e);
    const fk = await prisma.customer
      .create({ data: { storeId: "no-existe", name: "x" } })
      .catch((e: Prisma.PrismaClientKnownRequestError) => e);
    expect(unique).toMatchObject({ code: "P2002" });
    expect(fk).toMatchObject({ code: "P2003" });
    expect(isColdStartError(unique)).toBe(false);
    expect(isColdStartError(fk)).toBe(false);
  });
});
