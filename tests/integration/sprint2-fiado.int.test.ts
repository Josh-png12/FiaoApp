// D3: una venta mixta cuenta como fiado SOLO por su parte fiada, en todas las superficies.
import { beforeAll, describe, expect, it } from "vitest";
import { listCustomers, portfolioSummary, registerAbono, getCustomer } from "@/lib/fiados";
import { resumenDeHoy } from "@/lib/hoy";
import { money } from "@/lib/money";
import { prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

let A: Seed;
let B: Seed;

beforeAll(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
  for (const s of [A, B]) {
    await prisma.sale.create({
      data: {
        storeId: s.storeId, createdByUserId: s.userId, customerId: s.customerId,
        paymentType: "MIXED", total: "15000", cashAmount: "5000", creditAmount: "10000",
      },
    });
  }
}, 120_000);

describe("venta mixta de $15.000 ($5.000 en efectivo + $10.000 fiado)", () => {
  it("/hoy: vendido = todo (con la venta sembrada de $1.000), me entró = lo pagado, fiado = solo la parte fiada, sin cruzar tiendas", async () => {
    expect(await resumenDeHoy(A.storeId, { userId: A.userId, role: "OWNER" })).toEqual({ vendido: "16000.00", entro: "6000.00", fiado: "10000.00", meDeben: "10000.00" });
  });

  it("ficha, lista y cartera suman solo la parte fiada", async () => {
    expect((await getCustomer(A.storeId, A.customerId))?.balance).toBe("10000.00");
    expect((await listCustomers(A.storeId, {})).customers.map((c) => c.balance)).toEqual(["10000.00"]);
    expect((await portfolioSummary(A.storeId)).totalOwed).toBe("10000.00");
  });

  it("el abono guarda el medio; sin medio queda en efectivo", async () => {
    const abono = (method: "NEQUI" | undefined, n: number) =>
      registerAbono(A.storeId, A.userId, {
        customerId: A.customerId, amount: money("1000"), note: null, method,
        clientId: `7b1f6c2e-5a43-4d0a-9d55-0c8f3e1a2b4${n}`,
      });
    expect((await abono("NEQUI", 1)).kind).toBe("ok");
    expect((await abono(undefined, 2)).kind).toBe("ok");
    const medios = await prisma.payment.findMany({ where: { storeId: A.storeId }, orderBy: { paidAt: "asc" }, select: { method: true } });
    expect(medios.map((p) => p.method)).toEqual(["NEQUI", "CASH"]);
    expect((await getCustomer(A.storeId, A.customerId))?.balance).toBe("8000.00");
    expect((await getCustomer(B.storeId, B.customerId))?.balance).toBe("10000.00");
  });
});
