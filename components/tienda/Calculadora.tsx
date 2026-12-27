// Venta por valor: una calculadora.
import { formatCOP } from "@/lib/money";
import type { Tecla } from "@/lib/teclado";
import TecladoNumerico from "./TecladoNumerico";

export default function Calculadora({
  valor,
  onTecla,
  bloqueado,
  titulo = "¿Cuánto vale todo?",
}: {
  valor: number;
  onTecla: (t: Tecla) => void;
  bloqueado?: boolean;
  titulo?: string;
}) {
  return (
    <div className="flex min-h-full flex-col gap-[clamp(6px,1.5vh,12px)] rounded-t-2xl rounded-b-[26px] bg-[#262B33] px-3.5 pt-[clamp(8px,1.7vh,14px)] pb-[clamp(12px,2.4vh,20px)] shadow-[inset_0_-8px_0_#12151A] bajo:gap-1.5 bajo:pt-2 bajo:pb-3">
      <div className="rounded-md border-4 border-[#12151A] bg-[#C7D8B4] px-3.5 pt-2 pb-1.5 text-texto bajo:flex bajo:items-center bajo:justify-between bajo:gap-2 bajo:py-0.5">
        <div className="text-[17px] leading-tight">{titulo}</div>
        <output className="block text-right text-[clamp(32px,min(13vw,7vh),54px)] leading-none font-extrabold tabular-nums">
          {formatCOP(valor)}
        </output>
      </div>
      <TecladoNumerico onTecla={onTecla} bloqueado={bloqueado} className="min-h-0 flex-1 bajo:gap-1.5" />
    </div>
  );
}
