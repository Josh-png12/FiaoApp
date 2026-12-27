// Venta por valor: una calculadora.
import { formatCOP } from "@/lib/money";
import type { Tecla } from "@/lib/teclado";
import TecladoNumerico from "./TecladoNumerico";

export default function Calculadora({ valor, onTecla, bloqueado }: { valor: number; onTecla: (t: Tecla) => void; bloqueado?: boolean }) {
  return (
    <div className="flex min-h-full flex-col gap-3 rounded-t-2xl rounded-b-[26px] bg-[#262B33] px-3.5 pt-3.5 pb-5 shadow-[inset_0_-8px_0_#12151A]">
      <div className="rounded-md border-4 border-[#12151A] bg-[#C7D8B4] px-3.5 pt-2 pb-1.5 text-texto">
        <div className="text-[17px] leading-tight">¿Cuánto vale todo?</div>
        <output className="block text-right text-[clamp(34px,13vw,54px)] leading-none font-extrabold tabular-nums">
          {formatCOP(valor)}
        </output>
      </div>
      <TecladoNumerico onTecla={onTecla} bloqueado={bloqueado} className="min-h-0 flex-1" />
    </div>
  );
}
