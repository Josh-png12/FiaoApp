// Lo que se le dice al dueño ANTES de anular una venta. Solo texto: las cuentas las hace el servidor.
import { sePesa, textoCantidadDe } from "@/lib/cantidad";
import { nombreCanal } from "@/lib/cobro";
import { formatCOP, money } from "@/lib/money";
import type { ProductUnitName } from "@/lib/validators/product";

/** Un producto de la venta que SÍ lleva inventario. */
export interface VuelveAlEstante {
  name: string;
  unit: ProductUnitName;
  quantity: string;
}

export interface VentaPorAnular {
  cash: string;
  transfer: string;
  transferMethod: string | null;
  credit: string;
  customer: { name: string } | null;
}

export function queVaAPasar(v: VentaPorAnular, vuelven: VuelveAlEstante[]): string[] {
  const pasos: string[] = [];
  if (money(v.cash).gt(0)) pasos.push(`Devuelve ${formatCOP(v.cash)} en efectivo`);
  if (money(v.transfer).gt(0)) {
    const canal = nombreCanal(v.transferMethod);
    pasos.push(`Devuelve ${formatCOP(v.transfer)} por ${canal}`);
  }
  if (money(v.credit).gt(0)) pasos.push(`${v.customer?.name ?? "El cliente"} deja de deber ${formatCOP(v.credit)}`);
  if (vuelven.length > 0) {
    // Los nombres los escribe el tendero: no se intenta ponerlos en plural.
    const cosas = vuelven.map((i) =>
      sePesa(i.unit) ? `${textoCantidadDe(i.unit, Number(i.quantity))} de ${i.name}` : `${Number(i.quantity)} × ${i.name}`
    );
    pasos.push(`Vuelven al estante: ${cosas.join(", ")}`);
  }
  return pasos;
}
