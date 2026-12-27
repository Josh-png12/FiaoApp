// =====================================================================
// lib/cobro.ts — Cobrar en efectivo: qué se envía, qué significa la respuesta y cuánto se devuelve. PURO.
// =====================================================================
import Decimal from "decimal.js";
import type { ApiResult } from "@/lib/api-client";
import type { Linea, ProductoVenta } from "@/lib/carrito";
import { BILLETES, MONEDAS } from "@/lib/billetes";
import { CASH_STEP, ZERO, formatCOP } from "@/lib/money";

/** Cuerpo de POST /api/ventas para una venta en efectivo (§2l). `amount` va antes del redondeo: lo aplica el servidor. */
export interface CuerpoVenta {
  clientId: string;
  items?: { productId: string; quantity: string; listPrice: string; unitPrice: string }[];
  amount: string;
  cash: string;
}

export function cuerpoEfectivo(clientId: string, valor: Decimal, lineas?: Linea[]): CuerpoVenta {
  const amount = valor.toFixed(0);
  return {
    clientId,
    ...(lineas
      ? {
          items: lineas.map((l) => {
            const precio = new Decimal(l.producto.salePrice).toFixed(0);
            return { productId: l.producto.id, quantity: String(l.cantidad), listPrice: precio, unitPrice: precio };
          }),
        }
      : {}),
    amount,
    cash: amount,
  };
}

/**
 * - guardada: el servidor la tiene.
 * - rechazada: no quedó; se puede corregir y el siguiente intento es otro (otro clientId).
 * - desconocida: no se sabe; SOLO se puede reintentar lo mismo.
 * - sesion: hay que volver a entrar (en un reintento sigue sin saberse).
 */
export type Desenlace = "guardada" | "rechazada" | "desconocida" | "sesion";

export function desenlace(r: ApiResult<{ sale?: unknown } | null>, esReintento: boolean): Desenlace {
  if (r.ok) return r.data?.sale ? "guardada" : "desconocida";
  if (r.status === 401) return "sesion";
  if (r.status === 0 || r.status === 408 || r.status >= 500) return "desconocida";
  // En un reintento solo valen los rechazos que da la venta misma, que antes miró si el clientId ya existía.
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
