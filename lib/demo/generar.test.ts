import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { bogotaDateKey } from "@/lib/dates";
import { ZERO, sum } from "@/lib/money";
import { sumarDias } from "@/lib/periodos";
import { subtotalLinea, tipoDePago } from "@/lib/venta-calculo";
import { CATALOGO } from "./catalogo";
import { esTiendaDemo, DEMO, revisarDestino } from "./constantes";
import { DIAS_DE_HISTORIA, generarDemo } from "./generar";

const AHORA = new Date("2026-12-31T16:30:00-05:00");
const datos = generarDemo(1, AHORA);
const vivas = datos.ventas.filter((v) => !v.voided);
const porDia = Map.groupBy(datos.ventas, (v) => bogotaDateKey(v.at));
const texto = (d: unknown) => JSON.stringify(d);

describe("generarDemo", () => {
  it("la misma semilla y la misma hora dan los mismos datos", () => {
    expect(texto(generarDemo(1, AHORA))).toBe(texto(datos));
    expect(texto(generarDemo(2, AHORA))).not.toBe(texto(datos));
  });

  it("tiene 60 productos y 18 clientes", () => {
    expect(CATALOGO).toHaveLength(60);
    expect(new Set(CATALOGO.map((p) => p.name)).size).toBe(60);
    expect(datos.clientes).toHaveLength(18);
  });

  it("nada queda en el futuro y la historia son 90 días con algún día cerrado", () => {
    const momentos = [
      ...datos.ventas.flatMap((v) => [v.at, v.voided?.at ?? v.at]),
      ...datos.abonos.map((a) => a.at),
      ...datos.entradas.map((e) => e.at),
    ];
    expect(momentos.every((m) => m <= AHORA)).toBe(true);
    expect([...porDia.keys()].sort()[0]).toBe(sumarDias("2026-12-31", -(DIAS_DE_HISTORIA - 1)));
    expect(porDia.size).toBe(DIAS_DE_HISTORIA - 2);
  });

  it("entre 20 y 45 ventas por día completo; hoy también tiene", () => {
    for (const [dia, ventas] of porDia) {
      if (dia !== "2026-12-31") expect(ventas.length, dia).toBeGreaterThanOrEqual(20);
      expect(ventas.length, dia).toBeLessThanOrEqual(45);
    }
    expect(porDia.get("2026-12-31")!.length).toBeGreaterThanOrEqual(3);
  });

  it("de madrugada también hay ventas de hoy, sin hora futura", () => {
    const temprano = new Date("2026-12-31T00:30:00-05:00");
    const hoy = generarDemo(1, temprano).ventas.filter((v) => bogotaDateKey(v.at) === "2026-12-31");
    expect(hoy.length).toBeGreaterThan(0);
    expect(hoy.every((v) => v.at <= temprano)).toBe(true);
  });

  it("las cuentas cuadran en cada venta (lo mismo que exigen los CHECK)", () => {
    for (const v of datos.ventas) {
      expect(v.cash.plus(v.transfer).plus(v.credit).toFixed(2), v.id).toBe(v.total.toFixed(2));
      expect(v.total.gt(0), v.id).toBe(true);
      expect(v.credit.gt(0) === (v.customerId !== null), v.id).toBe(true);
      expect(v.transfer.gt(0) === (v.transferMethod !== null), v.id).toBe(true);
      expect(v.paymentType).toBe(tipoDePago(v, v.transferMethod));
      for (const i of v.items) expect(i.subtotal.eq(subtotalLinea(i.quantity, i.price)), i.id).toBe(true);
      if (v.items.length) expect(v.total.toFixed(2)).toBe(sum(v.items.map((i) => i.subtotal)).minus(v.discount).minus(v.rounding).toFixed(2));
    }
  });

  it("hay de todo: por valor, mixtas, con descuento, anuladas con motivo y dos autores", () => {
    expect(datos.ventas.some((v) => v.items.length === 0)).toBe(true);
    expect(datos.ventas.some((v) => v.cash.gt(0) && v.transfer.gt(0))).toBe(true);
    expect(datos.ventas.some((v) => v.cash.gt(0) && v.credit.gt(0))).toBe(true);
    expect(datos.ventas.filter((v) => v.discount.gt(0)).every((v) => v.autor === DEMO.owner.id)).toBe(true);
    expect(datos.ventas.some((v) => v.discount.gt(0))).toBe(true);
    const anuladas = datos.ventas.filter((v) => v.voided);
    expect(anuladas.length).toBeGreaterThan(5);
    expect(anuladas.every((v) => v.credit.isZero() && v.voided!.reason.length >= 3)).toBe(true);
    expect(new Set(datos.ventas.map((v) => v.autor))).toEqual(new Set([DEMO.owner.id, DEMO.employee.id]));
  });

  it("ningún saldo queda negativo en ningún momento, con varias semillas y horas", () => {
    for (const [semilla, ahora] of [[1, AHORA], [7, AHORA], [20261231, new Date("2027-03-15T11:00:00-05:00")]] as const) {
      const d = generarDemo(semilla, ahora);
      const movimientos = [
        ...d.ventas.filter((v) => !v.voided && v.credit.gt(0)).map((v) => ({ c: v.customerId!, at: v.at, x: v.credit })),
        ...d.abonos.map((a) => ({ c: a.customerId, at: a.at, x: a.amount.negated() })),
      ].sort((a, b) => a.at.getTime() - b.at.getTime() || b.x.comparedTo(a.x));
      const saldo = new Map<string, Decimal>();
      for (const m of movimientos) {
        const nuevo = (saldo.get(m.c) ?? ZERO).plus(m.x);
        expect(nuevo.gte(0), `${semilla} ${m.c}`).toBe(true);
        saldo.set(m.c, nuevo);
      }
      const debe = (trato: string) => d.clientes.filter((c) => c.trato === trato).map((c) => saldo.get(c.id) ?? ZERO);
      expect(debe("alDia").every((s) => s.isZero())).toBe(true);
      expect(debe("atrasado").every((s) => s.gt(0))).toBe(true);
    }
  });

  it("deja las existencias como se quieren: algunas pocas, una en negativo y otras sin inventario", () => {
    const quedan = datos.productos
      .filter((p) => p.trackStockSince)
      .map((p) => ({
        inv: p.inv,
        q: sum(datos.entradas.filter((e) => e.productId === p.id).map((e) => e.quantity)).minus(
          sum(vivas.flatMap((v) => v.items).filter((i) => i.productId === p.id).map((i) => i.quantity))
        ),
      }));
    expect(quedan.filter((x) => x.inv === "negativo").map((x) => x.q.toNumber())).toEqual([-3]);
    expect(quedan.filter((x) => x.inv === "poco").every((x) => x.q.gte(1) && x.q.lte(3))).toBe(true);
    expect(quedan.filter((x) => x.inv === "bien").every((x) => x.q.gte(8))).toBe(true);
    expect(datos.productos.filter((p) => !p.trackStockSince).length).toBeGreaterThan(3);
    expect(datos.entradas.every((e) => e.quantity.gt(0))).toBe(true);
  });
});

