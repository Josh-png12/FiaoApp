// Los dibujos propios (trazos del prototipo aprobado). Lo que no tiene dibujo sale como empaque (formas.tsx).
// PARA AGREGAR UNO: su clave en DIBUJO_KEYS (lib/icons.ts) y sus trazos aquí.
import { colorEmpaque, esForma, formaPorNombre } from "@/lib/formas";
import type { DibujoKey } from "@/lib/icons";
import { EmpaqueSvg } from "./formas";

interface Trazo {
  d: string;
  f: string;
  s: string;
  w: number;
}

const INK = "#12182B";
/** Forma rellena con contorno. */
const P = (d: string, f: string): Trazo => ({ d, f, s: INK, w: 2.6 });
/** Línea sin relleno. */
const L = (d: string, s: string, w: number): Trazo => ({ d, f: "none", s, w });
/** Mancha sin contorno. */
const M = (d: string, f: string): Trazo => ({ d, f, s: "none", w: 0 });
const huevo = (x: number, f: string) => P(`M${x} 60c-9 0-12-8-12-15 0-9 5-20 12-20s12 11 12 20c0 7-3 15-12 15Z`, f);

const LECHE = "M12 5h56l-4 8c6 20 8 42 4 66H12C8 55 10 33 16 13Z";

export const DIBUJOS: Record<DibujoKey, readonly Trazo[]> = {
  huevo: [
    huevo(17, "#E09A62"),
    huevo(63, "#E09A62"),
    huevo(40, "#F0BE93"),
    L("M34 40c1-4 2-6 4-8", "#FFFFFF", 3),
    P("M3 53l10 5 9-7 9 7 9-7 9 7 9-7 9 7 10-5-6 25H9Z", "#A39A92"),
  ],
  gaseosa: [
    P("M32 6h16v13c0 8 10 10 10 24v29a7 7 0 0 1-7 7H29a7 7 0 0 1-7-7V43c0-14 10-16 10-24Z", "#8C2F14"),
    P("M22 44h36v19H22Z", "#FFFFFF"),
    M("M23 58c10-11 22 4 34-7v11H23Z", "#C4231C"),
    P("M30 2h20v8H30Z", "#F5B301"),
    L("M29 38c1-6 4-9 6-13", "#FFFFFF", 3),
  ],
  pan: [
    P("M26 50c0-16 13-23 27-22s25 10 24 25c-1 9-7 13-13 13Z", "#BD6B22"),
    L("M50 36l5 9M61 38l4 9", "#F9D9A4", 4),
    P("M3 64c0-16 12-23 27-23s27 7 27 23c0 9-5 15-12 15H15C8 79 3 73 3 64Z", "#DB8E3D"),
    L("M18 51l5 11M30 48l5 12M42 50l4 10", "#F9E2B8", 4.5),
  ],
  arroz: [
    P("M20 3h40l-6 14c12 6 17 20 17 40 0 14-3 22-9 22H18c-6 0-9-8-9-22 0-20 5-34 17-40Z", "#FFFFFF"),
    L("M26 17h28", "#C4231C", 5),
    P("M40 33c13 0 20 6 20 16s-7 16-20 16-20-6-20-16 7-16 20-16Z", "#10767A"),
    L("M31 52l4-7M39 56l4-8M47 50l3-7", "#FFFFFF", 4),
  ],
  leche: [
    P(LECHE, "#FFFFFF"),
    M("M12 53c11-11 22 6 34-4 8-7 15-4 22 0 1 10 1 20-1 28H13c-1-8-1-16-1-24Z", "#3C8FD9"),
    L("M17 13h46", INK, 2.6),
    L(LECHE, INK, 2.6),
    P("M40 22c6 8 9 12 9 17a9 9 0 0 1-18 0c0-5 3-9 9-17Z", "#8CCBF5"),
  ],
  // El prototipo lo llama "papas": es el dibujo de cualquier paquete de mecato.
  paquete: [
    P("M14 4l6 4 7-4 6 4 7-4 7 4 6-4 7 4 6-4-4 37 4 38H14l4-38Z", "#F5B301"),
    P("M40 24c12 0 19 7 19 16s-7 16-19 16-19-7-19-16 7-16 19-16Z", "#FFEFB8"),
    L("M29 34c7 4 15 4 22 0M27 42c9 4 17 4 26 0M31 49c6 3 12 3 18 0", "#B86800", 2.8),
    L("M18 69h44", "#C4231C", 6),
  ],
  panela: [
    P("M6 55c0-6 15-11 34-11s34 5 34 11v13c0 6-15 11-34 11S6 74 6 68Z", "#8F4717"),
    P("M40 44c19 0 34 5 34 11s-15 10-34 10S6 61 6 55s15-11 34-11Z", "#B96A2B"),
    P("M12 33c0-5 12-10 28-10s28 5 28 10v12c0 6-12 10-28 10s-28-4-28-10Z", "#8F4717"),
    P("M40 23c16 0 28 5 28 10s-12 10-28 10-28-5-28-10 12-10 28-10Z", "#C97A35"),
    L("M27 32c5-3 12-4 18-3", "#F0BE93", 3),
  ],
  cafe: [
    P("M17 13h46l5 66H12Z", "#4A2614"),
    P("M17 13l3-10h40l3 10Z", "#6E3D22"),
    P("M15 34h50l2 28H13Z", "#F5B301"),
    P("M40 38c8 0 12 4 12 10s-4 10-12 10-12-4-12-10 4-10 12-10Z", "#4A2614"),
    L("M34 54c9-3 3-9 12-13", "#F5B301", 3),
  ],
  jabon: [
    P("M4 52h56v27H4Z", "#3C8FD9"),
    P("M4 52l13-15h59L60 52Z", "#A6D8F8"),
    P("M60 52l16-15v26L60 79Z", "#25689F"),
    L("M15 66h34", "#FFFFFF", 5),
    P("M57 13a8 8 0 1 1 0 16a8 8 0 1 1 0-16Z", "#FFFFFF"),
    P("M39 20a5 5 0 1 1 0 10a5 5 0 1 1 0-10Z", "#FFFFFF"),
  ],
};

export const tieneDibujo = (iconKey: string | null | undefined): iconKey is DibujoKey =>
  !!iconKey && Object.prototype.hasOwnProperty.call(DIBUJOS, iconKey);

const trazos = (lista: readonly Trazo[]) =>
  lista.map((t, i) => (
    <path key={i} d={t.d} fill={t.f} stroke={t.s} strokeWidth={t.w} strokeLinecap="round" strokeLinejoin="round" />
  ));

/**
 * Su dibujo si tiene; si no, un empaque: la forma elegida o la que sugiere el nombre, con el color de ese producto.
 * Decorativo: el nombre accesible lo pone el botón que lo contiene.
 */
export function DibujoProducto({
  iconKey,
  nombre,
  id,
  size = 82,
  sinEtiqueta = false,
}: {
  iconKey: string | null;
  nombre: string;
  id?: string;
  size?: number;
  sinEtiqueta?: boolean;
}) {
  return (
    <span aria-hidden="true" className="relative block" style={{ width: size, height: size }}>
      {tieneDibujo(iconKey) ? (
        <svg viewBox="0 0 80 80" width={size} height={size} className="block">
          {trazos(DIBUJOS[iconKey])}
        </svg>
      ) : (
        <EmpaqueSvg
          forma={esForma(iconKey) ? iconKey : formaPorNombre(nombre)}
          color={colorEmpaque(id ?? nombre)}
          nombre={sinEtiqueta ? "" : nombre}
          size={size}
        />
      )}
    </span>
  );
}
