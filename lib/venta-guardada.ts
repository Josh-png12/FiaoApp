// =====================================================================
// lib/venta-guardada.ts — La venta a medio hacer, en sessionStorage. PURO (recibe el almacén).
// Una clave por tienda y usuario. Lo que no se entienda se descarta: nunca rompe la pantalla.
// =====================================================================
import { cantidadValida } from "@/lib/cantidad";
import type { Carrito, Precios } from "@/lib/carrito";
import type { CuerpoVenta } from "@/lib/cobro";

const PREFIJO = "fiaoapp:venta:";
export const claveDeVenta = (storeId: string, userId: string) => `${PREFIJO}${storeId}:${userId}`;

export interface VentaGuardada {
  modo: "productos" | "valor";
  carrito: Carrito;
  valor: number;
  /** Solo el dueño: precios cambiados y descuento sobre el total de esta venta. */
  precios?: Precios;
  descuento?: number;
  /** Cobro enviado del que no hay respuesta: solo se puede reintentar tal cual. */
  pendiente: CuerpoVenta | null;
  /** A quién se le estaba fiando en el cobro pendiente (solo para poder decirlo). */
  fiadoA?: string;
}

export const VENTA_VACIA: VentaGuardada = { modo: "productos", carrito: {}, valor: 0, pendiente: null };

export type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const esEntero = (v: unknown, min: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;

/**
 * La venta con otra cuenta. Si cambian las líneas, el descuento se quita (se confirmó contra otro total), y un precio
 * cambiado solo vive mientras su producto siga en la cuenta.
 */
export function conOtraCuenta(v: VentaGuardada, carrito: Carrito): VentaGuardada {
  const igual = JSON.stringify(Object.entries(carrito).sort()) === JSON.stringify(Object.entries(v.carrito).sort());
  if (igual) return v;
  const { precios, descuento: _descuento, ...resto } = v;
  const quedan = Object.entries(precios ?? {}).filter(([id]) => id in carrito);
  return { ...resto, carrito, ...(quedan.length ? { precios: Object.fromEntries(quedan) } : {}) };
}

export function leerVenta(texto: string | null): VentaGuardada {
  try {
    const v = JSON.parse(texto ?? "null");
    if (!v || typeof v !== "object") return VENTA_VACIA;
    const carrito = Object.fromEntries(Object.entries(v.carrito ?? {}).filter(([, n]) => cantidadValida(n))) as Carrito;
    const p = v.pendiente;
    const pendiente = p && typeof p.clientId === "string" && typeof p.amount === "string" && /^[1-9]\d*$/.test(p.amount) ? (p as CuerpoVenta) : null;
    const fiadoA = pendiente && typeof v.fiadoA === "string" ? { fiadoA: v.fiadoA as string } : {};
    const precios = Object.entries(v.precios ?? {}).filter(([id, n]) => id in carrito && esEntero(n, 1));
    return {
      modo: v.modo === "valor" ? "valor" : "productos",
      carrito,
      valor: esEntero(v.valor, 0) ? v.valor : 0,
      pendiente,
      ...fiadoA,
      ...(precios.length ? { precios: Object.fromEntries(precios) as Precios } : {}),
      ...(esEntero(v.descuento, 1) ? { descuento: v.descuento as number } : {}),
    };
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
