// =====================================================================
// lib/venta-calculo.ts — Cuentas de una venta. FUNCIONES PURAS con Decimal (sin BD, sin Node).
// docs/SPRINT2-VENTAS.md §2a (medios), §2e (subtotales y redondeo), §2j (fecha).
// =====================================================================
import Decimal from "decimal.js";
import { ZERO, redondeoEfectivo } from "@/lib/money";

/** round(cantidad × precio, 0), mitad hacia arriba, UNA vez por línea. Puede dar 0: quien llama lo rechaza. */
export function subtotalLinea(quantity: Decimal, unitPrice: Decimal): Decimal {
  return quantity.times(unitPrice).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
}

export const sumarSubtotales = (subtotals: Decimal[]): Decimal => subtotals.reduce<Decimal>((a, s) => a.plus(s), ZERO);

export interface Medios {
  cash: Decimal;
  transfer: Decimal;
  credit: Decimal;
}

export const sumarMedios = (m: Medios): Decimal => m.cash.plus(m.transfer).plus(m.credit);

export interface Liquidacion extends Medios {
  /** Lo que se cobra: el valor menos el redondeo. */
  total: Decimal;
  /** Lo descontado al efectivo (0–49). */
  rounding: Decimal;
}

/**
 * De "cuánto vale" (Σ subtotales − descuento) y "cómo paga" a lo que se guarda. El redondeo solo aplica a una venta
 * 100 % en efectivo, así que se resta del efectivo. null si los medios no suman el valor.
 */
export function liquidar(amount: Decimal, medios: Medios): Liquidacion | null {
  if (!sumarMedios(medios).equals(amount)) return null;
  const rounding = redondeoEfectivo(amount, medios);
  return {
    total: amount.minus(rounding),
    rounding,
    cash: medios.cash.minus(rounding),
    transfer: medios.transfer,
    credit: medios.credit,
  };
}

export type TransferMethod = "NEQUI" | "DAVIPLATA" | "TRANSFER";
export type PaymentTypeName = "CASH" | "CREDIT" | "NEQUI" | "DAVIPLATA" | "TRANSFER" | "MIXED";

/** Etiqueta de la venta, derivada de los montos (ningún cálculo de dinero la usa). */
export function tipoDePago(medios: Medios, transferMethod: TransferMethod | null): PaymentTypeName {
  const usados = [medios.cash, medios.transfer, medios.credit].filter((v) => v.gt(0)).length;
  if (usados === 0) throw new Error("Una venta sin ningún medio de pago no existe");
  if (usados > 1) return "MIXED";
  if (medios.cash.gt(0)) return "CASH";
  if (medios.credit.gt(0)) return "CREDIT";
  if (!transferMethod) throw new Error("Transferencia sin canal");
  return transferMethod;
}

// ---------- Fecha (§2j) ----------
export const HORAS_ATRAS_MS = 72 * 3600_000;
export const MINUTOS_ADELANTE_MS = 5 * 60_000;

export interface FechaEfectiva {
  soldAt: Date;
  occurredAtDevice: Date | null;
  dateNeedsReview: boolean;
}

// ISO 8601 CON zona (Z o ±hh:mm): sin zona no se sabe qué instante es.
const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):?(\d{2}))$/;

/** El instante que declaró el dispositivo, o null si no se puede leer (incluidas fechas que no existen). */
export function leerFechaDispositivo(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const m = ISO.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi, s, zh, zm] = m.slice(1).map((x) => Number(x ?? 0));
  const diasDelMes = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (y < 1970 || y > 9998 || mo < 1 || mo > 12 || d < 1 || d > diasDelMes) return null;
  if (h > 23 || mi > 59 || s > 59 || zh > 23 || zm > 59) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** NUNCA rechaza: fuera de la ventana usa la hora del servidor, conserva la declarada y marca "por revisar". */
export function fechaEfectiva(occurredAt: unknown, ahora: Date): FechaEfectiva {
  if (occurredAt === undefined || occurredAt === null) return { soldAt: ahora, occurredAtDevice: null, dateNeedsReview: false };
  const device = leerFechaDispositivo(occurredAt);
  if (!device) return { soldAt: ahora, occurredAtDevice: null, dateNeedsReview: true };
  const diff = device.getTime() - ahora.getTime();
  const dentro = diff >= -HORAS_ATRAS_MS && diff <= MINUTOS_ADELANTE_MS;
  return { soldAt: dentro ? device : ahora, occurredAtDevice: device, dateNeedsReview: !dentro };
}
