// =====================================================================
// lib/cobro.ts — Cobrar (efectivo, transferencia o fiado): qué se envía, qué significa la respuesta y cuánto se devuelve. PURO.
// =====================================================================
import Decimal from "decimal.js";
import type { ApiResult } from "@/lib/api-client";
import type { Linea, ProductoVenta } from "@/lib/carrito";
import { BILLETES, MONEDAS } from "@/lib/billetes";
import { CASH_STEP, ZERO, formatCOP } from "@/lib/money";

import type { TransferMethod } from "@/lib/venta-calculo";

/** Cuerpo de POST /api/ventas (§2l). `amount` va antes del redondeo: el servidor lo aplica si todo es efectivo. */
export interface CuerpoVenta {
  clientId: string;
  items?: { productId: string; quantity: string; listPrice: string; unitPrice: string }[];
  amount: string;
  discount?: string;
  cash?: string;
  transfer?: string;
  transferMethod?: TransferMethod;
  credit?: string;
  customerId?: string;
}

export const CANALES: { id: TransferMethod; nombre: string }[] = [
  { id: "NEQUI", nombre: "Nequi" },
  { id: "DAVIPLATA", nombre: "Daviplata" },
  { id: "TRANSFER", nombre: "Banco" },
];
export const nombreCanal = (id: string | null | undefined): string => CANALES.find((c) => c.id === id)?.nombre ?? "transferencia";

/** "efectivo", un canal, o null = eligió transferencia y falta decir por dónde. */
export type Medio = "efectivo" | TransferMethod | null;
/** El `method` que entiende la API de abonos; null = todavía no se puede guardar. */
export const metodoAbono = (medio: Medio): "CASH" | TransferMethod | null => (medio === "efectivo" ? "CASH" : medio);

export type Pago =
  | { tipo: "efectivo" }
  | { tipo: "transferencia"; canal: TransferMethod }
  /** `pagaAhora` es menor que la venta; `canal` null = en efectivo. */
  | { tipo: "fiado"; customerId: string; pagaAhora: number; canal: TransferMethod | null };

/** `valor` es lo que vale la venta YA con el descuento; `descuento` solo viaja en ventas con líneas. */
export function cuerpoVenta(clientId: string, valor: Decimal, pago: Pago, lineas?: Linea[], descuento = 0): CuerpoVenta {
  const amount = valor.toFixed(0);
  const base = {
    clientId,
    ...(lineas
      ? {
          items: lineas.map((l) => ({
            productId: l.producto.id,
            quantity: String(l.cantidad),
            listPrice: new Decimal(l.producto.salePrice).toFixed(0),
            unitPrice: l.precio.toFixed(0),
          })),
          ...(descuento > 0 ? { discount: String(descuento) } : {}),
        }
      : {}),
    amount,
  };
  if (pago.tipo === "efectivo") return { ...base, cash: amount };
  if (pago.tipo === "transferencia") return { ...base, transfer: amount, transferMethod: pago.canal };
  const { customerId, pagaAhora, canal } = pago;
  if (!Number.isInteger(pagaAhora) || pagaAhora < 0 || !valor.gt(pagaAhora)) throw new Error("El pago inicial no es válido");
  return {
    ...base,
    customerId,
    credit: valor.minus(pagaAhora).toFixed(0),
    ...(pagaAhora === 0 ? {} : canal ? { transfer: String(pagaAhora), transferMethod: canal } : { cash: String(pagaAhora) }),
  };
}

/** Cuánto es lo que está en el aire: solo una venta 100 % en efectivo se redondea. */
export function totalDelCuerpo(c: CuerpoVenta): Decimal {
  const amount = new Decimal(c.amount);
  return c.cash === c.amount ? amount.minus(amount.gte(CASH_STEP) ? amount.mod(CASH_STEP) : 0) : amount;
}

/** "en efectivo", "por Nequi" o "fiada a Marta". */
export function comoSePaga(c: CuerpoVenta, fiadoA?: string | null): string {
  if (c.credit) return fiadoA ? `fiada a ${fiadoA}` : "fiada";
  if (c.transfer) return `por ${nombreCanal(c.transferMethod)}`;
  return "en efectivo";
}

