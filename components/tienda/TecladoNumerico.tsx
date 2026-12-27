"use client";

// Teclas grandes con 7-8-9 arriba. Las usan la calculadora y la cantidad.
import { useEffect, useRef } from "react";
import { TECLAS, teclaDeTeclado, type Tecla } from "@/lib/teclado";

export default function TecladoNumerico({
  onTecla,
  bloqueado,
  className = "",
}: {
  onTecla: (t: Tecla) => void;
  bloqueado?: boolean;
  className?: string;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const tocar = useRef(onTecla);
  tocar.current = onTecla;

  // Con teclado físico: números y Borrar. Si hay una hoja abierta, solo responde el teclado de la hoja.
  useEffect(() => {
    if (bloqueado) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as Element | null)?.closest?.("input, textarea, select")) return;
      if (document.querySelector('[role="dialog"]') && !caja.current?.closest('[role="dialog"]')) return;
      const tecla = teclaDeTeclado(e.key);
      if (!tecla) return;
      e.preventDefault();
      tocar.current(tecla);
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [bloqueado]);

  return (
    <div ref={caja} className={`grid grid-cols-3 gap-[9px] ${className}`}>
      {TECLAS.map((t) => (
        <button
          key={t}
          type="button"
          disabled={bloqueado}
          onClick={() => onTecla(t)}
          aria-label={t === "000" ? "Tres ceros" : undefined}
          className={`min-h-12 cursor-pointer rounded-[9px] font-extrabold disabled:opacity-60 ${
            t === "Borrar" ? "bg-zocalo text-[22px] text-white shadow-[0_5px_0_#7E130E]" : "bg-[#F1EFE8] text-[32px] text-texto shadow-[0_5px_0_#A9A69B]"
          }`}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
