// Lo que "Mis productos" le dice al dueño. Sin base de datos.
import { numeroTienda, porUnidad, sePesa, textoCantidadDe } from "@/lib/cantidad";
import type { ProductUnitName } from "@/lib/validators/product";

export function cuanto(unit: ProductUnitName, n: number): string {
  return sePesa(unit) ? textoCantidadDe(unit, n) : numeroTienda(n);
}

/** stock null = no lleva inventario. Negativo = se vendió más de lo anotado. */
export function textoExistencias(stock: string | null, unit: ProductUnitName): string {
  if (stock === null) return "Sin inventario";
  const n = Number(stock);
  if (n === 0 && sePesa(unit)) return unit === "LIBRA" ? "Quedan 0 libras" : "Quedan 0 kilos";
  return n < 0 ? `Vendiste ${cuanto(unit, -n)} de más` : `Quedan ${cuanto(unit, n)}`;
}

/** UNIT_LOCKED, dicho con las dos unidades. */
export function mensajeUnidad(actual: ProductUnitName, pedida: ProductUnitName): string {
  const por = (u: ProductUnitName) => (u === "UNIDAD" ? "por unidad" : u === "LIBRA" ? "por libra" : "por kilo");
  return `Este producto ya tiene ventas o entradas ${por(actual)}. Crea uno nuevo para venderlo ${por(pedida)}`;
}

/** La primera entrada cuenta lo que hay; las demás, lo que llegó. */
export const preguntaStock = (stock: string | null): string => (stock === null ? "¿Cuánto tienes ahora?" : "¿Cuánto llegó?");

export const precioConUnidad = (precio: string, unit: ProductUnitName): string => (sePesa(unit) ? `${precio} ${porUnidad(unit)}` : precio);
