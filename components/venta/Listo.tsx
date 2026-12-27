"use client";

// "¡Listo!": la venta YA quedó guardada. El cambio se calcula aquí y no se guarda.
import Decimal from "decimal.js";
import { useEffect, useRef, useState } from "react";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import { Billete, BotonBillete } from "@/components/tienda/Billete";
import Moneda from "@/components/tienda/Moneda";
import Zocalo from "@/components/tienda/Zocalo";
import { BILLETES, colorBillete } from "@/lib/billetes";
import { cambio } from "@/lib/cobro";
import { formatCOP } from "@/lib/money";

export interface VentaHecha {
  total: string;
  warnings: { productId: string; name: string; stock: string }[];
}

export default function Listo({ venta, onOtra }: { venta: VentaHecha; onOtra: () => void }) {
  const [recibido, setRecibido] = useState(0);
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
  }, [recibido]);
  const c = cambio(new Decimal(venta.total), new Decimal(recibido));

  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col overflow-hidden bg-cobrado font-tienda text-lg font-bold text-white [word-spacing:.12em]">
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-[18px] pt-[max(1.25rem,env(safe-area-inset-top))] pb-5">
        <div role="status" className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 ref={titulo} tabIndex={-1} className="m-0 origin-bottom-left -rotate-4 font-letrero text-[clamp(52px,19vw,70px)] leading-[.95] font-normal text-accion outline-none">
              ¡Listo!
            </h1>
            <p className="mt-2 text-xl leading-tight">Cobraste en efectivo</p>
            <p className="font-letrero text-5xl leading-none font-normal">{formatCOP(venta.total)}</p>
          </div>
          <svg width="118" height="118" viewBox="0 0 118 118" aria-hidden="true" className="h-auto w-[30%] max-w-[118px] shrink-0">
            <path d="M6 62C14 55 24 56 29 63L44 84C58 52 82 20 113 5C115 9 111 13 108 17C86 43 68 74 56 108C51 114 41 114 37 107C29 91 19 76 6 62Z" fill="#FFFFFF" />
          </svg>
        </div>

        {venta.warnings.length > 0 && (
          <ul className="leading-tight">
            {venta.warnings.map((w) => (
              <li key={w.productId}>
                ⚠ {w.name}: según tu cuenta vendiste {w.stock.replace("-", "")} más de lo que tenías
              </li>
            ))}
          </ul>
        )}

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
          {BILLETES.map((b) => (
            <BotonBillete key={b.valor} valor={b.valor} onTocar={() => setRecibido((r) => Math.min(r + b.valor, 100_000_000))} />
          ))}
        </div>

        {recibido > 0 && (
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
      </main>
      <Zocalo>
        {/* Un doble toque en "Cobrar" no debe caer aquí. */}
        <BotonCartulina onClick={() => Date.now() - desde.current > 500 && onOtra()} className="min-h-[66px] font-letrero text-3xl font-normal">
          Otra venta
        </BotonCartulina>
      </Zocalo>
    </div>
  );
}
