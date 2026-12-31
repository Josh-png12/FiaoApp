"use client";

// Ventas → Resumen (solo dueño): cómo va la tienda en un día, una semana o un mes. No muestra ganancia.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiSend, goToLogin } from "@/lib/api-client";
import { bogotaDateKey } from "@/lib/dates";
import { ESPERA_MS } from "@/lib/envio";
import { fraseDelPeriodo, horaCorta, nombreDia, porcentaje, tituloPeriodo } from "@/lib/frase";
import { formatCOP, money } from "@/lib/money";
import type { ResumenNegocio } from "@/lib/negocio";
import { MAX_ATRAS, type PeriodoNegocio } from "@/lib/periodos";
import Barras from "./Barras";
import Cifra from "./Cifra";
import LoQueMasVendes from "./LoQueMasVendes";

const PERIODOS: Array<{ id: PeriodoNegocio; nombre: string; antes: string; despues: string }> = [
  { id: "dia", nombre: "Hoy", antes: "Día anterior", despues: "Día siguiente" },
  { id: "semana", nombre: "Semana", antes: "Semana anterior", despues: "Semana siguiente" },
  { id: "mes", nombre: "Mes", antes: "Mes anterior", despues: "Mes siguiente" },
];

const chip = (activo: boolean) =>
  `min-h-12 cursor-pointer rounded-[4px] border-2 border-texto px-2 ${activo ? "bg-texto text-white" : "bg-white text-texto"}`;
const flecha = "flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border-2 border-texto bg-white font-letrero text-2xl font-normal disabled:cursor-default disabled:opacity-40";

const Titulo = ({ children }: { children: string }) => <h2 className="mt-6 mb-2 font-letrero text-2xl font-normal">{children}</h2>;

export default function Resumen({ periodoInicial, atrasInicial, pestanas }: { periodoInicial: PeriodoNegocio; atrasInicial: number; pestanas: React.ReactNode }) {
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [atras, setAtras] = useState(atrasInicial);
  const [datos, setDatos] = useState<ResumenNegocio | null>(null);
  const [error, setError] = useState("");
  const turno = useRef(0); // una respuesta vieja no pisa a la nueva

  const pedir = useCallback(async () => {
    const mio = ++turno.current;
    setError("");
    setDatos(null);
    const r = await apiSend<ResumenNegocio>(`/api/negocio?periodo=${periodo}&atras=${atras}`, "GET", undefined, ESPERA_MS);
    if (mio !== turno.current) return;
    if (r.ok) setDatos(r.data);
    else if (r.sessionEnded) goToLogin();
    else setError(r.message);
  }, [periodo, atras]);

  useEffect(() => void pedir(), [pedir]);

  // Para volver aquí desde las ventas de un día.
  useEffect(() => {
    window.history.replaceState(null, "", `/ventas?periodo=${periodo}${atras ? `&atras=${atras}` : ""}`);
  }, [periodo, atras]);

  const elegido = PERIODOS.find((p) => p.id === periodo)!;
  const hoy = bogotaDateKey();

  return (
    <main className="px-4 pt-5 pb-4 font-tienda text-lg font-bold text-texto [word-spacing:.12em]">
      <h1 className="mb-3 font-letrero text-4xl font-normal">Ventas</h1>
      {pestanas}

      <div role="group" aria-label="Qué tiempo" className="grid grid-cols-3 gap-2">
        {PERIODOS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={periodo === p.id}
            onClick={() => {
              setPeriodo(p.id);
              setAtras(0);
            }}
            className={chip(periodo === p.id)}
          >
            {p.nombre}
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <button type="button" aria-label={elegido.antes} disabled={atras >= MAX_ATRAS || (datos !== null && !datos.hayAnteriores)} onClick={() => setAtras((a) => a + 1)} className={flecha}>
          ‹
        </button>
        <p aria-live="polite" className="min-w-0 text-center">
          {datos ? tituloPeriodo(datos) : "…"}
        </p>
        <button type="button" aria-label={elegido.despues} disabled={atras === 0} onClick={() => setAtras((a) => Math.max(0, a - 1))} className={flecha}>
          ›
        </button>
      </div>

      {error ? (
        <div role="alert" className="py-8 text-center">
          <p className="mb-1 text-xl">No pudimos cargar cómo va tu tienda</p>
          <p className="mb-3 text-base">{error}</p>
          <button type="button" onClick={pedir} className={chip(false) + " px-6"}>
            Reintentar
          </button>
        </div>
      ) : !datos ? (
        <div role="status" aria-label="Cargando cómo va tu tienda" className="mt-4">
          <div className="mb-3 h-16 animate-pulse bg-stone-200" />
          <div className="mb-3 grid grid-cols-2 gap-2">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="h-24 animate-pulse bg-stone-200" />
            ))}
          </div>
          <div className="h-40 animate-pulse bg-stone-200" />
        </div>
      ) : !datos.tieneDatos ? (
        <div className="py-10 text-center">
          <p className="mb-5 text-xl">Cuando vendas, aquí verás cómo va tu negocio</p>
          <Link href="/ventas/nueva" className="inline-flex min-h-14 items-center border-2 border-texto bg-accion px-8 font-letrero text-2xl font-normal">
            Vender
          </Link>
        </div>
      ) : (
        <Cuerpo datos={datos} hoy={hoy} />
      )}
    </main>
  );
}

