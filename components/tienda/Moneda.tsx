import { TEXTO_OSCURO, colorMoneda } from "@/lib/billetes";
import { formatCOP } from "@/lib/money";

export default function Moneda({ valor }: { valor: number }) {
  const color = colorMoneda(valor)!;
  return (
    <span
      className="flex size-14 items-center justify-center rounded-full text-[17px] font-extrabold"
      style={{ background: color, boxShadow: `inset 0 0 0 3px ${color}, inset 0 0 0 5px #6B6455`, color: TEXTO_OSCURO }}
    >
      {formatCOP(valor)}
    </span>
  );
}
