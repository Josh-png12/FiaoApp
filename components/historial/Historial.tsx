"use client";

// La lista se pide al abrir (y al cambiar el filtro): una venta recién anotada aparece enseguida, también al volver atrás.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiSend, goToLogin } from "@/lib/api-client";
import { ESPERA_MS } from "@/lib/envio";
import {
  MEDIOS,
  PERIODOS,
  diaDe,
  horaDe,
  mediosDe,
  resumenDe,
  rutaVentas,
  type FiltroMedio,
  type Periodo,
} from "@/lib/historial";
import { diaLargo } from "@/lib/frase";
import { formatCOP } from "@/lib/money";
import type { SaleSummaryDTO } from "@/lib/ventas";
import CargarVenta from "./CargarVenta";
import { Etiqueta } from "./Medios";

type Pagina = { sales: SaleSummaryDTO[]; nextCursor: string | null };

const chip = (activo: boolean) =>
  `min-h-12 cursor-pointer rounded-[4px] border-2 border-texto px-3 ${activo ? "bg-texto text-white" : "bg-white text-texto"}`;

interface Props {
  periodoInicial: Periodo;
  medioInicial: FiltroMedio;
  /** Un solo día (se llega desde las barras del Resumen). */
  diaInicial?: string | null;
  puedeAnular: boolean;
  /** Las pestañas Resumen / Historial del dueño. */
  pestanas?: React.ReactNode;
}

