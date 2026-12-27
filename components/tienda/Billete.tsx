import { TEXTO_CLARO, colorBillete } from "@/lib/billetes";
import { formatCOP } from "@/lib/money";

const fondo = (color: string) => ({ background: color, boxShadow: `inset 0 0 0 3px ${color}, inset 0 0 0 5px #F4EEDC`, color: TEXTO_CLARO });

/** Billete que se toca ("me dio uno de estos"). */
export function BotonBillete({ valor, onTocar }: { valor: number; onTocar: () => void }) {
  return (
    <button
      type="button"
      onClick={onTocar}
      aria-label={`Me dio ${formatCOP(valor)}`}
      className="min-h-16 cursor-pointer rounded-[3px] text-[20px] font-extrabold"
      style={fondo(colorBillete(valor)!)}
    >
      {formatCOP(valor)}
    </button>
  );
}

/** Billete del cambio. */
export function Billete({ valor }: { valor: number }) {
  return (
    <span className="flex h-12 w-[92px] items-center justify-center rounded-[3px] text-[17px] font-extrabold" style={fondo(colorBillete(valor)!)}>
      {formatCOP(valor)}
    </span>
  );
}
