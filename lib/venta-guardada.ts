// =====================================================================
// lib/venta-guardada.ts — La venta a medio hacer, en sessionStorage. PURO (recibe el almacén).
// Una clave por tienda y usuario. Lo que no se entienda se descarta: nunca rompe la pantalla.
// =====================================================================
import { cantidadValida } from "@/lib/cantidad";
import type { Carrito } from "@/lib/carrito";
import type { CuerpoVenta } from "@/lib/cobro";

const PREFIJO = "fiaoapp:venta:";
export const claveDeVenta = (storeId: string, userId: string) => `${PREFIJO}${storeId}:${userId}`;

export interface VentaGuardada {
  modo: "productos" | "valor";
  carrito: Carrito;
  valor: number;
  /** Cobro enviado del que no hay respuesta: solo se puede reintentar tal cual. */
  pendiente: CuerpoVenta | null;
  /** A quién se le estaba fiando en el cobro pendiente (solo para poder decirlo). */
  fiadoA?: string;
}

export const VENTA_VACIA: VentaGuardada = { modo: "productos", carrito: {}, valor: 0, pendiente: null };

export type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const esEntero = (v: unknown, min: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;

export function leerVenta(texto: string | null): VentaGuardada {
  try {
    const v = JSON.parse(texto ?? "null");
    if (!v || typeof v !== "object") return VENTA_VACIA;
    const carrito = Object.fromEntries(Object.entries(v.carrito ?? {}).filter(([, n]) => cantidadValida(n))) as Carrito;
    const p = v.pendiente;
    const pendiente = p && typeof p.clientId === "string" && typeof p.amount === "string" && /^[1-9]\d*$/.test(p.amount) ? (p as CuerpoVenta) : null;
    const fiadoA = pendiente && typeof v.fiadoA === "string" ? { fiadoA: v.fiadoA as string } : {};
    return { modo: v.modo === "valor" ? "valor" : "productos", carrito, valor: esEntero(v.valor, 0) ? v.valor : 0, pendiente, ...fiadoA };
  } catch {
    return VENTA_VACIA;
  }
}

/**
 * Al salir de la sesión: se borran las ventas a medio hacer de este navegador. Un cobro sin respuesta se conserva
 * (solo lo ve el mismo usuario): si se borrara, al volver a anotarlo podría quedar dos veces.
 */
export function olvidarVentas(almacen: Almacen): void {
  const claves = Array.from({ length: almacen.length }, (_, i) => almacen.key(i)).filter((k): k is string => !!k?.startsWith(PREFIJO));
  for (const k of claves) if (!leerVenta(almacen.getItem(k)).pendiente) almacen.removeItem(k);
}
