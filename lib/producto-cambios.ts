// Editar un producto: se envía SOLO lo que cambió. La API entrega montos con decimales ("7000.00") y recibe pesos
// enteros; reenviar un costo con centavos redondeado lo cambiaría sin que nadie lo tocara.
import { money } from "@/lib/money";
import type { ProductUnitName } from "@/lib/validators/product";

export interface Editable {
  name: string;
  salePrice: string;
  unit: ProductUnitName;
  iconKey: string | null;
  unitCost?: string | null;
}

export interface Formulario {
  nombre: string;
  /** Solo dígitos. */
  precio: string;
  unidad: ProductUnitName;
  dibujo: string | null;
  /** Solo dígitos; "" = sin costo. */
  costo: string;
}

const pesos = (v: string | null | undefined) => (v ? money(v).toFixed(0) : "");

export const formularioDe = (p: Editable): Formulario => ({
  nombre: p.name,
  precio: pesos(p.salePrice),
  unidad: p.unit,
  dibujo: p.iconKey,
  costo: pesos(p.unitCost),
});

export function cambiosDe(p: Editable, f: Formulario): Record<string, string | null> {
  const antes = formularioDe(p);
  return {
    ...(f.nombre.trim() !== antes.nombre ? { name: f.nombre } : {}),
    ...(f.precio !== antes.precio ? { salePrice: f.precio } : {}),
    ...(f.unidad !== antes.unidad ? { unit: f.unidad } : {}),
    ...(f.dibujo !== antes.dibujo ? { iconKey: f.dibujo } : {}),
    ...(f.costo !== antes.costo ? { unitCost: f.costo || null } : {}),
  };
}
