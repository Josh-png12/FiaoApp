// =====================================================================
// lib/periodos.ts — Día, semana (desde el lunes) y mes del tendero, en America/Bogota. PURO.
//
// Un día es una clave "YYYY-MM-DD". La aritmética de claves se hace en UTC (no hay horas de por medio) y solo al
// final se convierte a instantes: 00:00 de Bogotá, que no cambia de hora (UTC-5 todo el año).
//
// "Comparar lo mismo con lo mismo": un período EN CURSO se compara con el anterior hasta el mismo día y hora; uno
// terminado, con el anterior completo. El día se compara con el mismo día de la semana pasada.
// =====================================================================
import { bogotaDateKey } from "@/lib/dates";

export const PERIODOS_NEGOCIO = ["dia", "semana", "mes"] as const;
export type PeriodoNegocio = (typeof PERIODOS_NEGOCIO)[number];

/** Cuánto se puede retroceder con las flechas (en períodos). */
export const MAX_ATRAS = 400;

const DIA_MS = 24 * 3600_000;
const utc = (key: string) => new Date(`${key}T00:00:00Z`);
const clave = (d: Date) => d.toISOString().slice(0, 10);

export const sumarDias = (key: string, n: number): string => clave(new Date(utc(key).getTime() + n * DIA_MS));

/** 0 = lunes … 6 = domingo. */
export const diaDeLaSemana = (key: string): number => (utc(key).getUTCDay() + 6) % 7;

/** El primer día del mes que está `n` meses después (o antes) del de `key`. */
export function primeroDeMes(key: string, n = 0): string {
  const d = utc(key);
  return clave(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
}

/** 00:00 de Bogotá de ese día. */
export const inicioDe = (key: string): Date => new Date(`${key}T00:00:00-05:00`);

export function diasEntre(desde: string, hasta: string): string[] {
  const dias: string[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}

export interface Ventana {
  /** Primer día (incluido). */
  desde: string;
  /** Último día (incluido). */
  hasta: string;
  /** Instantes [gte, lt). */
  gte: Date;
  lt: Date;
}

export interface Rango extends Ventana {
  periodo: PeriodoNegocio;
  /** 0 = el que está en curso. */
  atras: number;
  actual: boolean;
  /** Con qué se compara. */
  anterior: Ventana;
}

const ventana = (desde: string, hasta: string): Ventana => ({ desde, hasta, gte: inicioDe(desde), lt: inicioDe(sumarDias(hasta, 1)) });

export function rangoDePeriodo(periodo: PeriodoNegocio, atras: number, ahora: Date): Rango {
  const hoy = bogotaDateKey(ahora);
  let actual: Ventana;
  let antes: Ventana;
  if (periodo === "dia") {
    const d = sumarDias(hoy, -atras);
    actual = ventana(d, d);
    antes = ventana(sumarDias(d, -7), sumarDias(d, -7));
  } else if (periodo === "semana") {
    const lunes = sumarDias(hoy, -diaDeLaSemana(hoy) - 7 * atras);
    actual = ventana(lunes, sumarDias(lunes, 6));
    antes = ventana(sumarDias(lunes, -7), sumarDias(lunes, -1));
  } else {
    const primero = primeroDeMes(hoy, -atras);
    actual = ventana(primero, sumarDias(primeroDeMes(primero, 1), -1));
    antes = ventana(primeroDeMes(primero, -1), sumarDias(primero, -1));
  }
  if (atras === 0) {
    // Hasta el mismo día y hora. Si el mes pasado es más corto, hasta que se acabe.
    const lt = new Date(Math.min(antes.gte.getTime() + (ahora.getTime() - actual.gte.getTime()), antes.lt.getTime()));
    antes = { ...antes, hasta: bogotaDateKey(new Date(Math.max(lt.getTime() - 1, antes.gte.getTime()))), lt };
  }
  return { ...actual, periodo, atras, actual: atras === 0, anterior: antes };
}
