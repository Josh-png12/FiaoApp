// =====================================================================
// lib/cantidad.ts — Cantidades de tienda: unidades, libras (500 g) y kilos. PURO. Máximo 3 decimales.
// =====================================================================
import Decimal from "decimal.js";
import { MAX_QUANTITY, type ProductUnitName } from "@/lib/validators/product";

export const GRAMOS_POR: Record<"LIBRA" | "KILO", number> = { LIBRA: 500, KILO: 1000 };
export const ATAJOS_PESO = [0.25, 0.5, 1];
const FRACCIONES: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾" };

export const sePesa = (unit: ProductUnitName): unit is "LIBRA" | "KILO" => unit !== "UNIDAD";
/** "la libra" / "el kilo". */
export const porUnidad = (unit: ProductUnitName): string => (unit === "LIBRA" ? "la libra" : unit === "KILO" ? "el kilo" : "la unidad");
/** El rótulo del precio al crear o editar un producto. */
export const preguntaPrecio = (unit: ProductUnitName): string => `¿A cómo ${porUnidad(unit)}?`;

/** Una cantidad que la venta acepta: mayor que 0, con máximo 3 decimales y dentro del tope. */
export const cantidadValida = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0 && n <= MAX_QUANTITY && new Decimal(n).decimalPlaces() <= 3;

/** "1,5" o "0,5" escrito por el tendero → 1.5. null si no es una cantidad válida. */
export function leerCantidad(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (!/^(\d+(\.\d{0,3})?|\.\d{1,3})$/.test(t)) return null;
  const n = Number(t);
  return cantidadValida(n) ? n : null;
}

/** Los gramos son solo una forma de escribir: 250 g = 0,5 libras = 0,25 kilos. */
export function cantidadDesdeGramos(gramos: number, unit: "LIBRA" | "KILO"): number | null {
  const n = new Decimal(gramos).dividedBy(GRAMOS_POR[unit]).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber();
  return cantidadValida(n) ? n : null;
}

/** El número como se dice en la tienda: ¼, ½, 1½, 2,3. */
export function numeroTienda(n: number): string {
  const entero = Math.floor(n);
  const fraccion = FRACCIONES[String(new Decimal(n).minus(entero).toNumber())];
  if (fraccion) return entero === 0 ? fraccion : `${entero}${fraccion}`;
  return new Decimal(n).toFixed().replace(".", ",");
}

/** "3", "½ libra", "2,3 kilos". */
export function textoCantidadDe(unit: ProductUnitName, n: number): string {
  if (unit === "UNIDAD") return numeroTienda(n);
  const nombre = unit === "LIBRA" ? "libra" : "kilo";
  const cuanto = numeroTienda(n);
  // "½ libra" y "1 libra", pero "0,6 libras" y "1½ libras".
  const singular = n === 1 || (n < 1 && !cuanto.includes(","));
  return `${cuanto} ${singular ? nombre : `${nombre}s`}`;
}
