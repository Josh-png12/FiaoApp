// =====================================================================
// lib/ledger.ts — Cuaderno de fiados: saldo y extracto. FUNCIONES PURAS con Decimal (sin BD, sin Node).
//
//   saldo = SUM(fiados no anulados) − SUM(abonos no anulados)      (siempre derivado, nunca cacheado)
//
// Los movimientos anulados NO afectan el saldo corriente, pero el extracto los muestra (con marca).
// Reglas de negocio (aprobadas) que se expresan aquí para probarlas sin base de datos:
//   - un abono no puede ser mayor al saldo actual (canAbonar)
//   - anular un fiado se BLOQUEA si el saldo resultante quedaría negativo (canVoidFiado)
//   - anular un abono siempre se permite (el saldo sube)
// =====================================================================
import Decimal from "decimal.js";
import { money, ZERO } from "@/lib/money";

/**
 * ÚNICO criterio de "qué venta cuenta como fiado y por cuánto" (docs/SPRINT2-VENTAS.md, D3). Todo SQL que sume o
 * liste fiado lo usa. Es SQL ESTÁTICO: la consulta debe nombrar "Sale" con el alias v.
 * No mira anulaciones: cada consulta filtra "voidedAt" (el historial muestra las anuladas).
 */
export function criterioFiado(): { monto: string; condicion: string } {
  return { monto: 'v."creditAmount"', condicion: 'v."creditAmount" > 0' };
}

export type MovementKind = "FIADO" | "ABONO";

export interface LedgerMovement {
  id: string;
  kind: MovementKind;
  amount: string | number | Decimal;
  /** Fecha del movimiento (soldAt / paidAt). */
  at: Date;
  voidedAt?: Date | null;
  /** Desempate cuando dos movimientos tienen la misma fecha. */
  createdAt?: Date;
}

export type StatementRow<T extends LedgerMovement> = Omit<T, "amount"> & {
  amount: Decimal;
  /** true si el movimiento está anulado (no cuenta en el saldo). */
  voided: boolean;
  /** Saldo del cliente DESPUÉS de este movimiento (un anulado deja el saldo como estaba). */
  balanceAfter: Decimal;
};

const KIND_ORDER: Record<MovementKind, number> = { FIADO: 0, ABONO: 1 };

/** Orden cronológico estable: fecha, luego createdAt, luego fiado antes que abono, luego id. */
export function compareMovements(a: LedgerMovement, b: LedgerMovement): number {
  const d = a.at.getTime() - b.at.getTime();
  if (d !== 0) return d;
  if (a.createdAt && b.createdAt) {
    const c = a.createdAt.getTime() - b.createdAt.getTime();
    if (c !== 0) return c;
  }
  const k = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  if (k !== 0) return k;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Efecto del movimiento sobre el saldo: + fiado, − abono, 0 si está anulado. */
export function signedAmount(m: Pick<LedgerMovement, "kind" | "amount" | "voidedAt">): Decimal {
  if (m.voidedAt) return ZERO;
  const v = money(m.amount);
  return m.kind === "FIADO" ? v : v.negated();
}

/** Saldo = fiados no anulados − abonos no anulados. Un cliente sin movimientos debe 0. */
export function computeBalance<T extends Pick<LedgerMovement, "kind" | "amount" | "voidedAt">>(movements: T[]): Decimal {
  return movements.reduce<Decimal>((acc, m) => acc.plus(signedAmount(m)), ZERO);
}

/** Extracto cronológico (del más viejo al más nuevo) con el saldo resultante de cada línea. */
export function buildStatement<T extends LedgerMovement>(movements: T[]): StatementRow<T>[] {
  let running: Decimal = ZERO;
  return [...movements].sort(compareMovements).map((m) => {
    running = running.plus(signedAmount(m));
    return { ...m, amount: money(m.amount), voided: !!m.voidedAt, balanceAfter: running };
  });
}

/** ¿Se puede registrar este abono? No puede superar el saldo actual. */
export function canAbonar(balance: Decimal, amount: Decimal): boolean {
  return amount.lte(balance);
}

/** ¿Se puede anular este fiado? Solo si el saldo resultante no queda negativo. */
export function canVoidFiado(balance: Decimal, fiadoAmount: Decimal): boolean {
  return balance.minus(fiadoAmount).gte(0);
}

/** Cliente con saldo > 0 (lo que "te deben"). */
export const isDebtor = (balance: Decimal): boolean => balance.gt(0);
