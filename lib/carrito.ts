// =====================================================================
// lib/carrito.ts — Lo que la pantalla de vender calcula. PURO (sin React ni navegador).
// Los subtotales, el total y el redondeo salen de lib/venta-calculo.ts, las mismas cuentas del servidor.
// =====================================================================
import Decimal from "decimal.js";
import { ZERO } from "@/lib/money";
import { plegar } from "@/lib/search";
import { cantidadValida, textoCantidadDe } from "@/lib/cantidad";
import { liquidar, subtotalLinea, sumarSubtotales, type Liquidacion } from "@/lib/venta-calculo";
import { MAX_QUANTITY, type ProductUnitName } from "@/lib/validators/product";
import { MAX_SALE_LINES } from "@/lib/validators/venta";

export interface ProductoVenta {
  id: string;
  name: string;
  salePrice: string;
  unit: ProductUnitName;
  iconKey: string | null;
  /** null = no lleva inventario. */
  stock: string | null;
}

/** productId → cantidad: unidades enteras, o libras o kilos con máximo 3 decimales. Siempre mayor que 0. */
export type Carrito = Record<string, number>;

export function fijar(carrito: Carrito, id: string, cantidad: number): Carrito {
  const siguiente = { ...carrito };
  if (cantidad <= 0) delete siguiente[id];
  else if (id in siguiente || Object.keys(siguiente).length < MAX_SALE_LINES) siguiente[id] = Math.min(cantidad, MAX_QUANTITY);
  return siguiente;
}

export const agregar = (carrito: Carrito, id: string) => fijar(carrito, id, (carrito[id] ?? 0) + 1);
export const quitar = (carrito: Carrito, id: string) => fijar(carrito, id, (carrito[id] ?? 0) - 1);

/** Saca lo que ya no está en el estante (archivado desde otro celular). */
export function reconciliar(carrito: Carrito, productos: ProductoVenta[]): { carrito: Carrito; quitados: number } {
  const hay = new Map(productos.map((p) => [p.id, p.unit]));
  // Lo que se cuenta por unidades no admite fracciones (la unidad pudo cambiar desde otro celular).
  const entradas = Object.entries(carrito).filter(([id, n]) => hay.has(id) && cantidadValida(n) && (hay.get(id) !== "UNIDAD" || Number.isInteger(n)));
  return { carrito: Object.fromEntries(entradas), quitados: Object.keys(carrito).length - entradas.length };
}

export interface Linea {
  producto: ProductoVenta;
  cantidad: number;
  subtotal: Decimal;
}

export function lineas(productos: ProductoVenta[], carrito: Carrito): Linea[] {
  return productos
    .filter((p) => carrito[p.id])
    .map((p) => ({ producto: p, cantidad: carrito[p.id], subtotal: subtotalLinea(new Decimal(carrito[p.id]), new Decimal(p.salePrice)) }));
}

export const valorDeLineas = (ls: Linea[]): Decimal => sumarSubtotales(ls.map((l) => l.subtotal));

/** Lo que de verdad se cobra en efectivo (con el redondeo a $50 hacia abajo). */
export function cobroEnEfectivo(valor: Decimal): Liquidacion {
  return liquidar(valor, { cash: valor, transfer: ZERO, credit: ZERO })!;
}

/** Avisos de inventario en lenguaje de tendero. Nunca bloquean. */
export function avisosDeStock(ls: Linea[]): string[] {
  return ls.flatMap((l) => {
    if (l.producto.stock === null) return [];
    const quedan = new Decimal(l.producto.stock);
    if (quedan.gte(l.cantidad)) return [];
    const { name, unit } = l.producto;
    return [`${name}: ${quedan.gt(0) ? `quedan ${textoCantidadDe(unit, quedan.toNumber())}` : "no queda ninguno"}, vas a vender ${textoCantidadDe(unit, l.cantidad)}`];
  });
}

export function filtrar(productos: ProductoVenta[], busqueda: string): ProductoVenta[] {
  const q = plegar(busqueda.trim());
  return q ? productos.filter((p) => plegar(p.name).includes(q)) : productos;
}

/** Cómo se lee una cantidad en la cuenta. */
export const textoCantidad = (producto: ProductoVenta, cantidad: number): string => textoCantidadDe(producto.unit, cantidad);

/** Cuántos puestos caben en una repisa: mínimo 3, unos 128 px cada uno. */
export const puestosPorRepisa = (ancho: number): number => Math.max(3, Math.floor(ancho / 128));

/** Reparte en repisas de n puestos. */
export function repisas<T>(cosas: T[], n = 3): T[][] {
  return Array.from({ length: Math.ceil(cosas.length / n) }, (_, i) => cosas.slice(i * n, i * n + n));
}
