// =====================================================================
// lib/hoy.ts — Cifras de la pantalla "Hoy". SOLO Node.
// "Vendí", "Me entró" y "Fié" son las mismas de Ventas → Resumen (lib/negocio.ts); "Me deben" es la cartera.
// El EMPLOYEE ve solo lo que registró él (D13) y no recibe "Me deben": sin debt.summary.read ni se calcula (P4).
// =====================================================================
import { bogotaDateKey } from "@/lib/dates";
import { portfolioSummary } from "@/lib/fiados";
import { cifrasPorDia, type Cifras, type CifrasDelDia } from "@/lib/negocio";
import { inicioDe, sumarDias } from "@/lib/periodos";
import { can, type Role } from "@/lib/permissions";

export interface ResumenDeHoy extends Cifras {
  /** Solo con debt.summary.read. */
  meDeben?: string;
}

const ventanaHasta = (hoy: string, dias: number) => {
  const desde = sumarDias(hoy, 1 - dias);
  return { desde, hasta: hoy, gte: inicioDe(desde), lt: inicioDe(sumarDias(hoy, 1)) };
};

export async function resumenDeHoy(
  storeId: string,
  quien: { userId: string; role: Role },
  ahora: Date = new Date()
): Promise<ResumenDeHoy> {
  const [[hoy], cartera] = await Promise.all([
    cifrasPorDia(storeId, ventanaHasta(bogotaDateKey(ahora), 1), quien.role === "OWNER" ? undefined : quien.userId),
    can(quien.role, "debt.summary.read") ? portfolioSummary(storeId) : null,
  ]);
  return {
    vendido: hoy.vendido,
    entro: hoy.entro,
    fiado: hoy.fiado,
    ...(cartera ? { meDeben: cartera.totalOwed } : {}),
  };
}

/** Los últimos 7 días de la tienda, para las barras de /hoy. Solo para quien tiene stats.read. */
export function ultimosSieteDias(storeId: string, ahora: Date = new Date()): Promise<CifrasDelDia[]> {
  return cifrasPorDia(storeId, ventanaHasta(bogotaDateKey(ahora), 7));
}
