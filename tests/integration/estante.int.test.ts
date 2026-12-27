// El estante de la pantalla de vender (lib/productos.ts shelfProducts): solo unidad y activos, frecuentes primero,
// sin costo y en una consulta.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { shelfProducts } from "@/lib/productos";
import { logQueries } from "./api";
import { prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

let A: Seed;
let B: Seed;
let db: ReturnType<typeof logQueries>;

beforeAll(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
  db = logQueries();
  const crear = (storeId: string, name: string, extra: object = {}) =>
    prisma.product.create({ data: { storeId, name, salePrice: "500", unitCost: "321", ...extra } });
  for (const n of ["Arroz", "Zanahoria", "Bocadillo"]) await crear(A.storeId, n);
  await crear(A.storeId, "Queso", { unit: "LIBRA" });
  await crear(A.storeId, "Viejo", { isActive: false });
  await crear(B.storeId, "De otra tienda");
  const zanahoria = await prisma.product.findFirstOrThrow({ where: { name: "Zanahoria" } });
  await prisma.sale.create({
    data: {
      storeId: A.storeId,
      createdByUserId: A.userId,
      paymentType: "CASH",
      total: "500",
      cashAmount: "500",
      items: { create: { productId: zanahoria.id, productName: "Zanahoria", unit: "UNIDAD", quantity: "1", listPrice: "500", unitPrice: "500", subtotal: "500" } },
    },
  });
}, 120_000);
afterAll(async () => {
  await db.restore();
});

describe("estante", () => {
  it("frecuentes primero, sin libra, sin archivados, sin otra tienda y sin costo", async () => {
    const r = await shelfProducts(A.storeId);
    // Con menos de 8 productos, los más vendidos se completan por orden alfabético.
    expect(r.map((p) => p.name)).toEqual(["Zanahoria", "Arroz", "Bocadillo", "Producto A"]); // "Producto A" viene de la siembra
    expect(JSON.stringify(r)).not.toContain("321");
    for (const p of r) expect(p).not.toHaveProperty("unitCost");
  });
  it("es una consulta", async () => {
    expect(await db.trips(() => shelfProducts(A.storeId))).toBe(1);
  });
});
