"use client";

// "¡Listo!": la venta YA quedó guardada. El cambio se calcula aquí y no se guarda.
import Decimal from "decimal.js";
import { useEffect, useRef, useState } from "react";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import { Billete, OpcionPago } from "@/components/tienda/Billete";
import Equivocado from "./Equivocado";
import Calculadora from "@/components/tienda/Calculadora";
import Moneda from "@/components/tienda/Moneda";
import Zocalo from "@/components/tienda/Zocalo";
import { colorBillete } from "@/lib/billetes";
import type { ProductUnitName } from "@/lib/validators/product";
import { cambio, nombreCanal, sugerenciasPago } from "@/lib/cobro";
import { formatCOP } from "@/lib/money";
import { pulsar } from "@/lib/teclado";

/** Tope de lo que se puede escribir como recibido (no es un monto que se guarde). */
const MAX_RECIBIDO = 100_000_000;

export interface VentaHecha {
  /** La venta como quedó en el servidor. */
  sale: {
    id: string;
    total: string;
    cash: string;
    transfer: string;
    credit: string;
    discount: string;
    transferMethod: string | null;
    customer: { id: string; name: string } | null;
    items: { name: string; unit: ProductUnitName; quantity: string; subtotal: string }[];
  };
  /** Lo que debe el cliente después de esta venta (solo si hubo fiado). */
  balance?: string;
  warnings: { productId: string; name: string; stock: string }[];
}

