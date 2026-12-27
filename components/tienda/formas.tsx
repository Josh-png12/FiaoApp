// Las diez formas de empaque: un cuerpo del color del producto y una etiqueta blanca con su nombre.
import { etiquetaEmpaque, type Forma } from "@/lib/formas";

const INK = "#12182B";
const METAL = "#D5DAE0";

interface Pieza {
  d: string;
  /** "color" = el del producto. */
  f: string;
  w?: number;
  s?: string;
}

interface Dibujo {
  piezas: Pieza[];
  /** Altura de la etiqueta dentro del dibujo (80 × 80). */
  etiqueta: number;
}

const circulo = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const SOMBRA = "#00000045";

const FORMA: Record<Forma, Dibujo> = {
  bolsa: {
    piezas: [
      { d: "M23 5h34l-6 13c12 6 17 20 17 40 0 14-3 21-9 21H21c-6 0-9-7-9-21 0-20 5-34 17-40Z", f: "color" },
      { d: "M28 18h24", f: "none", s: INK, w: 5 },
    ],
    etiqueta: 44,
  },
  botella: {
    piezas: [
      { d: "M33 10h14v12c0 8 14 10 14 24v28a5 5 0 0 1-5 5H24a5 5 0 0 1-5-5V46c0-14 14-16 14-24Z", f: "color" },
      { d: "M31 2h18v9H31Z", f: METAL },
    ],
    etiqueta: 46,
  },
  lata: {
    piezas: [
      { d: "M13 27h54v45c0 4-12 7-27 7s-27-3-27-7Z", f: "color" },
      { d: "M40 20c15 0 27 3 27 7s-12 7-27 7-27-3-27-7 12-7 27-7Z", f: METAL },
      { d: "M30 27h13", f: "none", s: INK, w: 3 },
    ],
    etiqueta: 44,
  },
  caja: {
    piezas: [
      { d: "M9 23h52v56H9Z", f: "color" },
      { d: "M9 23l10-12h52L61 23Z", f: METAL },
      { d: "M61 23l10-12v55L61 79Z", f: "color" },
      { d: "M61 23l10-12v55L61 79Z", f: SOMBRA },
    ],
    etiqueta: 40,
  },
  frasco: {
    piezas: [
      { d: "M22 7h36v14H22Z", f: METAL },
      { d: "M19 21h42c6 4 9 9 9 16v32c0 6-4 10-10 10H20c-6 0-10-4-10-10V37c0-7 3-12 9-16Z", f: "color" },
    ],
    etiqueta: 40,
  },
  empaque: {
    piezas: [{ d: "M14 8l6 4 7-4 6 4 7-4 7 4 6-4 7 4 6-4-4 35 4 36H14l4-36Z", f: "color" }],
    etiqueta: 36,
  },
  barra: {
    piezas: [
      { d: "M5 40h62v39H5Z", f: "color" },
      { d: "M5 40l9-11h62l-9 11Z", f: METAL },
      { d: "M67 40l9-11v39l-9 11Z", f: "color" },
      { d: "M67 40l9-11v39l-9 11Z", f: SOMBRA },
    ],
    etiqueta: 50,
  },
  rollo: {
    piezas: [
      { d: "M11 20h58v51c0 5-13 8-29 8s-29-3-29-8Z", f: "color" },
      { d: "M40 12c16 0 29 4 29 8s-13 8-29 8-29-4-29-8 13-8 29-8Z", f: "#FCFDFF" },
      { d: "M40 17c5 0 9 1 9 3s-4 3-9 3-9-1-9-3 4-3 9-3Z", f: INK },
    ],
    etiqueta: 42,
  },
  suelto: {
    piezas: [
      { d: circulo(22, 41, 14), f: "color" },
      { d: circulo(58, 41, 14), f: "color" },
      { d: circulo(40, 31, 15), f: "color" },
      { d: "M6 45h68l-8 34H14Z", f: "#C97A35" },
    ],
    etiqueta: 52,
  },
  herramienta: {
    piezas: [
      { d: "M35 29h11l3 50H32Z", f: "#C97A35" },
      { d: "M13 9h45c9 0 14 6 13 17l-14-4v10H13Z", f: "color" },
    ],
    etiqueta: 46,
  },
};

export function EmpaqueSvg({ forma, color, nombre, size }: { forma: Forma; color: string; nombre: string; size: number }) {
  const { piezas, etiqueta } = FORMA[forma];
  const texto = etiquetaEmpaque(nombre);
  const letra = texto.length <= 5 ? 15 : texto.length <= 7 ? 13 : 11;
  return (
    <svg viewBox="0 0 80 80" width={size} height={size} className="block">
      {piezas.map((p, i) => (
        <path key={i} d={p.d} fill={p.f === "color" ? color : p.f} stroke={p.s ?? INK} strokeWidth={p.w ?? 2.6} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {texto && (
        <>
          <rect x="12" y={etiqueta} width="56" height="19" rx="2" fill="#FCFDFF" stroke={INK} strokeWidth="1.6" />
          <text x="40" y={etiqueta + 9.8} textAnchor="middle" dominantBaseline="central" fontSize={letra} fontWeight="800" fill={INK} style={{ wordSpacing: 0 }}>
            {texto}
          </text>
        </>
      )}
    </svg>
  );
}
