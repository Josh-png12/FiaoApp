// Tablas de docs/SPRINT2-VENTAS.md §2e y §2j.
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { fechaEfectiva, liquidar, subtotalLinea, sumarMedios, sumarSubtotales, tipoDePago } from "./venta-calculo";

const d = (v: string | number) => new Decimal(v);
const medios = (cash: string, transfer = "0", credit = "0") => ({ cash: d(cash), transfer: d(transfer), credit: d(credit) });

describe("subtotales (§2e)", () => {
  it.each([
    ["0.500", "3500", "1750"],
    ["0.333", "4200", "1399"], // 1.398,6
    ["1.500", "2333", "3500"], // 3.499,5 → mitad hacia arriba
    ["0.001", "100", "0"], // 0,1: quien llama lo rechaza
  ])("%s × %s = %s", (q, p, esperado) => {
    expect(subtotalLinea(d(q), d(p)).toFixed()).toBe(esperado);
  });

  it("cada línea se redondea una sola vez: 503 + 503 = 1.006, no 1.005", () => {
    const linea = subtotalLinea(d("0.335"), d("1500")); // 502,5
    expect(linea.toFixed()).toBe("503");
    expect(sumarSubtotales([linea, linea]).toFixed()).toBe("1006");
    expect(sumarSubtotales([]).toFixed()).toBe("0");
  });
});

describe("redondeo del efectivo (§2e)", () => {
  it.each([
    ["1399", medios("1399"), "1350", "49"],
    ["1350", medios("1350"), "1350", "0"],
    ["49", medios("49"), "49", "0"], // redondear daría $0
    ["1399", medios("399", "0", "1000"), "1399", "0"], // con parte fiada
    ["1399", medios("399", "1000"), "1399", "0"], // con parte por transferencia
    ["1399", medios("0", "1399"), "1399", "0"],
  ])("%s → cobra %s", (amount, m, total, rounding) => {
    const r = liquidar(d(amount), m)!;
    expect([r.total.toFixed(), r.rounding.toFixed()]).toEqual([total, rounding]);
    expect(sumarMedios(r).toFixed()).toBe(total); // lo que se guarda siempre suma el total
  });

  it.each([medios("1398"), medios("1400"), medios("1399", "1"), medios("0")])("medios que no suman → null", (m) => {
    expect(liquidar(d("1399"), m)).toBeNull();
  });
});

describe("paymentType desde los montos (§2a)", () => {
  it.each([
    [medios("100"), null, "CASH"],
    [medios("0", "0", "100"), null, "CREDIT"],
    [medios("0", "100"), "NEQUI", "NEQUI"],
    [medios("0", "100"), "DAVIPLATA", "DAVIPLATA"],
    [medios("0", "100"), "TRANSFER", "TRANSFER"],
    [medios("50", "50"), "NEQUI", "MIXED"],
    [medios("50", "0", "50"), null, "MIXED"],
    [medios("0", "50", "50"), "TRANSFER", "MIXED"],
    [medios("30", "30", "40"), "DAVIPLATA", "MIXED"],
  ] as const)("%o %s → %s", (m, canal, tipo) => {
    expect(tipoDePago(m, canal)).toBe(tipo);
  });

  it("sin ningún medio o sin canal es un error de programación", () => {
    expect(() => tipoDePago(medios("0"), null)).toThrow();
    expect(() => tipoDePago(medios("0", "10"), null)).toThrow();
  });
});

describe("fechaEfectiva (§2j)", () => {
  const ahora = new Date("2026-12-26T15:00:00.000Z");
  const en = (ms: number) => new Date(ahora.getTime() + ms).toISOString();
  const H = 3600_000;
  const M = 60_000;

  it("ausente → ahora, sin marca", () => {
    for (const v of [undefined, null]) {
      expect(fechaEfectiva(v, ahora)).toEqual({ soldAt: ahora, occurredAtDevice: null, dateNeedsReview: false });
    }
  });

  it.each([
    ["ahora", 0],
    ["72 h exactas", -72 * H],
    ["5 min en el futuro", 5 * M],
  ])("dentro de la ventana (%s): se usa", (_n, ms) => {
    const r = fechaEfectiva(en(ms), ahora);
    expect([r.soldAt.toISOString(), r.occurredAtDevice?.toISOString(), r.dateNeedsReview]).toEqual([en(ms), en(ms), false]);
  });

  it.each([
    ["72 h y 1 s", -72 * H - 1000],
    ["5 min y 1 s", 5 * M + 1000],
    ["hace 10 días", -240 * H],
  ])("fuera de la ventana (%s): hora del servidor, declarada intacta y marca", (_n, ms) => {
    expect(fechaEfectiva(en(ms), ahora)).toEqual({ soldAt: ahora, occurredAtDevice: new Date(en(ms)), dateNeedsReview: true });
  });

  it("acepta zona de Bogotá", () => {
    expect(fechaEfectiva("2026-12-26T09:30:00-05:00", ahora).soldAt.toISOString()).toBe("2026-12-26T14:30:00.000Z");
  });

  it.each([
    "ayer",
    "",
    "2026-12-26",
    "2026-12-26T09:30:00", // sin zona
    "2026-02-30T09:30:00Z", // no existe
    "2026-13-01T09:30:00Z",
    "2026-12-26T24:00:00Z",
    "0000-01-01T00:00:00Z",
    "+275760-01-01T00:00:00Z",
    1766761200000,
    {},
    true,
  ])("ilegible %o: ahora, sin hora declarada y marcada", (v) => {
    expect(fechaEfectiva(v, ahora)).toEqual({ soldAt: ahora, occurredAtDevice: null, dateNeedsReview: true });
  });
});