export default function Historial({ periodoInicial, medioInicial, diaInicial = null, puedeAnular, pestanas }: Props) {
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [dia, setDia] = useState(diaInicial);
  const [medio, setMedio] = useState(medioInicial);
  const [ventas, setVentas] = useState<SaleSummaryDTO[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [cargandoMas, setCargandoMas] = useState(false);
  const [elegida, setElegida] = useState<string | null>(null);
  const turno = useRef(0); // una respuesta vieja no pisa a la del filtro nuevo

  const pedir = useCallback(
    async (despuesDe: string | null) => {
      const mio = despuesDe ? turno.current : ++turno.current;
      setError("");
      if (despuesDe) setCargandoMas(true);
      else setVentas(null);
      const r = await apiSend<Pagina>(rutaVentas(periodo, medio, despuesDe, new Date(), dia), "GET", undefined, ESPERA_MS);
      if (mio !== turno.current) return;
      setCargandoMas(false);
      if (!r.ok) {
        if (r.sessionEnded) return goToLogin();
        return setError(r.message);
      }
      setVentas((antes) => (despuesDe ? [...(antes ?? []), ...r.data.sales] : r.data.sales));
      setCursor(r.data.nextCursor);
    },
    [periodo, medio, dia]
  );

  useEffect(() => {
    setElegida(null);
    void pedir(null);
  }, [pedir]);

  // El filtro queda en la dirección para volver a él desde el detalle.
  useEffect(() => {
    const q = new URLSearchParams({ ver: "historial", ...(dia ? { dia } : periodo !== "hoy" ? { p: periodo } : {}), ...(medio ? { medio } : {}) });
    window.history.replaceState(null, "", `/ventas?${q}`);
  }, [periodo, medio, dia]);

  /** En pantalla ancha el detalle se abre al lado; en el celular, en su propia página. */
  const abrir = (e: React.MouseEvent, id: string) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || !window.matchMedia("(min-width: 768px)").matches) return;
    e.preventDefault();
    setElegida(id);
  };

  const vacio = dia ? "Ese día no anotaste ventas" : PERIODOS.find((p) => p.id === periodo)!.vacio;

  return (
    <main className="px-4 pt-5 pb-4 font-tienda text-lg font-bold text-texto [word-spacing:.12em]">
      <h1 className="mb-3 font-letrero text-4xl font-normal">Ventas</h1>
      {pestanas}
      <div role="group" aria-label="Cuándo" className="grid grid-cols-4 gap-2">
        {PERIODOS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={!dia && periodo === p.id}
            onClick={() => {
              setDia(null);
              setPeriodo(p.id);
            }}
            className={`${chip(!dia && periodo === p.id)} px-1`}
          >
            {p.nombre}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Cómo pagaron" className="mt-2 flex flex-wrap gap-2">
        {MEDIOS.map((m) => (
          <button key={m.id} type="button" aria-pressed={medio === m.id} onClick={() => setMedio(m.id)} className={`${chip(medio === m.id)} flex-1 text-base`}>
            {m.nombre}
          </button>
        ))}
      </div>

      {dia && <h2 className="mt-4 font-letrero text-2xl font-normal first-letter:uppercase">Ventas del {diaLargo(dia)}</h2>}

      <div className="mt-4 md:grid md:grid-cols-2 md:items-start md:gap-6">
        <div>
          {error && (
            <div role="alert" className="py-6 text-center">
              <p className="mb-1 text-xl">No pudimos cargar tus ventas</p>
              <p className="mb-3 text-base">{error}</p>
              <button type="button" onClick={() => pedir(ventas ? cursor : null)} className={chip(false)}>
                Reintentar
              </button>
            </div>
          )}
          {!ventas && !error && (
            <div role="status" aria-label="Cargando las ventas">
              {[0, 1, 2].map((n) => (
                <div key={n} className="mb-2 h-20 animate-pulse bg-stone-200" />
              ))}
            </div>
          )}
          {ventas?.length === 0 && !error && (
            <div className="py-8 text-center">
              <p className="mb-4 text-xl">{medio ? "No hay ventas con ese filtro" : vacio}</p>
              <Link href="/ventas/nueva" className="inline-flex min-h-14 items-center border-2 border-texto bg-accion px-8 font-letrero text-2xl font-normal">
                Vender
              </Link>
            </div>
          )}
          {ventas && ventas.length > 0 && (
            <ul>
              {ventas.map((v, n) => {
                const cuando = diaDe(v.at);
                return (
                  <li key={v.id}>
                    {!dia && (n === 0 || diaDe(ventas[n - 1].at) !== cuando) && periodo !== "hoy" && periodo !== "ayer" && (
                      <h2 className="mt-3 font-letrero text-2xl font-normal">{cuando}</h2>
                    )}
                    <Link
                      href={`/ventas/${v.id}`}
                      onClick={(e) => abrir(e, v.id)}
                      aria-current={elegida === v.id ? "true" : undefined}
                      className={`block border-b-2 border-[#9DBDE6] px-1 py-3 ${elegida === v.id ? "bg-[#EAF2FC]" : ""}`}
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span>{horaDe(v.at)}</span>
                        <span className={`font-letrero text-3xl leading-none font-normal ${v.voided ? "line-through decoration-4" : ""}`}>{formatCOP(v.total)}</span>
                      </span>
                      <span className="mt-1 block text-base break-words">{resumenDe(v.itemNames, v.itemCount)}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        {mediosDe(v).map((m) => (
                          <Etiqueta key={m.tipo} medio={m} />
                        ))}
                        {Number(v.credit) > 0 && v.customer && <span className="text-base">· {v.customer.name}</span>}
                        {v.voided && <span className="border-2 border-deuda bg-white px-2 text-sm text-deuda">ANULADA</span>}
                        {v.dateNeedsReview && <span className="border-2 border-texto bg-accion px-2 text-sm">⚠ Fecha por revisar</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {ventas && cursor && !error && (
            <button type="button" onClick={() => pedir(cursor)} disabled={cargandoMas} className={`${chip(false)} mt-4 w-full`}>
              {cargandoMas ? "Cargando..." : "Ver más"}
            </button>
          )}
        </div>
        <aside aria-label="Detalle de la venta" className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] overflow-y-auto border-2 border-texto bg-papel p-4 md:block">
          {elegida ? (
            <CargarVenta
              key={elegida}
              id={elegida}
              puedeAnular={puedeAnular}
              onAnulada={() => setVentas((vs) => vs?.map((v) => (v.id === elegida ? { ...v, voided: true } : v)) ?? null)}
            />
          ) : (
            <p>Toca una venta para ver el detalle.</p>
          )}
        </aside>
      </div>
    </main>
  );
}
