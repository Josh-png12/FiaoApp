"use client";

// "¿Por dónde te pagó?": tocar un canal guarda la venta.
import { useEffect, useRef } from "react";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import { CANALES } from "@/lib/cobro";
import { formatCOP } from "@/lib/money";
import type { TransferMethod } from "@/lib/venta-calculo";
import AvisoSinRedondeo from "./AvisoSinRedondeo";
import { useSinDobleToque } from "./useSinDobleToque";

interface Props {
  valor: string;
  onElegir: (canal: TransferMethod) => void;
  onVolver: () => void;
}

export default function Transferencia({ valor, onElegir, onVolver }: Props) {
  const protegido = useSinDobleToque();
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  return (
    <div className="h-pantalla overflow-y-auto bg-pared font-tienda text-lg font-bold text-texto [word-spacing:.12em]">
      <main className="mx-auto flex max-w-md flex-col gap-4 px-[18px] pt-[max(0.875rem,env(safe-area-inset-top))] pb-6 bajo:gap-2">
        <BotonCartulina color="blanco" corte="chico" contorno onClick={onVolver} className="self-end px-5 text-xl">
          Volver
        </BotonCartulina>
        <h1 ref={titulo} tabIndex={-1} className="-rotate-2 font-letrero text-[clamp(32px,11vw,44px)] leading-none font-normal text-deuda outline-none">
          ¿Por dónde te pagó?
        </h1>
        <p className="font-letrero text-[clamp(44px,15vw,60px)] leading-none font-normal">{formatCOP(valor)}</p>
        <AvisoSinRedondeo valor={valor} />
        <div className="flex flex-col gap-4 bajo:grid bajo:grid-cols-3 bajo:gap-2">
        {CANALES.map((c) => (
          <BotonCartulina
            key={c.id}
            color={c.id === "NEQUI" ? "rosa" : c.id === "DAVIPLATA" ? "blanco" : "accion"}
            contorno
            onClick={() => protegido(() => onElegir(c.id))}
            className="min-h-[88px] min-w-0 shrink-0 font-letrero text-[34px] font-normal bajo:min-h-16 bajo:px-1 bajo:text-2xl"
          >
            {c.nombre}
          </BotonCartulina>
        ))}
        </div>
      </main>
    </div>
  );
}