function Cuerpo({ datos, hoy }: { datos: ResumenNegocio; hoy: string }) {
  const meDeben = money(datos.meDeben);
  // Bogotá está siempre 5 horas detrás de UTC.
  const marcada = !datos.actual ? undefined : datos.periodo === "dia" ? String((new Date().getUTCHours() + 19) % 24) : hoy;
  const pagos = [
    { nombre: "Efectivo", valor: datos.pagos.efectivo, color: "bg-cobrado" },
    { nombre: "Transferencia", valor: datos.pagos.transferencia, color: "bg-transferencia border-2 border-texto" },
    { nombre: "Fiado", valor: datos.pagos.fiado, color: "bg-deuda" },
  ];

  return (
    <>
      <p className="mt-4 border-l-8 border-accion bg-white p-3 text-xl leading-snug">{fraseDelPeriodo(datos, hoy)}</p>

      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Cifra titulo="Vendí" valor={formatCOP(datos.vendido)}>
          Todo lo que vendiste, con lo fiado
        </Cifra>
        <Cifra titulo="Me entró" valor={formatCOP(datos.entro)} color="text-cobrado">
          Plata que recibiste: ventas y abonos
        </Cifra>
        <Cifra titulo="Fié" valor={formatCOP(datos.fiado)}>
          Lo que te quedaron debiendo
        </Cifra>
        <Cifra titulo="Me deben" valor={formatCOP(meDeben)} color="text-deuda">
          Lo que te deben hoy, en total
        </Cifra>
      </div>
      <p className="mt-2 text-base">Todavía no resta tus gastos.</p>

      {datos.ventas > 0 && (
        <div className="mt-3 text-base leading-relaxed">
          <p>
            {datos.ventas === 1 ? "1 venta" : `${datos.ventas} ventas`}
            {datos.ventaPromedio && ` · cada una, en promedio, ${formatCOP(datos.ventaPromedio)}`}
          </p>
          {datos.mejorDia && <p>Mejor día: {nombreDia(datos.mejorDia.clave)} {Number(datos.mejorDia.clave.slice(8))}, con {formatCOP(datos.mejorDia.vendido)}</p>}
          {datos.mejorHora && <p>Mejor hora: {horaCorta(datos.mejorHora.hora)}, con {formatCOP(datos.mejorHora.vendido)}</p>}
          {datos.porValor.ventas > 0 && (
            <p>
              Sin escoger producto (por valor): {formatCOP(datos.porValor.total)} en {datos.porValor.ventas === 1 ? "1 venta" : `${datos.porValor.ventas} ventas`}. Ya está en lo que vendiste.
            </p>
          )}
        </div>
      )}

      <div className="md:grid md:grid-cols-2 md:items-start md:gap-6">
        <section className="min-w-0">
          <Titulo>{datos.periodo === "dia" ? "Hora por hora" : "Día por día"}</Titulo>
          <Barras periodo={datos.periodo} desde={datos.desde} serie={datos.serie} ahora={marcada} />

          {datos.ventas > 0 && (
            <>
              <Titulo>¿Cómo te pagan?</Titulo>
              <ul>
                {pagos.map((p) => (
                  <li key={p.nombre} className="mb-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <span>{p.nombre}</span>
                      <span className="whitespace-nowrap">
                        {formatCOP(p.valor)} <span className="text-base">({porcentaje(p.valor, datos.vendido)} %)</span>
                      </span>
                    </div>
                    <div aria-hidden="true" className="h-4 bg-stone-200">
                      {money(p.valor).gt(0) && <div className={`h-full ${p.color}`} style={{ width: `${porcentaje(p.valor, datos.vendido)}%` }} />}
                    </div>
                  </li>
                ))}
              </ul>
              {money(datos.entroPor.abonos).gt(0) && (
                <p className="text-base">Además te abonaron {formatCOP(datos.entroPor.abonos)} de deudas.</p>
              )}
            </>
          )}
        </section>

        {datos.productos.length > 0 && (
          <section className="min-w-0">
            <Titulo>Lo que más vendes</Titulo>
            <LoQueMasVendes productos={datos.productos} />
          </section>
        )}
      </div>
    </>
  );
}
