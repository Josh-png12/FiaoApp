// Ventas → Resumen contra la base: hora de Bogotá, lunes, cambio de mes y año, anuladas, abonos, dos tiendas y permiso.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/negocio/route";
import { resumenDeHoy, ultimosSieteDias } from "@/lib/hoy";
import { sum } from "@/lib/money";
import { resumenDelNegocio } from "@/lib/negocio";
import { call, logQueries } from "./api";
import { linea, montos, prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

let A: Seed;
let B: Seed;
let empleado = "";
const bogota = (s: string) => new Date(`${s}-05:00`);
const AHORA = bogota("2027-01-02T18:00:00"); // sábado; la semana empezó el lunes 28 de diciembre de 2026

const venta = (s: Seed, cuando: string, total: string, o: Record<string, unknown> = {}) =>
  prisma.sale.create({
    data: { storeId: s.storeId, createdByUserId: s.userId, soldAt: bogota(cuando), ...montos("CASH", total), ...o },
  });
const abono = (s: Seed, cuando: string, amount: string, method: "CASH" | "NEQUI" = "CASH") =>
  prisma.payment.create({
    data: { storeId: s.storeId, createdByUserId: s.userId, customerId: s.customerId, amount, method, paidAt: bogota(cuando) },
  });

beforeAll(async () => {
  await resetDb();
  ({ A, B } = await seedTwoStores());
  // La venta sembrada tiene la fecha real de la corrida: se saca de la historia de la prueba.
  for (const s of [A, B]) await prisma.sale.update({ where: { id: s.saleId }, data: { soldAt: bogota("2020-01-01T12:00:00") } });
  empleado = (await prisma.user.create({ data: { storeId: A.storeId, name: "Caja", role: "EMPLOYEE", username: "caja", pinHash: "x" } })).id;

  // Semana pasada (21–27 dic).
  await venta(A, "2026-12-21T08:00:00", "4000");
  await venta(A, "2026-12-26T17:59:00", "6000"); // sábado, antes de "esta misma hora"
  await venta(A, "2026-12-26T18:01:00", "900000"); // sábado, después: no entra en la comparación
  // Esta semana.
  await venta(A, "2026-12-27T23:59:59", "111"); // domingo: todavía es de la semana pasada
  await venta(A, "2026-12-28T00:00:00", "2000"); // lunes a las 00:00: ya es de esta
  await venta(A, "2026-12-31T23:59:00", "3000"); // fin de año
  await venta(A, "2027-01-01T00:00:00", "5000"); // año nuevo
  // Mixta: 5.000 en efectivo + 10.000 fiado, y luego un abono de 4.000 por Nequi.
  await prisma.sale.create({
    data: {
      storeId: A.storeId, createdByUserId: A.userId, customerId: A.customerId, soldAt: bogota("2027-01-02T09:00:00"),
      paymentType: "MIXED", total: "15000", cashAmount: "5000", creditAmount: "10000",
      items: { create: [{ productId: A.productId, ...linea("15") }] },
    },
  });
  await abono(A, "2027-01-02T10:00:00", "4000", "NEQUI");
  // Anuladas: ni la venta ni el abono cuentan.
  await venta(A, "2027-01-02T11:00:00", "70000", { voidedAt: bogota("2027-01-02T12:00:00"), voidedByUserId: A.userId, voidReason: "de prueba" });
  await prisma.payment.create({
    data: {
      storeId: A.storeId, createdByUserId: A.userId, customerId: A.customerId, amount: "900", paidAt: bogota("2027-01-02T12:00:00"),
      voidedAt: bogota("2027-01-02T12:30:00"), voidedByUserId: A.userId, voidReason: "de prueba",
    },
  });
  // Otra tienda: nada de esto puede aparecer en A.
  await venta(B, "2027-01-02T09:00:00", "123456");
}, 180_000);

describe("la semana", () => {
  it("las cuatro cifras, sin anuladas, sin la otra tienda y con el abono solo en lo que entró", async () => {
    const r = await resumenDelNegocio(A.storeId, "semana", 0, AHORA);
    expect([r.desde, r.hasta]).toEqual(["2026-12-28", "2027-01-03"]);
    expect([r.vendido, r.entro, r.fiado, r.ventas]).toEqual(["25000.00", "19000.00", "10000.00", 4]);
    expect(r.pagos).toEqual({ efectivo: "15000.00", transferencia: "0.00", fiado: "10000.00" });
    expect(r.entroPor).toEqual({ efectivo: "15000.00", transferencia: "4000.00", abonos: "4000.00" });
  });

  it("me deben es la cartera de hoy: fiado menos abonos vigentes", async () => {
    expect((await resumenDelNegocio(A.storeId, "semana", 0, AHORA)).meDeben).toBe("6000.00");
    expect((await resumenDelNegocio(B.storeId, "semana", 0, AHORA)).meDeben).toBe("0.00");
  });

  it("cada venta cae en su día de Bogotá y los días suman el total", async () => {
    const r = await resumenDelNegocio(A.storeId, "semana", 0, AHORA);
    expect(Object.fromEntries(r.serie.map((p) => [p.clave, p.vendido]))).toEqual({
      "2026-12-28": "2000.00", "2026-12-29": "0.00", "2026-12-30": "0.00", "2026-12-31": "3000.00",
      "2027-01-01": "5000.00", "2027-01-02": "15000.00", "2027-01-03": "0.00",
    });
    expect(sum(r.serie.map((p) => p.vendido)).toFixed(2)).toBe(r.vendido);
    expect(r.serie.reduce((n, p) => n + p.ventas, 0)).toBe(r.ventas);
  });

  it("compara con la pasada solo hasta el mismo día y hora", async () => {
    const r = await resumenDelNegocio(A.storeId, "semana", 0, AHORA);
    expect(r.anterior).toEqual({ desde: "2026-12-21", vendido: "10000.00", ventas: 2 });
  });

  it("la semana pasada completa incluye el domingo por la noche", async () => {
    const r = await resumenDelNegocio(A.storeId, "semana", 1, AHORA);
    expect([r.desde, r.vendido, r.actual]).toEqual(["2026-12-21", "910111.00", false]);
    expect(r.anterior).toBeNull(); // no hubo ventas la semana del 14
    expect(r.hayAnteriores).toBe(true); // pero sí en 2020
  });

  it("productos: lo que más se vendió, con cantidad y unidad; lo vendido por valor se informa aparte", async () => {
    const r = await resumenDelNegocio(A.storeId, "semana", 0, AHORA);
    expect(r.productos).toEqual([
      { productId: A.productId, name: "Producto A", unit: "UNIDAD", iconKey: null, quantity: "15", total: "15000.00" },
    ]);
    expect(r.porValor).toEqual({ total: "10000.00", ventas: 3 });
  });
});

describe("el mes y el día", () => {
  it("el mes empieza el 1: diciembre y enero no se mezclan", async () => {
    const enero = await resumenDelNegocio(A.storeId, "mes", 0, AHORA);
    expect([enero.desde, enero.hasta, enero.vendido]).toEqual(["2027-01-01", "2027-01-31", "20000.00"]);
    const diciembre = await resumenDelNegocio(A.storeId, "mes", 1, AHORA);
    expect([diciembre.desde, diciembre.hasta, diciembre.vendido]).toEqual(["2026-12-01", "2026-12-31", "915111.00"]);
  });

  it("el día se ve por horas de Bogotá", async () => {
    const r = await resumenDelNegocio(A.storeId, "dia", 0, AHORA);
    expect([r.vendido, r.serie.length, r.serie[9].vendido, r.serie[10].entro, r.serie[11].vendido]).toEqual(
      ["15000.00", 24, "15000.00", "4000.00", "0.00"]
    );
    const ayer = await resumenDelNegocio(A.storeId, "dia", 1, AHORA);
    expect([ayer.desde, ayer.vendido, ayer.serie[0].vendido]).toEqual(["2027-01-01", "5000.00", "5000.00"]);
  });

  it("/hoy y las barras de 7 días dicen lo mismo que el resumen", async () => {
    const semana = await resumenDelNegocio(A.storeId, "dia", 0, AHORA);
    const hoy = await resumenDeHoy(A.storeId, { userId: A.userId, role: "OWNER" }, AHORA);
    expect([hoy.vendido, hoy.entro, hoy.fiado, hoy.meDeben]).toEqual([semana.vendido, semana.entro, semana.fiado, semana.meDeben]);
    const dias = await ultimosSieteDias(A.storeId, AHORA);
    expect(dias.map((d) => d.dia)[0]).toBe("2026-12-27");
    expect(dias.map((d) => d.vendido)).toEqual(["111.00", "2000.00", "0.00", "0.00", "3000.00", "5000.00", "15000.00"]);
  });
});

describe("GET /api/negocio", () => {
  it("es solo del dueño: el empleado recibe 403 y ninguna cifra", async () => {
    const r = await call(GET, empleado, { path: "/api/negocio?periodo=semana" });
    expect(r.status).toBe(403);
    expect(r.body).not.toHaveProperty("vendido");
  });

  it("responde con la tienda de la sesión y rechaza filtros raros", async () => {
    const r = await call(GET, B.userId, { path: "/api/negocio?periodo=mes&atras=0" });
    expect([r.status, r.body.periodo]).toEqual([200, "mes"]);
    for (const q of ["periodo=año", "atras=-1", "atras=1.5", "atras=401", "periodo="]) {
      expect((await call(GET, A.userId, { path: `/api/negocio?${q}` })).status).toBe(400);
    }
  });

  it("son dos consultas, en paralelo", async () => {
    const log = logQueries();
    try {
      expect(await log.trips(() => resumenDelNegocio(A.storeId, "mes", 0, AHORA))).toBe(2);
    } finally {
      await log.restore();
    }
  });
});
