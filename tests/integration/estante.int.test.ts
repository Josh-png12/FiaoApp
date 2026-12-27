// El estante de la pantalla de vender (lib/productos.ts shelfProducts): activos (unidad, libra y kilo), frecuentes primero,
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
  // Creados antes de hoy: los de hoy van al final del estante.
  const antes = new Date(Date.now() - 3 * 24 * 3600_000);
  const crear = (storeId: string, name: string, extra: object = {}) =>
    prisma.product.create({ data: { storeId, name, salePrice: "500", unitCost: "321", createdAt: antes, ...extra } });
  for (const n of ["Arroz", "Zanahoria", "Bocadillo"]) await crear(A.storeId, n);
  await crear(A.storeId, "Queso", { unit: "LIBRA" });
  await crear(A.storeId, "Viejo", { isActive: false });
  await crear(B.storeId, "De otra tienda");
  await prisma.product.update({ where: { id: A.productId }, data: { createdAt: antes } });
  await vender("Zanahoria", antes);
}, 120_000);

async function vender(nombre: string, soldAt: Date) {
  const p = await prisma.product.findFirstOrThrow({ where: { name: nombre, storeId: A.storeId } });
  await prisma.sale.create({
    data: {
      storeId: A.storeId,
      createdByUserId: A.userId,
      paymentType: "CASH",
      total: "500",
      cashAmount: "500",
      soldAt,
      items: { create: { productId: p.id, productName: nombre, unit: "UNIDAD", quantity: "1", listPrice: "500", unitPrice: "500", subtotal: "500" } },
    },
  });
}
afterAll(async () => {
  await db.restore();
});

describe("estante", () => {
  it("frecuentes primero, con libra, sin archivados, sin otra tienda y sin costo", async () => {
    const r = await shelfProducts(A.storeId);
    // Primero lo vendido antes de hoy; lo demás, por nombre.
    expect(r.map((p) => p.name)).toEqual(["Zanahoria", "Arroz", "Bocadillo", "Producto A", "Queso"]); // "Producto A" viene de la siembra
    expect(r.find((p) => p.name === "Queso")?.unit).toBe("LIBRA");
    expect(JSON.stringify(r)).not.toContain("321");
    for (const p of r) expect(p).not.toHaveProperty("unitCost");
  });
  it("el orden no cambia durante el día y lo nuevo va al final", async () => {
    await prisma.product.create({ data: { storeId: A.storeId, name: "Aguacate", salePrice: "500" } });
    await prisma.product.create({ data: { storeId: A.storeId, name: "Ahuyama", salePrice: "500" } });
    await vender("Bocadillo", new Date());
    await vender("Aguacate", new Date());
    const nombres = async (ahora?: Date) => (await shelfProducts(A.storeId, ahora)).map((p) => p.name);
    expect(await nombres()).toEqual(["Zanahoria", "Arroz", "Bocadillo", "Producto A", "Queso", "Aguacate", "Ahuyama"]);
    // Al día siguiente ya cuentan las ventas de hoy y los nuevos toman su puesto.
    expect(await nombres(new Date(Date.now() + 24 * 3600_000))).toEqual(["Aguacate", "Bocadillo", "Zanahoria", "Ahuyama", "Arroz", "Producto A", "Queso"]);
  });
  it("es una consulta", async () => {
    expect(await db.trips(() => shelfProducts(A.storeId))).toBe(1);
  });
});