describe("guardas", () => {
  const url = (host: string) => `postgresql://u:secreto@${host}.example.neon.tech/db`;

  it("solo desarrollo y pruebas, nunca producción", () => {
    expect(revisarDestino(url("ep-soft-flower-123-pooler"), undefined)).toBe("desarrollo");
    expect(revisarDestino(url("ep-lucky-surf-9"), "test")).toBe("pruebas");
    for (const mala of [url("ep-otra-cosa-1"), url("localhost"), url("ep-soft-flowerx-1"), "", undefined]) {
      expect(() => revisarDestino(mala, undefined)).toThrow(/no se toca nada/);
    }
    expect(() => revisarDestino(url("ep-soft-flower-123"), "production")).toThrow(/producción/);
  });

  it("el mensaje de error no lleva la URL", () => {
    expect(() => revisarDestino(url("ep-otra-1"), undefined)).not.toThrow(/secreto|neon/);
  });

  it("la etiqueta es solo de la tienda reservada", () => {
    expect(esTiendaDemo({ id: DEMO.storeId, code: DEMO.code })).toBe(true);
    expect(esTiendaDemo({ id: DEMO.storeId, code: "AAAAAA" })).toBe(false);
    expect(esTiendaDemo({ id: "otra", code: DEMO.code })).toBe(false);
  });
});
