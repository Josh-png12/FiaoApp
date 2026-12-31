// =====================================================================
// lib/frase.ts — Cómo se dice en la tienda lo que muestra el Resumen. PURO (sirve en el navegador).
// La frase de arriba solo afirma lo que los datos muestran: con pocos datos dice menos y nunca inventa.
// Los nombres de días y meses van escritos aquí para que digan lo mismo en cualquier equipo.
// =====================================================================
import { formatCOP, money } from "@/lib/money";
import type { Punto, ResumenNegocio } from "@/lib/negocio";
import { diaDeLaSemana, type PeriodoNegocio } from "@/lib/periodos";

export const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;
export const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
] as const;

export const nombreDia = (key: string): string => DIAS[diaDeLaSemana(key)];
const numero = (key: string) => Number(key.slice(8, 10));
const mes = (key: string) => MESES[Number(key.slice(5, 7)) - 1];
const corto = (key: string) => mes(key).slice(0, 3);
const anio = (key: string) => key.slice(0, 4);
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "jueves 31 de diciembre". */
export const diaLargo = (key: string): string => `${nombreDia(key)} ${numero(key)} de ${mes(key)}`;

/** "6 a. m." */
export const horaCorta = (h: number): string => `${h % 12 || 12} ${h < 12 ? "a. m." : "p. m."}`;
const aLaHora = (h: number) => `${h % 12 === 1 ? "a la" : "a las"} ${horaCorta(h)}`;

type Cuando = Pick<ResumenNegocio, "periodo" | "atras" | "desde" | "hasta">;

/** El rótulo entre las flechas. */
export function tituloPeriodo({ periodo, atras, desde, hasta }: Cuando): string {
  if (periodo === "mes") return `${mayuscula(mes(desde))} ${anio(desde)}`;
  if (periodo === "dia") {
    const fecha = `${numero(desde)} ${corto(desde)}`;
    if (atras === 0) return `Hoy, ${fecha}`;
    if (atras === 1) return `Ayer, ${fecha}`;
    return mayuscula(`${nombreDia(desde)} ${fecha}`);
  }
  return `${numero(desde)} ${corto(desde)} – ${numero(hasta)} ${corto(hasta)}`;
}

function sujeto({ periodo, atras, desde, hasta }: Cuando, hoy: string): string {
  const deAnio = anio(desde) === anio(hoy) ? "" : ` de ${anio(desde)}`;
  if (periodo === "dia") {
    if (atras === 0) return "Hoy";
    if (atras === 1) return "Ayer";
    return `El ${diaLargo(desde)}${deAnio}`;
  }
  if (periodo === "semana") {
    if (atras === 0) return "Esta semana";
    if (atras === 1) return "La semana pasada";
    const primero = mes(desde) === mes(hasta) ? `${numero(desde)}` : `${numero(desde)} de ${mes(desde)}`;
    return `Del ${primero} al ${numero(hasta)} de ${mes(hasta)}${deAnio}`;
  }
  if (atras === 0) return "Este mes";
  if (atras === 1) return "El mes pasado";
  return `En ${mes(desde)}${deAnio}`;
}

function conQue({ periodo, atras, desde }: Cuando): string {
  const enCurso = atras === 0;
  if (periodo === "dia") return enCurso ? `que el ${nombreDia(desde)} pasado a esta hora` : `que el ${nombreDia(desde)} anterior`;
  if (periodo === "semana") return enCurso ? "que la pasada a esta misma hora" : "que la semana anterior";
  return enCurso ? "que el mes pasado a estas alturas" : "que el mes anterior";
}

export type DatosDeFrase = Cuando & Pick<ResumenNegocio, "vendido" | "ventas" | "anterior" | "mejorDia" | "mejorHora" | "serie">;

function loMejor(r: DatosDeFrase, hoy: string): string {
  // Con un solo día (o una sola hora) con ventas, "el mejor" no dice nada.
  if (r.serie.filter((p) => p.ventas > 0).length < 2) return "";
  // La hora termina en "m.": no lleva otro punto.
  if (r.periodo === "dia") return r.mejorHora ? ` Tu mejor hora fue ${aLaHora(r.mejorHora.hora)}` : "";
  if (!r.mejorDia) return "";
  const d = r.mejorDia.clave;
  if (d === hoy) return " Tu mejor día va siendo hoy.";
  return ` Tu mejor día fue el ${nombreDia(d)}${r.periodo === "mes" ? ` ${numero(d)}` : ""}.`;
}

/** "Esta semana vendiste $840.000, $60.000 más que la pasada a esta misma hora. Tu mejor día fue el sábado." */
export function fraseDelPeriodo(r: DatosDeFrase, hoy: string): string {
  const quien = sujeto(r, hoy);
  if (r.ventas === 0) return `${quien} ${r.atras === 0 ? "todavía no has anotado ventas" : "no anotaste ventas"}.`;
  let comparacion = "";
  if (r.anterior) {
    const diferencia = money(r.vendido).minus(r.anterior.vendido);
    comparacion = diferencia.isZero()
      ? `, lo mismo ${conQue(r)}`
      : `, ${formatCOP(diferencia.abs())} ${diferencia.gt(0) ? "más" : "menos"} ${conQue(r)}`;
  }
  return `${quien} vendiste ${formatCOP(r.vendido)}${comparacion}.${loMejor(r, hoy)}`;
}

/** Rótulo corto bajo cada barra: "Lu", "14", "6a". */
export function rotuloBarra(periodo: PeriodoNegocio, clave: string): string {
  if (periodo === "dia") {
    const h = Number(clave);
    return `${h % 12 || 12}${h < 12 ? "a" : "p"}`;
  }
  return periodo === "semana" ? mayuscula(nombreDia(clave).slice(0, 2)) : String(numero(clave));
}

/** Nombre completo del día o la hora de una barra. */
export const nombrePunto = (periodo: PeriodoNegocio, clave: string): string =>
  periodo === "dia" ? `A las ${horaCorta(Number(clave))}`.replace(/^A las 1 /, "A la 1 ") : mayuscula(diaLargo(clave));

/** Las barras que vale la pena dibujar: en un día, desde que abre (6 a. m. o antes si vendió) hasta que cierra. */
export function barrasVisibles(periodo: PeriodoNegocio, serie: Punto[]): Punto[] {
  if (periodo !== "dia") return serie;
  const con = serie.flatMap((p, h) => (p.ventas > 0 ? [h] : []));
  const desde = Math.min(6, ...con);
  const hasta = Math.max(20, ...con);
  return serie.slice(desde, hasta + 1);
}

/** Alto de una barra en porcentaje; lo que vendió algo se ve, por poco que sea. */
export const altoBarra = (valor: string, maximo: number): number =>
  Number(valor) <= 0 ? 0 : Math.max(4, Math.round((Number(valor) / maximo) * 100));

/** Qué parte del total es, en enteros (para "¿Cómo te pagan?"). */
export const porcentaje = (parte: string, total: string): number =>
  Number(total) > 0 ? Math.round((Number(parte) / Number(total)) * 100) : 0;
