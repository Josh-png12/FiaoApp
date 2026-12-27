"use client";

// Efectivo o transferencia (y por dónde). Efectivo viene elegido: no suma toques.
import { useEffect, useRef } from "react";
import { CANALES } from "@/lib/cobro";
import type { TransferMethod } from "@/lib/venta-calculo";

/** "efectivo", un canal, o null = eligió transferencia y falta decir por dónde. */
export type Medio = "efectivo" | TransferMethod | null;

const opcion = (elegida: boolean, color: string) =>
  `min-h-12 min-w-0 cursor-pointer rounded-[4px] border-2 border-texto px-1 text-base font-extrabold text-texto ${color} ${
    elegida ? "outline-4 outline-texto outline-solid" : ""
  }`;

export default function ElegirCanal({ medio, onMedio }: { medio: Medio; onMedio: (m: Medio) => void }) {
  const porTransferencia = medio !== "efectivo";
  // Aparece debajo de lo que se acaba de tocar: se trae a la vista.
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Con llaves: scrollIntoView puede devolver una promesa, y React la tomaría como limpieza.
    caja.current?.scrollIntoView({ block: "nearest" });
  }, [porTransferencia]);
  return (
    <div ref={caja} className="flex scroll-mb-4 flex-col gap-3">
      <div role="group" aria-label="Cómo paga" className="grid grid-cols-2 gap-2.5">
        <button type="button" aria-pressed={!porTransferencia} onClick={() => onMedio("efectivo")} className={opcion(!porTransferencia, "bg-white")}>
          {!porTransferencia && "✓ "}Efectivo
        </button>
        <button type="button" aria-pressed={porTransferencia} onClick={() => porTransferencia || onMedio(null)} className={opcion(porTransferencia, "bg-transferencia")}>
          {porTransferencia && "✓ "}Transferencia
        </button>
      </div>
      {porTransferencia && (
        <div role="group" aria-label="Por dónde" className="grid grid-cols-3 gap-2.5">
          {CANALES.map((c) => (
            <button key={c.id} type="button" aria-pressed={medio === c.id} onClick={() => onMedio(c.id)} className={opcion(medio === c.id, "bg-white")}>
              {medio === c.id && "✓ "}
              {c.nombre}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
