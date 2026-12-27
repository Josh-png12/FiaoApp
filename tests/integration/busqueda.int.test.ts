// Búsqueda sin tildes en productos y clientes (lib/search.ts).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listCustomers } from "@/lib/fiados";
import { listProducts } from "@/lib/productos";
import { logQueries } from "./api";
import { prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

let A: Seed;
let B: Seed;
let db: ReturnType<typeof logQueries>;

beforeAll(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
  db = logQueries();
  const nombres = ["Café molido", "CAFÉ instantáneo", "Azúcar", "Piña", "100% Jugo", "1000 Jugo", "a_b", "axb", "Te\u0301 verde"];
  await prisma.product.createMany({
    data: [...nombres.map((name) => ({ storeId: A.storeId, name, salePrice: "100" })), { storeId: B.storeId, name: "Café de B", salePrice: "100" }],
  });
  await prisma.customer.createMany({
    data: [
      { storeId: A.storeId, name: "Nídia Pérez", phone: "3001234567" },
      { storeId: B.storeId, name: "Nídia de B" },
    ],
  });
}, 120_000);
afterAll(async () => {
  await db.restore();
});

const productos = async (q: string) => (await listProducts(A.storeId, { q, includeCost: false })).products.map((p) => p.name).sort();
const clientes = async (q: string) => (await listCustomers(A.storeId, { q })).customers.map((c) => c.name);

describe("productos", () => {
  it.each([
    ["cafe", ["CAFÉ instantáneo", "Café molido"]],
    ["CAFÉ", ["CAFÉ instantáneo", "Café molido"]],
    ["instantaneo", ["CAFÉ instantáneo"]],
    ["azucar", ["Azúcar"]],
    ["té", ["Te\u0301 verde"]], // nombre guardado con la tilde separada
    ["piña", ["Piña"]],
    ["pina", ["Piña"]], // la ñ se busca como n
    ["PIÑA", ["Piña"]],
    ["100%", ["100% Jugo"]],
    ["a_b", ["a_b"]],
    ["'; DROP TABLE \"Product\"; --", []],
  ])("%s", async (q, esperado) => {
    expect(await productos(q)).toEqual(esperado);
  });
});

describe("clientes", () => {
  it("nidia encuentra Nídia, solo de la tienda; el celular sigue funcionando", async () => {
    expect(await clientes("nidia")).toEqual(["Nídia Pérez"]);
    expect(await clientes("PEREZ")).toEqual(["Nídia Pérez"]);
    expect(await clientes("1234")).toEqual(["Nídia Pérez"]);
    expect(await clientes("%")).toEqual([]);
  });
});

it("sigue siendo UNA consulta", async () => {
  expect(await db.trips(() => productos("cafe"))).toBe(1);
  expect(await db.trips(() => clientes("nidia"))).toBe(1);
});