const ABONOS_SUGERIDOS = [1000, 2000, 5000, 10000, 20000, 50000, 100000];
/** Lo que podría pagar ahora de lo fiado: valores menores que la venta, los 4 más altos. */
export const sugerenciasAbono = (total: Decimal): number[] => ABONOS_SUGERIDOS.filter((v) => total.gt(v)).slice(-4);

/**
 * - guardada: el servidor la tiene.
 * - rechazada: no quedó; se puede corregir y el siguiente intento es otro (otro clientId).
 * - desconocida: no se sabe; SOLO se puede reintentar lo mismo.
 * - sesion: hay que volver a entrar (en un reintento sigue sin saberse).
 */
export type Desenlace = "guardada" | "rechazada" | "desconocida" | "sesion";

export function desenlace<T>(
  r: ApiResult<T>,
  esReintento: boolean,
  /** ¿La respuesta trae lo que se guardó? Por defecto, una venta. */
  guardada: (data: T) => boolean = (data) => !!(data as { sale?: unknown } | null)?.sale
): Desenlace {
  if (r.ok) return guardada(r.data) ? "guardada" : "desconocida";
  if (r.status === 401) return "sesion";
  if (r.status === 0 || r.status === 408 || r.status >= 500) return "desconocida";
  // En un reintento solo valen los rechazos propios de la operación, que antes miró si el clientId ya existía.
  if (esReintento && ![400, 409, 422].includes(r.status)) return "desconocida";
  return "rechazada";
}

/** Aplica los precios nuevos de un PRICE_CHANGED y dice cuáles cambiaron. */
export function aplicarPrecios(productos: ProductoVenta[], detalles: unknown): { productos: ProductoVenta[]; mensaje: string } {
  const lista = (detalles as { products?: { id: string; name: string; salePrice: string }[] } | undefined)?.products ?? [];
  const nuevos = new Map(lista.map((p) => [p.id, p.salePrice]));
  const cuales = lista.map((p) => `${p.name} ahora vale ${formatCOP(p.salePrice)}`).join(", ");
  return {
    productos: productos.map((p) => (nuevos.has(p.id) ? { ...p, salePrice: nuevos.get(p.id)! } : p)),
    mensaje: `Cambió el precio${cuales ? `: ${cuales}` : ""}. Revisa y vuelve a cobrar.`,
  };
}

// ---------- Con qué pagó ----------
const PAGOS_FIJOS = [1000, 2000, 5000, 10000, 20000, 50000, 100000];
const MULTIPLOS = [5000, 10000, 50000, 100000];
export const MAX_SUGERENCIAS = 5;

/**
 * Con cuánto pudo pagar: los billetes (y la moneda de $1.000) y el total subido al SIGUIENTE múltiplo de 5, 10, 50 y
 * 100 mil. Solo mayores que el total, sin repetir, de menor a mayor, máximo 5.
 */
export function sugerenciasPago(total: Decimal): number[] {
  const t = total.toNumber(); // pesos enteros
  const candidatos = [...PAGOS_FIJOS, ...MULTIPLOS.map((m) => (Math.floor(t / m) + 1) * m)];
  return [...new Set(candidatos)]
    .filter((v) => v > t)
    .sort((a, b) => a - b)
    .slice(0, MAX_SUGERENCIAS);
}

// ---------- Cambio ----------
export interface Cambio {
  estado: "falta" | "completo" | "devolver";
  monto: Decimal;
  /** Billetes y monedas a entregar, el mayor primero. */
  piezas: number[];
}

const VALORES = [...BILLETES, ...MONEDAS].map((d) => d.valor).sort((a, b) => b - a);

/** Lo que no es múltiplo de $50 se devuelve HACIA ARRIBA, a favor del cliente. No se guarda. */
export function cambio(total: Decimal, recibido: Decimal): Cambio {
  const diferencia = recibido.minus(total);
  if (diferencia.isZero()) return { estado: "completo", monto: ZERO, piezas: [] };
  if (diferencia.isNegative()) return { estado: "falta", monto: diferencia.negated(), piezas: [] };
  const monto = diferencia.dividedBy(CASH_STEP).ceil().times(CASH_STEP);
  const piezas: number[] = [];
  let resto = monto.toNumber(); // entero y múltiplo de 50
  for (const v of VALORES) {
    for (; resto >= v; resto -= v) piezas.push(v);
  }
  return { estado: "devolver", monto, piezas };
}
