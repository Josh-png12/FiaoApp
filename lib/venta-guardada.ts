// =====================================================================
// lib/venta-guardada.ts — La venta a medio hacer, en sessionStorage. PURO (recibe el almacén).
// Una clave por tienda y usuario. Lo que no se entienda se descarta: nunca rompe la pantalla.
// =====================================================================
import type { Carrito } from "@/lib/carrito";

const PREFIJO = "fiaoapp:venta:";
export const claveDeVenta = (storeId: string, userId: string) => `${PREFIJO}${storeId}:${userId}`;

export interface VentaGuardada {
  modo: "productos" | "valor";
  carrito: Carrito;
  valor: number;
}

export const VENTA_VACIA: VentaGuardada = { modo: "productos", carrito: {}, valor: 0 };

export type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const esEntero = (v: unknown, min: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;

export function leerVenta(texto: string | null): VentaGuardada {
  try {
    const v = JSON.parse(texto ?? "null");
    if (!v || typeof v !== "object") return VENTA_VACIA;
    const carrito = Object.fromEntries(Object.entries(v.carrito ?? {}).filter(([, n]) => esEntero(n, 1))) as Carrito;
    return { modo: v.modo === "valor" ? "valor" : "productos", carrito, valor: esEntero(v.valor, 0) ? v.valor : 0 };
  } catch {
    return VENTA_VACIA;
  }
}

/** Al salir de la sesión: se borran las ventas a medio hacer de este navegador. */
export function olvidarVentas(almacen: Almacen): void {
  const claves = Array.from({ length: almacen.length }, (_, i) => almacen.key(i)).filter((k): k is string => !!k?.startsWith(PREFIJO));
  for (const k of claves) almacen.removeItem(k);
}
