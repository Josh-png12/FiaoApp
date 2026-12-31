// Tienda de demostración contra la BD de pruebas: rehacerla no duplica, borrarla no toca a otras tiendas, el Resumen
// coincide con lo generado y se aborta si lo reservado es de otra tienda.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bogotaDateKey } from "@/lib/dates";
import { DEMO } from "@/lib/demo/constantes";
import { generarDemo } from "@/lib/demo/generar";
import { borrarDemo, reiniciarDemo } from "@/lib/demo/tienda";
import { sum } from "@/lib/money";
import { resumenDelNegocio } from "@/lib/negocio";
import { rangoDePeriodo } from "@/lib/periodos";
import { portfolioSummary } from "@/lib/fiados";
import { prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

const AHORA = new Date("2026-12-31T16:30:00-05:00");
const datos = generarDemo(1, AHORA);
const destino = { db: prisma, url: process.env.DATABASE_URL, nodeEnv: "test" };
const pin = { owner: "x", employee: "y", version: 1 };
let A: Seed;

async function conteos(where: { storeId?: string | { not: string } }) {
  return Promise.all(
    [prisma.user, prisma.customer, prisma.product, prisma.stockEntry, prisma.sale, prisma.saleItem, prisma.payment].map((m) =>
      (m as unknown as { count(a: object): Promise<number> }).count({ where })
    )
  );
}
const ajenas = () => conteos({ storeId: { not: DEMO.storeId } });
const esperado = [
  2,
  datos.clientes.length,
  datos.productos.length,
  datos.entradas.length,
  datos.ventas.length,
  datos.ventas.reduce((n, v) => n + v.items.length, 0),
  datos.abonos.length,
];

beforeAll(async () => {
  await resetDb();
  ({ A } = await seedTwoStores());
});
// La última prueba le presta el código reservado a otra tienda: la base no puede quedar así.
afterAll(async () => {
  await resetDb();
});

describe("tienda de demostración", () => {
  it("se crea completa y correrlo dos veces no duplica ni toca a otras tiendas", async () => {
    const antes = await ajenas();
    await reiniciarDemo(destino, datos, pin);
    expect(await conteos({ storeId: DEMO.storeId })).toEqual(esperado);
    await reiniciarDemo(destino, datos, pin);
    expect(await conteos({ storeId: DEMO.storeId })).toEqual(esperado);
    expect(await prisma.store.count({ where: { code: DEMO.code } })).toBe(1);
    // La segunda vez se suben las versiones de sesión: el PIN anterior deja de servir.
    const usuarios = await prisma.user.findMany({ where: { storeId: DEMO.storeId }, select: { tokenVersion: true } });
    expect(usuarios.map((u) => u.tokenVersion)).toEqual([1, 1]);
    expect(await ajenas()).toEqual(antes);
  }, 600_000);

  it("el Resumen y Me deben coinciden con lo generado", async () => {
    for (const periodo of ["dia", "semana", "mes"] as const) {
      const rango = rangoDePeriodo(periodo, 0, AHORA);
      const dentro = (d: Date) => bogotaDateKey(d) >= rango.desde && d <= AHORA;
      const ventas = datos.ventas.filter((v) => !v.voided && dentro(v.at));
      const r = await resumenDelNegocio(DEMO.storeId, periodo, 0, AHORA);
      expect(r.vendido).toBe(sum(ventas.map((v) => v.total)).toFixed(2));
      expect(r.fiado).toBe(sum(ventas.map((v) => v.credit)).toFixed(2));
      expect(r.entro).toBe(
        sum([...ventas.map((v) => v.cash.plus(v.transfer)), ...datos.abonos.filter((a) => dentro(a.at)).map((a) => a.amount)]).toFixed(2)
      );
      expect(r.ventas).toBe(ventas.length);
    }
    const meDeben = sum(datos.ventas.filter((v) => !v.voided).map((v) => v.credit)).minus(sum(datos.abonos.map((a) => a.amount)));
    expect((await portfolioSummary(DEMO.storeId)).totalOwed).toBe(meDeben.toFixed(2));
  });

  it("borrar la quita solo a ella", async () => {
    const antes = await ajenas();
    expect(await borrarDemo(destino)).toBe(true);
    expect(await conteos({ storeId: DEMO.storeId })).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(await prisma.store.count({ where: { id: DEMO.storeId } })).toBe(0);
    expect(await ajenas()).toEqual(antes);
    expect(await borrarDemo(destino)).toBe(false);
  }, 600_000);

  it("aborta sin tocar nada si el código es de otra tienda", async () => {
    await prisma.store.update({ where: { id: A.storeId }, data: { code: DEMO.code } });
    const antes = await ajenas();
    await expect(reiniciarDemo(destino, datos, pin)).rejects.toThrow(/otra tienda/);
    await expect(borrarDemo(destino)).rejects.toThrow(/otra tienda/);
    expect(await ajenas()).toEqual(antes);
    expect(await prisma.store.count({ where: { id: DEMO.storeId } })).toBe(0);
  });

  it("se niega en producción", async () => {
    await expect(borrarDemo({ ...destino, nodeEnv: "production" })).rejects.toThrow(/producción/);
  });
});
