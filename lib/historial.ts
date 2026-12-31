// Historial de ventas: lo que se calcula antes de pintar. Sin base de datos: sirve en servidor y navegador.
import { porUnidad, sePesa, textoCantidadDe } from "@/lib/cantidad";
import { nombreCanal } from "@/lib/cobro";
import { bogotaDateKey, formatBogotaShortDate, formatBogotaTime } from "@/lib/dates";
import { formatCOP } from "@/lib/money";
import type { ProductUnitName } from "@/lib/validators/product";

export const PERIODOS = [
  { id: "hoy", nombre: "Hoy", vacio: "Hoy no has anotado ventas" },
  { id: "ayer", nombre: "Ayer", vacio: "Ayer no anotaste ventas" },
  { id: "semana", nombre: "7 días", vacio: "No hay ventas en los últimos 7 días" },
  { id: "todo", nombre: "Todo", vacio: "Todavía no has anotado ventas" },
] as const;
export type Periodo = (typeof PERIODOS)[number]["id"];

export const MEDIOS = [
  { id: "", nombre: "Todo" },
  { id: "efectivo", nombre: "Efectivo" },
  { id: "transferencia", nombre: "Transferencia" },
  { id: "fiado", nombre: "Fiado" },
] as const;
export type FiltroMedio = (typeof MEDIOS)[number]["id"];

export const periodoValido = (v: unknown): Periodo => PERIODOS.find((p) => p.id === v)?.id ?? "hoy";
export const medioValido = (v: unknown): FiltroMedio => MEDIOS.find((m) => m.id === v)?.id ?? "";

/** "YYYY-MM-DD" que exista (llega en la dirección desde las barras del Resumen); si no, nada. */
export function diaValido(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}

const DIA = 24 * 3600_000;
// Bogotá no cambia de hora: restar días de 24 h cae siempre en el día anterior.
const hace = (ahora: Date, dias: number) => bogotaDateKey(new Date(ahora.getTime() - dias * DIA));

/** Fechas (de Bogotá) que pide cada filtro; "todo" no pide ninguna. */
export function rangoDe(periodo: Periodo, ahora = new Date()): { desde?: string; hasta?: string } {
  if (periodo === "todo") return {};
  if (periodo === "ayer") return { desde: hace(ahora, 1), hasta: hace(ahora, 1) };
  return { desde: hace(ahora, periodo === "semana" ? 6 : 0), hasta: hace(ahora, 0) };
}

/** Con `dia` se piden las ventas de ese día y el período no cuenta. */
export function rutaVentas(periodo: Periodo, medio: FiltroMedio, cursor?: string | null, ahora = new Date(), dia?: string | null): string {
  const rango = dia ? { desde: dia, hasta: dia } : rangoDe(periodo, ahora);
  const q = new URLSearchParams({ ...rango, ...(medio ? { medio } : {}), ...(cursor ? { cursor } : {}) });
  return `/api/ventas${q.size ? `?${q}` : ""}`;
}

export interface Medio {
  tipo: "efectivo" | "transferencia" | "fiado";
  palabra: string;
  monto: string;
}

/** Con qué se pagó: cada medio lleva color Y palabra. */
export function mediosDe(v: { cash: string; transfer: string; transferMethod: string | null; credit: string }): Medio[] {
  const medios: Medio[] = [];
  if (Number(v.cash) > 0) medios.push({ tipo: "efectivo", palabra: "Efectivo", monto: v.cash });
  if (Number(v.transfer) > 0) {
    const canal = nombreCanal(v.transferMethod);
    medios.push({ tipo: "transferencia", palabra: canal === "transferencia" ? "Transferencia" : canal, monto: v.transfer });
  }
  if (Number(v.credit) > 0) medios.push({ tipo: "fiado", palabra: "Fiado", monto: v.credit });
  return medios;
}

export function resumenDe(nombres: string[], lineas: number): string {
  if (lineas === 0) return "Por valor";
  const mas = lineas - nombres.length;
  return `${nombres.join(", ")}${mas > 0 ? ` y ${mas} más` : ""}`;
}

export function diaDe(iso: string, ahora = new Date()): string {
  const fecha = new Date(iso);
  const clave = bogotaDateKey(fecha);
  if (clave === hace(ahora, 0)) return "Hoy";
  if (clave === hace(ahora, 1)) return "Ayer";
  return formatBogotaShortDate(fecha);
}

export const horaDe = (iso: string): string => formatBogotaTime(new Date(iso));

/** "hoy 3:45 p. m." / "12 dic, 9:00 a. m." */
export function cuandoFue(iso: string, ahora = new Date()): string {
  const dia = diaDe(iso, ahora);
  return dia === "Hoy" || dia === "Ayer" ? `${dia.toLowerCase()} ${horaDe(iso)}` : `${dia}, ${horaDe(iso)}`;
}

/** "2 × Huevo · $700" / "0,5 lb Queso · $7.000 la libra" (como lo diría el tendero). */
export function lineaDe(i: { name: string; unit: ProductUnitName; quantity: string; unitPrice: string }): string {
  const n = Number(i.quantity);
  const cuanto = sePesa(i.unit) ? `${textoCantidadDe(i.unit, n)} de ${i.name}` : `${n} × ${i.name}`;
  return `${cuanto} a ${formatCOP(i.unitPrice)}${sePesa(i.unit) ? ` ${porUnidad(i.unit)}` : ""}`;
}
