// GET /api/ventas/[id]/anular: qué vuelve al estante. Solo productos con inventario desde antes de la venta.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as crearProducto } from "@/app/api/productos/route";
import { POST as vender } from "@/app/api/ventas/route";
import { GET as queVuelve } from "@/app/api/ventas/[id]/anular/route";
import { call } from "./api";
import { prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

let A: Seed;
let B: Seed;

beforeAll(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
}, 120_000);

const producto = async (name: string, extra: Record<string, unknown>) =>
  (await call(crearProducto, A.userId, { body: { clientId: randomUUID(), name, salePrice: "700", unit: "UNIDAD", ...extra } })).body.product.id as string;

describe("qué vuelve al estante al anular", () => {
  it("suma las líneas de los que llevan inventario y calla los demás", async () => {
    const huevo = await producto("Huevo", { initialStock: "30" });
    const pan = await producto("Pan", {});
    const linea = (productId: string, quantity: string) => ({ productId, quantity, listPrice: "700", unitPrice: "700" });
    const venta = await call(vender, A.userId, {
      body: { clientId: randomUUID(), items: [linea(huevo, "3"), linea(pan, "2"), linea(huevo, "1")], amount: "4200", cash: "4200" },
    });
    const id = venta.body.sale.id as string;

    expect((await call(queVuelve, A.userId, { id })).body).toEqual({ vuelven: [{ name: "Huevo", unit: "UNIDAD", quantity: "4" }] });
    expect((await call(queVuelve, B.userId, { id })).status).toBe(404);

    const empleado = await prisma.user.create({
      data: { storeId: A.storeId, name: "Ana", username: "ana", pinHash: "x", role: "EMPLOYEE" },
    });
    expect((await call(queVuelve, empleado.id, { id })).status).toBe(403);
  });
});
