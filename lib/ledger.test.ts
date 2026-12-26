import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { buildStatement, canAbonar, canVoidFiado, computeBalance, isDebtor, type LedgerMovement, criterioFiado } from "./ledger";

const d = (s: string) => new Decimal(s);
let n = 0;
const at = (day: number, h = 12) => new Date(Date.UTC(2026, 10, day, h));
const fiado = (amount: string, day: number, extra: Partial<LedgerMovement> = {}): LedgerMovement => ({
  id: `f${++n}`,
  kind: "FIADO",
  amount,
  at: at(day),
  ...extra,
});
const abono = (amount: string, day: number, extra: Partial<LedgerMovement> = {}): LedgerMovement => ({
  id: `a${++n}`,
  kind: "ABONO",
  amount,
  at: at(day),
  ...extra,
});
const VOID = new Date("2026-11-20T00:00:00Z");

describe("computeBalance", () => {
  it("cliente nuevo (sin movimientos): saldo 0 y NO es deudor", () => {
    expect(computeBalance([]).toString()).toBe("0");
    expect(isDebtor(computeBalance([]))).toBe(false);
  });

  it("un fiado: el saldo es el fiado", () => {
    expect(computeBalance([fiado("10000", 1)]).toString()).toBe("10000");
  });

  it("abono parcial: resta", () => {
    expect(computeBalance([fiado("10000", 1), abono("4000", 2)]).toString()).toBe("6000");
  });

  it("abono total: deja el saldo en 0", () => {
    const b = computeBalance([fiado("10000", 1), abono("10000", 2)]);
    expect(b.toString()).toBe("0");
    expect(isDebtor(b)).toBe(false);
  });

  it("varios fiados y varios abonos", () => {
    const b = computeBalance([fiado("10000", 1), fiado("5500", 2), abono("3000", 3), abono("2000", 4), fiado("1000", 5)]);
    expect(b.toString()).toBe("11500");
  });

  it("los anulados quedan FUERA del saldo (fiado y abono)", () => {
    const b = computeBalance([
      fiado("10000", 1),
      fiado("50000", 2, { voidedAt: VOID }), // fiado anulado: no suma
      abono("4000", 3),
      abono("3000", 4, { voidedAt: VOID }), // abono anulado: no resta
    ]);
    expect(b.toString()).toBe("6000");
  });

  it("acepta montos como string, number o Decimal y no pierde exactitud", () => {
    const b = computeBalance([
      { id: "1", kind: "FIADO", amount: 0.1, at: at(1) },
      { id: "2", kind: "FIADO", amount: d("0.2"), at: at(1) },
      { id: "3", kind: "ABONO", amount: "0.3", at: at(2) },
    ]);
    expect(b.toString()).toBe("0"); // con floats daría 5.55e-17
  });
});

describe("buildStatement", () => {
  it("es cronológico (aunque lleguen desordenados) y calcula el saldo resultante de cada línea", () => {
    const rows = buildStatement([abono("4000", 3), fiado("10000", 1), fiado("2000", 2)]);
    expect(rows.map((r) => r.kind)).toEqual(["FIADO", "FIADO", "ABONO"]);
    expect(rows.map((r) => r.balanceAfter.toString())).toEqual(["10000", "12000", "8000"]);
    expect(rows.map((r) => r.voided)).toEqual([false, false, false]);
  });

  it("los anulados se MUESTRAN con marca pero no mueven el saldo corriente", () => {
    const rows = buildStatement([
      fiado("10000", 1),
      fiado("7000", 2, { voidedAt: VOID }),
      abono("3000", 3),
      abono("1000", 4, { voidedAt: VOID }),
      fiado("500", 5),
    ]);
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.voided)).toEqual([false, true, false, true, false]);
    expect(rows.map((r) => r.balanceAfter.toString())).toEqual(["10000", "10000", "7000", "7000", "7500"]);
    expect(rows[1].amount.toString()).toBe("7000"); // el valor del anulado se conserva para mostrarlo
    // el último saldo del extracto es exactamente computeBalance
    expect(rows[rows.length - 1].balanceAfter.equals(computeBalance(rows.map((r) => ({ ...r })))));
  });

  it("cliente sin movimientos: extracto vacío", () => {
    expect(buildStatement([])).toEqual([]);
  });

  it("no muta la entrada y conserva los campos extra", () => {
    const input = [{ ...fiado("1000", 1), note: "pan" }];
    const rows = buildStatement(input);
    expect(rows[0].note).toBe("pan");
    expect(typeof input[0].amount).toBe("string");
  });

  it("misma fecha: createdAt desempata; luego fiado antes que abono; luego id", () => {
    const t = at(1);
    const a = { id: "z", kind: "ABONO" as const, amount: "100", at: t };
    const f = { id: "a", kind: "FIADO" as const, amount: "500", at: t };
    expect(buildStatement([a, f]).map((r) => r.kind)).toEqual(["FIADO", "ABONO"]);
    const early = { ...a, createdAt: new Date(1) };
    const late = { ...f, createdAt: new Date(2) };
    expect(buildStatement([late, early]).map((r) => r.kind)).toEqual(["ABONO", "FIADO"]);
  });
});

describe("reglas de negocio", () => {
  it("canAbonar: no puede superar el saldo", () => {
    expect(canAbonar(d("10000"), d("10000"))).toBe(true);
    expect(canAbonar(d("10000"), d("9999"))).toBe(true);
    expect(canAbonar(d("10000"), d("10001"))).toBe(false);
    expect(canAbonar(d("0"), d("1"))).toBe(false); // cliente que no debe nada
  });

  it("canVoidFiado: se bloquea si el saldo quedaría negativo; con saldo ≥ 0 se permite", () => {
    expect(canVoidFiado(d("10000"), d("10000"))).toBe(true); // queda en 0
    expect(canVoidFiado(d("12000"), d("10000"))).toBe(true);
    expect(canVoidFiado(d("9999"), d("10000"))).toBe(false); // ya abonó más de lo que quedaría debiendo
    expect(canVoidFiado(d("0"), d("10000"))).toBe(false);
  });
});

describe("criterioFiado: único criterio de qué es fiado", () => {
  it("usa la parte fiada de la venta, no el tipo de pago ni el total", () => {
    expect(criterioFiado()).toEqual({ monto: 'v."creditAmount"', condicion: 'v."creditAmount" > 0' });
  });
});
