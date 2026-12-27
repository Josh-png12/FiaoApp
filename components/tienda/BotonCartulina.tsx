// Botón de cartulina. El recorte va en los fondos (globals.css .cartulina): el foco conserva su rectángulo completo.
import type { ButtonHTMLAttributes, CSSProperties } from "react";

const COLORES = { accion: "#EDFF3A", rosa: "#FF9BC6", blanco: "#FFFFFF", apagado: "#E9A9A4" } as const;
export const CORTES = {
  ancho: "polygon(0 5%, 99% 0, 100% 94%, 1.5% 100%)",
  chico: "polygon(3% 6%, 98% 0, 100% 92%, 0 100%)",
} as const;

export function estiloCartulina(color: keyof typeof COLORES, corte: keyof typeof CORTES, contorno = false): CSSProperties {
  return {
    "--relleno": COLORES[color],
    "--corte": CORTES[corte],
    ...(contorno ? { "--borde": "#12182B", "--grosor": "2px" } : {}),
  } as CSSProperties;
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  color?: keyof typeof COLORES;
  corte?: keyof typeof CORTES;
  /** Obligatorio para amarillo y rosa sobre fondos claros (contraste). */
  contorno?: boolean;
}

export default function BotonCartulina({ color = "accion", corte = "ancho", contorno = false, className = "", style, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      className={`cartulina min-h-12 cursor-pointer text-texto disabled:cursor-default disabled:opacity-60 ${className}`}
      style={{ ...estiloCartulina(color, corte, contorno), ...style }}
    />
  );
}
