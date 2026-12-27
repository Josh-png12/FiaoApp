// Claves de Product.iconKey (docs/DISENO-VISUAL.md §7). Sirve en servidor y navegador.
// La API solo acepta estas; al DIBUJAR, una clave desconocida sale como empaque según el nombre.
import { FORMAS } from "@/lib/formas";

/** Los que tienen dibujo propio. */
export const DIBUJO_KEYS = ["huevo", "gaseosa", "pan", "arroz", "leche", "paquete", "panela", "cafe", "jabon"] as const;
export type DibujoKey = (typeof DIBUJO_KEYS)[number];

export const ICON_KEYS = [...DIBUJO_KEYS, ...FORMAS] as const;
export type IconKey = (typeof ICON_KEYS)[number];
