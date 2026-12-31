"use client";

// Fiar: se elige (o se crea) el cliente sin perder la venta, se dice si paga algo ahora y se anota.
import Decimal from "decimal.js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CuerpoCliente } from "@/components/NuevoClienteForm";
import SinRespuesta from "@/components/SinRespuesta";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import Calculadora from "@/components/tienda/Calculadora";
import Zocalo from "@/components/tienda/Zocalo";
import { useEnvio } from "@/components/useEnvio";
import { apiSend, goToLogin } from "@/lib/api-client";
import { sugerenciasAbono } from "@/lib/cobro";
import { MAX_AMOUNT, formatCOP } from "@/lib/money";
import { plegar } from "@/lib/search";
import { pulsar } from "@/lib/teclado";
import { uuidv4 } from "@/lib/uuid";
import { customerCreateSchema } from "@/lib/validators/customer";
import type { TransferMethod } from "@/lib/venta-calculo";
import AvisoSinRedondeo from "./AvisoSinRedondeo";
import Cuaderno from "./Cuaderno";
import ElegirCanal, { type Medio } from "./ElegirCanal";
import { useSinDobleToque } from "./useSinDobleToque";

export interface Cliente {
  id: string;
  name: string;
  phone: string | null;
  balance: string;
}

interface Props {
  valor: string;
  /** Para guardar el cliente nuevo que quede sin respuesta. */
  claveCliente: string;
  onVolver: () => void;
  onFiar: (cliente: Cliente, pagaAhora: number, canal: TransferMethod | null) => void;
}

const CAMPO = "w-full rounded-[4px] border-2 border-texto bg-white p-3 text-lg text-texto";

