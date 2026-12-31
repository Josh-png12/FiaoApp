"use client";

// Barras de la tienda (sin librería). Tocar una muestra lo que se vendió y lleva a las ventas de ese día. La tabla de
// abajo dice lo mismo a quien no puede ver las barras.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { altoBarra, barrasVisibles, nombrePunto, rotuloBarra } from "@/lib/frase";
import { formatCOP } from "@/lib/money";
import type { Punto } from "@/lib/negocio";
import type { PeriodoNegocio } from "@/lib/periodos";

/** A las ventas de ese día (el de la barra o, por horas, el que se está viendo). */
export const rutaDelDia = (dia: string) => `/ventas?ver=historial&dia=${dia}`;

interface Props {
  periodo: PeriodoNegocio;
  /** El primer día del período: en la vista por horas, el día que se ve. */
  desde: string;
  serie: Punto[];
  /** La barra que se marca como "ahora" (hoy, o la hora actual). */
  ahora?: string;
}

export default function Barras({ periodo, desde, serie, ahora }: Props) {
  const [elegida, setElegida] = useState<string | null>(null);
  const tira = useRef<HTMLDivElement>(null);
  const barras = barrasVisibles(periodo, serie);
  const maximo = Math.max(...barras.map((p) => Number(p.vendido)), 1);
  const punto = barras.find((p) => p.clave === elegida);

  // Si no caben todas, se empieza mostrando la de ahora.
  useEffect(() => {
    setElegida(null);
    const caja = tira.current;
    const marcada = caja?.querySelector<HTMLElement>("[data-ahora]");
    if (caja) caja.scrollLeft = marcada ? marcada.offsetLeft - caja.clientWidth / 2 : 0;
  }, [periodo, desde]);

  return (
    <figure className="m-0">
      <div ref={tira} className="relative flex items-end gap-1 overflow-x-auto pb-1">
        {barras.map((p) => {
          const marcada = p.clave === elegida;
          return (
            <button
              key={p.clave}
              type="button"
              disabled={p.futuro}
              aria-pressed={marcada}
              aria-label={`${nombrePunto(periodo, p.clave)}: ${p.futuro ? "todavía no llega" : `vendiste ${formatCOP(p.vendido)}`}`}
              onClick={() => setElegida(marcada ? null : p.clave)}
              data-ahora={p.clave === ahora ? "" : undefined}
              // Las 7 de la semana caben siempre; con más (horas o días del mes) se corre hacia los lados.
              className={`flex flex-1 cursor-pointer flex-col items-center gap-1 px-px disabled:cursor-default ${barras.length > 7 ? "min-w-10" : "min-w-0"}`}
            >
              <span className="flex h-36 w-full items-end border-b-4 border-repisa-borde bajo:h-24">
                <span
                  className={`block w-full rounded-t-[3px] ${marcada ? "bg-zocalo" : "bg-repisa"}`}
                  style={{ height: `${altoBarra(p.vendido, maximo)}%` }}
                />
              </span>
              <span className={`text-sm leading-none ${p.clave === ahora ? "border-b-[3px] border-zocalo font-extrabold" : ""} ${p.futuro ? "text-stone-500" : ""}`}>
                {rotuloBarra(periodo, p.clave)}
              </span>
            </button>
          );
        })}
      </div>

      <div role="status" className="mt-2 min-h-12">
        {punto ? (
          <>
            <p>
              {nombrePunto(periodo, punto.clave)}: <span className="whitespace-nowrap">{formatCOP(punto.vendido)}</span> en{" "}
              {punto.ventas === 1 ? "1 venta" : `${punto.ventas} ventas`}
            </p>
            <Link href={rutaDelDia(periodo === "dia" ? desde : punto.clave)} className="inline-flex min-h-12 items-center underline underline-offset-4">
              Ver las ventas de ese día ›
            </Link>
          </>
        ) : (
          <p className="text-base">Toca una barra para ver cuánto fue.</p>
        )}
      </div>

      {/* El sr-only va en un div: una <table> no se deja achicar y ensancha la página en el celular. */}
      <div className="sr-only">
        <table>
          <caption>{periodo === "dia" ? "Lo vendido por hora" : "Lo vendido por día"}</caption>
          <thead>
            <tr>
              <th scope="col">{periodo === "dia" ? "Hora" : "Día"}</th>
              <th scope="col">Vendí</th>
              <th scope="col">Me entró</th>
              <th scope="col">Fié</th>
              <th scope="col">Ventas</th>
            </tr>
          </thead>
          <tbody>
            {barras
              .filter((p) => !p.futuro)
              .map((p) => (
                <tr key={p.clave}>
                  <th scope="row">{nombrePunto(periodo, p.clave)}</th>
                  <td>{formatCOP(p.vendido)}</td>
                  <td>{formatCOP(p.entro)}</td>
                  <td>{formatCOP(p.fiado)}</td>
                  <td>{p.ventas}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