export default function Listo({ venta, onOtra, puedeAnular }: { venta: VentaHecha; onOtra: () => void; puedeAnular: boolean }) {
  const [recibido, setRecibido] = useState(0);
  // Lo que se está escribiendo en "Otro valor"; null = no se está escribiendo.
  const [escribiendo, setEscribiendo] = useState<number | null>(null);
  const { total, transfer, transferMethod } = venta.sale;
  const porTransferencia = Number(transfer) > 0;
  const opciones = sugerenciasPago(new Decimal(total));
  const otroElegido = recibido > 0 && !opciones.includes(recibido);
  const desde = useRef(Date.now());
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titulo.current?.focus();
  }, []);
  // En pantallas cortas el cambio queda debajo de los billetes: se trae a la vista.
  const tarjeta = useRef<HTMLElement>(null);
  useEffect(() => {
    // Con llaves: en navegadores nuevos scrollIntoView devuelve una promesa, y React la tomaría como limpieza.
    tarjeta.current?.scrollIntoView({ block: "nearest" });
  }, [recibido, escribiendo]);
  const c = cambio(new Decimal(total), new Decimal(recibido));

  return (
    <div className="flex h-pantalla flex-col overflow-hidden bg-cobrado font-tienda text-lg font-bold text-white [word-spacing:.12em]">
      <main
        className={`mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto px-[18px] pt-[max(1.25rem,env(safe-area-inset-top))] pb-5 bajo:gap-2 bajo:pt-2 bajo:pb-2 ${
          escribiendo === null ? "ancho:grid ancho:max-w-3xl ancho:grid-cols-2 ancho:content-start ancho:gap-x-8" : ""
        }`}
      >
        <div className="flex flex-col gap-4 ancho:sticky ancho:top-0 ancho:self-start bajo:gap-2">
        <div role="status" className={escribiendo !== null ? "sr-only" : "flex items-center justify-between gap-2"}>
          <div className="min-w-0">
            <h1 ref={titulo} tabIndex={-1} className="m-0 origin-bottom-left -rotate-4 font-letrero text-[clamp(52px,19vw,70px)] leading-[.95] font-normal text-accion outline-none">
              ¡Listo!
            </h1>
            <p className="mt-2 text-xl leading-tight">{porTransferencia ? `Te pagó por ${nombreCanal(transferMethod)}` : "Cobraste en efectivo"}</p>
            <p className="font-letrero text-5xl leading-none font-normal">{formatCOP(total)}</p>
          </div>
          <svg width="118" height="118" viewBox="0 0 118 118" aria-hidden="true" className="h-auto w-[30%] max-w-[118px] shrink-0">
            <path d="M6 62C14 55 24 56 29 63L44 84C58 52 82 20 113 5C115 9 111 13 108 17C86 43 68 74 56 108C51 114 41 114 37 107C29 91 19 76 6 62Z" fill="#FFFFFF" />
          </svg>
        </div>

        {escribiendo === null && venta.warnings.length > 0 && (
          <ul className="leading-tight">
            {venta.warnings.map((w) => (
              <li key={w.productId}>
                ⚠ {w.name}: según tu cuenta vendiste {w.stock.replace("-", "")} más de lo que tenías
              </li>
            ))}
          </ul>
        )}

        </div>

        <div className={`flex min-h-0 flex-col gap-4 ${escribiendo !== null ? "flex-1" : ""}`}>
        {porTransferencia ? null : escribiendo !== null ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3 text-texto ancho:flex-row">
            <div className="min-h-[300px] flex-1 bajo:min-h-0">
              <Calculadora
                titulo="¿Cuánto te dio?"
                valor={escribiendo}
                onTecla={(t) => setEscribiendo((v) => pulsar(v ?? 0, t, MAX_RECIBIDO))}
              />
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2.5 pt-1 ancho:w-36 ancho:grid-cols-1 ancho:content-end">
              <BotonCartulina color="blanco" corte="chico" onClick={() => setEscribiendo(null)} className="min-h-14 text-xl">
                Volver
              </BotonCartulina>
              <BotonCartulina
                corte="chico"
                onClick={() => {
                  setRecibido(escribiendo);
                  setEscribiendo(null);
                }}
                className="min-h-14 font-letrero text-2xl font-normal"
              >
                Listo
              </BotonCartulina>
            </div>
          </div>
        ) : (
          <>
            <div className="flex min-h-12 items-center justify-between gap-2">
              <h2 className="m-0 font-letrero text-[27px] leading-none font-normal">
                {recibido ? `Te dio ${formatCOP(recibido)}` : "¿Con qué te pagó?"}
              </h2>
              {recibido > 0 && (
                <BotonCartulina color="blanco" corte="chico" onClick={() => setRecibido(0)} className="px-4">
                  Borrar
                </BotonCartulina>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {opciones.map((v) => (
                <OpcionPago key={v} valor={v} elegida={recibido === v} onElegir={() => setRecibido(v)} />
              ))}
              <button
                type="button"
                aria-pressed={otroElegido}
                onClick={() => setEscribiendo(otroElegido ? recibido : 0)}
                className={`min-h-16 cursor-pointer rounded-[3px] border-2 border-dashed border-white px-1 text-[20px] leading-tight font-extrabold ${
                  otroElegido ? "outline-4 outline-offset-2 outline-white outline-solid" : ""
                }`}
              >
                Otro valor
              </button>
            </div>
          </>
        )}

        {escribiendo === null && recibido > 0 && (
          <section
            ref={tarjeta}
            aria-live="polite"
            className="shrink-0 bg-accion px-[18px] pt-[18px] pb-5 text-texto"
            style={{ clipPath: "polygon(0 3%, 99% 0, 100% 98%, 1.5% 100%)" }}
          >
            <p className="flex flex-wrap items-baseline justify-between gap-2 font-letrero font-normal">
              <span className="text-[28px]">{c.estado === "devolver" ? "Devuélvele" : c.estado === "falta" ? "Faltan" : "Está completo"}</span>
              {c.estado !== "completo" && <span className="text-[clamp(40px,14vw,56px)] leading-none">{formatCOP(c.monto)}</span>}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {c.piezas.map((v, i) => (
                <span key={i} className="mt-2.5">
                  {colorBillete(v) ? <Billete valor={v} /> : <Moneda valor={v} />}
                </span>
              ))}
            </div>
          </section>
        )}
        </div>
      </main>
      <Zocalo className="ancho:items-center [&>button]:ancho:w-full [&>button]:ancho:max-w-md [&>button]:bajo:min-h-12 bajo:pt-2 bajo:pb-2">
        {puedeAnular && escribiendo === null && <Equivocado id={venta.sale.id} desde={desde} />}
        {/* Un doble toque en "Cobrar" no debe caer aquí. */}
        <BotonCartulina color={escribiendo === null ? "accion" : "blanco"} onClick={() => Date.now() - desde.current > 500 && onOtra()} className="min-h-[66px] font-letrero text-3xl font-normal">
          Otra venta
        </BotonCartulina>
      </Zocalo>
    </div>
  );
}
