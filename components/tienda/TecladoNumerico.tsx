// Teclas grandes con 7-8-9 arriba. Las usan la calculadora y la cantidad.
import { TECLAS, type Tecla } from "@/lib/teclado";

export default function TecladoNumerico({
  onTecla,
  bloqueado,
  className = "",
}: {
  onTecla: (t: Tecla) => void;
  bloqueado?: boolean;
  className?: string;
}) {
  return (
    <div className={`grid grid-cols-3 gap-[9px] ${className}`}>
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
