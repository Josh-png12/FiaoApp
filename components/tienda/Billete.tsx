import { TEXTO_CLARO, TEXTO_OSCURO, colorBillete, colorMoneda } from "@/lib/billetes";
import { formatCOP } from "@/lib/money";

const fondo = (color: string) => ({ background: color, boxShadow: `inset 0 0 0 3px ${color}, inset 0 0 0 5px #F4EEDC`, color: TEXTO_CLARO });

/** Billete, moneda o, si ese valor no existe como tal, cartulina blanca. */
function aspecto(valor: number) {
  const billete = colorBillete(valor);
  if (billete) return { className: "rounded-[3px]", style: fondo(billete) };
  const moneda = colorMoneda(valor);
  if (moneda) return { className: "rounded-full", style: { background: moneda, boxShadow: `inset 0 0 0 3px ${moneda}, inset 0 0 0 5px #6B6455`, color: TEXTO_OSCURO } };
  return { className: "rounded-[3px]", style: { background: "#FFFFFF", color: TEXTO_OSCURO } };
}

/**
 * Una opción de "¿Con qué te pagó?". La elegida se distingue por el contorno grueso y la marca, no solo por el color.
 */
export function OpcionPago({ valor, elegida, onElegir }: { valor: number; elegida: boolean; onElegir: () => void }) {
  const a = aspecto(valor);
  return (
    <button
      type="button"
      onClick={onElegir}
      aria-pressed={elegida}
      aria-label={`Me dio ${formatCOP(valor)}`}
      className={`relative min-h-16 min-w-0 cursor-pointer px-0.5 text-[20px] font-extrabold ${a.className} ${
        elegida ? "outline-4 outline-offset-2 outline-white outline-solid" : ""
      }`}
      style={a.style}
    >
      {formatCOP(valor)}
      {elegida && <Marca />}
    </button>
  );
}

const Marca = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" className="absolute -top-2.5 -right-2">
    <circle cx="12" cy="12" r="11" fill="#FFFFFF" stroke="#12182B" strokeWidth="2" />
    <path d="M6.5 12.5l4 4 7-8" fill="none" stroke="#12182B" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Billete del cambio. */
export function Billete({ valor }: { valor: number }) {
  return (
    <span className="flex h-12 w-[92px] items-center justify-center rounded-[3px] text-[17px] font-extrabold" style={fondo(colorBillete(valor)!)}>
      {formatCOP(valor)}
    </span>
  );
}