export default function Fiar({ valor, claveCliente, onVolver, onFiar }: Props) {
  const total = new Decimal(valor);
  const [clientes, setClientes] = useState<Cliente[] | null>(null);
  const [falla, setFalla] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [elegido, setElegido] = useState<Cliente | null>(null);
  const [creando, setCreando] = useState(false);
  const [paga, setPaga] = useState(0);
  const [escribiendo, setEscribiendo] = useState<number | null>(null);
  const [medio, setMedio] = useState<Medio>("efectivo");
  const protegido = useSinDobleToque();
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);

  const cargar = useCallback(async () => {
    setFalla("");
    setClientes(null);
    const r = await apiSend<{ customers: Cliente[] }>("/api/clientes", "GET", undefined, 20_000);
    if (r.ok && r.data?.customers) setClientes(r.data.customers);
    else if (!r.ok && r.sessionEnded) goToLogin();
    else setFalla(r.ok ? "Algo salió mal. Intenta de nuevo." : r.message);
  }, []);
  useEffect(() => void cargar(), [cargar]);

  const q = plegar(busqueda.trim());
  const visibles = (clientes ?? []).filter((c) => !q || plegar(c.name).includes(q) || (c.phone ?? "").includes(q));
  const sugeridos = sugerenciasAbono(total);
  const otro = paga > 0 && !sugeridos.includes(paga);
  const fiado = total.minus(paga);
  const faltaCanal = paga > 0 && medio === null;

  const elegirPago = (v: number) => {
    setPaga(v);
    if (v === 0) setMedio("efectivo");
  };

  if (creando) {
    return (
      <ClienteNuevo
        clave={claveCliente}
        conocidos={clientes ?? []}
        nombreInicial={busqueda.trim()}
        onVolver={() => setCreando(false)}
        onElegir={(c) => {
          setClientes((cs) => [c, ...(cs ?? []).filter((x) => x.id !== c.id)]);
          setElegido(c);
          setBusqueda("");
          setCreando(false);
        }}
      />
    );
  }

  if (escribiendo !== null) {
    const demasiado = !total.gt(escribiendo);
    return (
      <div className="flex h-pantalla flex-col overflow-y-auto bg-pared font-tienda text-lg font-bold text-texto [word-spacing:.12em]">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 p-3.5 bajo:gap-1.5 bajo:p-2 ancho:flex-row ancho:max-w-2xl">
          <div className="min-h-[300px] flex-1 bajo:min-h-0">
            <Calculadora
              titulo="¿Cuánto paga ahora?"
              valor={escribiendo}
              onTecla={(t) => setEscribiendo((v) => pulsar(v ?? 0, t, MAX_AMOUNT.toNumber()))}
            />
          </div>
          <div className="flex shrink-0 flex-col gap-2 pt-1 ancho:w-40 ancho:justify-end">
            <p role="status" className="leading-tight empty:hidden">
              {demasiado ? "Si paga todo, cóbralo en efectivo o transferencia." : ""}
            </p>
            <div className="grid grid-cols-2 gap-2.5 ancho:grid-cols-1">
              <BotonCartulina color="blanco" corte="chico" contorno onClick={() => setEscribiendo(null)} className="min-h-14 text-xl bajo:min-h-12">
                Volver
              </BotonCartulina>
              <BotonCartulina
                corte="chico"
                contorno
                disabled={demasiado}
                onClick={() => {
                  elegirPago(escribiendo);
                  setEscribiendo(null);
                }}
                className="min-h-14 font-letrero text-2xl font-normal bajo:min-h-12"
              >
                Listo
              </BotonCartulina>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-pantalla flex-col overflow-hidden bg-papel font-tienda text-lg font-bold [word-spacing:.12em]">
      <Cuaderno>
        <div className="flex min-h-[74px] items-center justify-between gap-2">
          <h1 ref={titulo} tabIndex={-1} className="font-letrero text-[31px] leading-none font-normal outline-none">
            ¿A quién le fías?
          </h1>
          <BotonCartulina color="blanco" corte="chico" contorno onClick={onVolver} className="shrink-0 px-3.5">
            Volver
          </BotonCartulina>
        </div>

        {falla ? (
          <div role="alert" className="py-6 text-center">
            <p className="mb-3">No pudimos abrir tu cuaderno. {falla}</p>
            <BotonCartulina color="blanco" contorno onClick={() => void cargar()} className="px-6">
              Reintentar
            </BotonCartulina>
          </div>
        ) : clientes === null ? (
          <div role="status" aria-label="Abriendo el cuaderno" className="flex flex-col gap-3 py-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-11 rounded-sm bg-[#DDE8F7]" />
            ))}
          </div>
        ) : (
          <>
            {clientes.length > 0 && (
              <input
                type="search"
                aria-label="Buscar cliente"
                placeholder="Buscar cliente"
                value={busqueda}
                maxLength={80}
                autoComplete="off"
                onChange={(e) => setBusqueda(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                className={`${CAMPO} mb-1`}
              />
            )}
            {clientes.length === 0 && <p className="py-4">Todavía no tienes clientes en el cuaderno.</p>}
            {clientes.length > 0 && visibles.length === 0 && <p className="py-4 break-words">No hay nadie con “{busqueda.trim()}”.</p>}
            <ul>
              {visibles.map((c) => {
                const marcado = elegido?.id === c.id;
                const debe = Number(c.balance) > 0;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-pressed={marcado}
                      onClick={() => setElegido(c)}
                      className={`flex min-h-[58px] w-full cursor-pointer items-center justify-between gap-2 border-b-2 border-[#9DBDE6] px-1 text-left text-xl font-extrabold text-cuaderno ${
                        marcado ? "bg-accion outline-2 -outline-offset-2 outline-texto outline-solid" : ""
                      }`}
                    >
                      <span className="min-w-0 break-words">
                        {marcado && "✓ "}
                        {c.name}
                      </span>
                      <span className={`shrink-0 text-lg whitespace-nowrap ${debe ? "text-deuda" : "text-cobrado"}`}>
                        {debe ? `debe ${formatCOP(c.balance)}` : "no debe"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={() => setCreando(true)}
              className="mt-3 min-h-12 w-full cursor-pointer rounded-[4px] border-2 border-dashed border-texto px-3"
            >
              + Cliente nuevo
            </button>
          </>
        )}

        <h2 className="mt-5 mb-2.5 font-letrero text-2xl leading-none font-normal">¿Paga algo ahora?</h2>
        <div className="grid grid-cols-3 gap-2.5">
          {[0, ...sugeridos].map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={paga === v}
              onClick={() => elegirPago(v)}
              className={`min-h-[54px] min-w-0 cursor-pointer rounded-[4px] border-2 border-texto text-[19px] font-extrabold ${
                paga === v ? "bg-accion outline-4 outline-texto outline-solid" : "bg-white"
              }`}
            >
              {paga === v && "✓ "}
              {v === 0 ? "Nada" : formatCOP(v)}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={otro}
            onClick={() => setEscribiendo(otro ? paga : 0)}
            className={`min-h-[54px] min-w-0 cursor-pointer rounded-[4px] border-2 border-dashed border-texto text-[19px] leading-tight font-extrabold ${
              otro ? "bg-accion outline-4 outline-texto outline-solid" : "bg-white"
            }`}
          >
            {otro ? `✓ ${formatCOP(paga)}` : "Otro valor"}
          </button>
        </div>
        {paga > 0 && (
          <div className="mt-3">
            <ElegirCanal medio={medio} onMedio={setMedio} />
          </div>
        )}
      </Cuaderno>

      <Zocalo className="ancho:items-center bajo:gap-1 bajo:pt-2 bajo:pb-2 [&>*]:ancho:w-full [&>*]:ancho:max-w-xl">
        <AvisoSinRedondeo valor={valor} />
        <p role="status" className="leading-tight">
          {!elegido
            ? "Toca el nombre del cliente"
            : faltaCanal
              ? "Toca Nequi, Daviplata o Banco"
              : `${elegido.name} quedaría debiendo ${formatCOP(fiado.plus(elegido.balance))}`}
        </p>
        <BotonCartulina
          disabled={!elegido || faltaCanal}
          onClick={() => elegido && protegido(() => onFiar(elegido, paga, medio === "efectivo" ? null : medio))}
          onKeyDown={(e) => e.key === "Enter" && e.repeat && e.preventDefault()}
          className="min-h-[66px] font-letrero text-[30px] font-normal bajo:min-h-12 bajo:text-2xl"
        >
          Fiar {formatCOP(fiado)}
        </BotonCartulina>
      </Zocalo>
    </div>
  );
}

const traeCliente = (d: { customer?: Cliente }) => !!d?.customer;

/** Si no llega respuesta, los datos se bloquean y solo se reintenta lo mismo (lib/envio.ts). */
function ClienteNuevo({
  clave,
  conocidos,
  nombreInicial,
  onElegir,
  onVolver,
}: {
  clave: string;
  conocidos: Cliente[];
  nombreInicial: string;
  onElegir: (c: Cliente) => void;
  onVolver: () => void;
}) {
  const [nombre, setNombre] = useState(nombreInicial);
  const [celular, setCelular] = useState("");
  const [error, setError] = useState("");
  const { pendiente, enviando, sinSesion, enviar } = useEnvio<CuerpoCliente, { customer: Cliente }>(clave, "/api/clientes", traeCliente);
  const parecidos = plegar(nombre.trim()).length >= 3 ? conocidos.filter((c) => plegar(c.name).includes(plegar(nombre.trim()))).slice(0, 3) : [];

  async function mandar(cuerpo: CuerpoCliente, reintento: boolean) {
    setError("");
    const { que, cuerpo: enviado, r } = await enviar(cuerpo, reintento);
    if (que === "guardada" && r?.ok) return onElegir(r.data.customer);
    if (que === "rechazada" && r && !r.ok) {
      setNombre(enviado.name);
      setCelular(enviado.phone ?? "");
      setError(r.message);
    } else if (que === "sesion" && !reintento) {
      goToLogin();
    }
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    const cuerpo = { clientId: uuidv4(), name: nombre, phone: celular.trim() || undefined };
    const revision = customerCreateSchema.safeParse(cuerpo);
    if (!revision.success) return setError(revision.error.issues[0].message);
    void mandar(cuerpo, false);
  }

  return (
    <div className="flex h-pantalla flex-col bg-papel font-tienda text-lg font-bold [word-spacing:.12em]">
      <Cuaderno>
        <div className="flex min-h-[74px] items-center justify-between gap-2">
          <h1 className="font-letrero text-[31px] leading-none font-normal">Cliente nuevo</h1>
          <BotonCartulina color="blanco" corte="chico" contorno disabled={enviando} onClick={onVolver} className="shrink-0 px-3.5">
            Volver
          </BotonCartulina>
        </div>
        {pendiente ? (
          <SinRespuesta
            tienda
            que={`Cliente nuevo: ${pendiente.name}`}
            enviando={enviando}
            sinSesion={sinSesion}
            onReintentar={() => void mandar(pendiente, true)}
          />
        ) : (
          <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
            <label className="block">
              <span className="mb-1 block">¿Cómo se llama?</span>
              <input autoFocus className={CAMPO} value={nombre} maxLength={80} autoComplete="off" onChange={(e) => setNombre(e.target.value)} />
            </label>
            {parecidos.length > 0 && (
              <div>
                <p className="mb-1">Ya está en tu cuaderno:</p>
                {parecidos.map((c) => (
                  <button key={c.id} type="button" onClick={() => onElegir(c)} className="mb-1.5 min-h-12 w-full cursor-pointer rounded-[4px] border-2 border-texto bg-white px-3 text-left">
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            <label className="block">
              <span className="mb-1 block">Celular (si quieres)</span>
              <input className={CAMPO} type="tel" inputMode="numeric" value={celular} maxLength={20} autoComplete="off" onChange={(e) => setCelular(e.target.value)} />
            </label>
            <p role="alert" className={error ? "text-deuda" : "sr-only"}>
              {error}
            </p>
            <BotonCartulina type="submit" contorno disabled={enviando} className="min-h-16 w-full font-letrero text-2xl font-normal">
              Anotar cliente
            </BotonCartulina>
          </form>
        )}
      </Cuaderno>
    </div>
  );
}
