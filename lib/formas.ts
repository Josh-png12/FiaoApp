// =====================================================================
// lib/formas.ts — Empaques genéricos: una tienda vende de todo, así que en vez de un dibujo por producto hay diez
// FORMAS. PURO: qué forma, qué color y qué dice la etiqueta.
// =====================================================================
import { plegar } from "@/lib/search";

export const FORMAS = ["bolsa", "botella", "lata", "caja", "frasco", "empaque", "barra", "rollo", "suelto", "herramienta"] as const;
export type Forma = (typeof FORMAS)[number];

export const NOMBRES_FORMA: Record<Forma, string> = {
  bolsa: "Bolsa",
  botella: "Botella",
  lata: "Lata",
  caja: "Caja",
  frasco: "Frasco",
  empaque: "Paquete",
  barra: "Barra",
  rollo: "Rollo",
  suelto: "Suelto",
  herramienta: "Herramienta",
};

// Palabras sin tildes (ñ = n) y en singular, salvo las que cambian de forma en plural ("papas" de paquete).
const PALABRAS: Record<Forma, string> = {
  bolsa: "bolsa arroz azucar sal harina frijol lenteja pasta espagueti maiz avena leche detergente concentrado cemento yeso abono carbon hielo",
  botella: "botella gaseosa agua aceite jugo cerveza ron aguardiente vino vinagre limpido cloro blanqueador champu shampoo suavizante alcohol thinner varsol refresco malta yogur kumis",
  lata: "lata atun sardina pintura betun lechera cerveza",
  caja: "caja fosforo te caldo crema cigarrillo color crayola tiza puntilla grapa chinche curita toalla maizena gelatina aspirina",
  frasco: "frasco salsa mayonesa mostaza mermelada compota pegante colbon perfume esmalte gel vaselina miel arequipe",
  empaque: "paquete papas chitos galleta chicharron mecato dulce bombombum chocolatina ponque panal pilas sobre",
  barra: "barra jabon chocolate panela mantequilla margarina queso bocadillo salchichon mortadela silicona plastilina",
  rollo: "rollo papel cinta cable alambre manguera servilleta cuerda pita lana hilo bolsas",
  suelto: "suelto huevo pan tomate cebolla papa platano yuca limon naranja banano mango aguacate zanahoria arepa empanada bombon chicle mandarina pimenton ajo cilantro pollo carne pescado salchicha chorizo cuaderno lapiz lapicero borrador vela escoba trapero balde",
  herramienta: "herramienta martillo destornillador llave alicate serrucho segueta brocha rodillo pala pica machete taladro metro nivel tijeras cuchillo bisturi flexometro",
};

const DICCIONARIO = new Map<string, Forma>();
for (const forma of FORMAS) {
  for (const palabra of PALABRAS[forma].split(" ")) if (!DICCIONARIO.has(palabra)) DICCIONARIO.set(palabra, forma);
}

const palabras = (nombre: string) => plegar(nombre).split(/[^a-z0-9]+/).filter(Boolean);

/** La primera palabra del nombre que se reconozca decide; si ninguna, "caja". */
export function formaPorNombre(nombre: string): Forma {
  for (const p of palabras(nombre)) {
    const forma = DICCIONARIO.get(p) ?? DICCIONARIO.get(p.replace(/s$/, "")) ?? DICCIONARIO.get(p.replace(/es$/, ""));
    if (forma) return forma;
  }
  return "caja";
}

export const esForma = (clave: string | null | undefined): clave is Forma => !!clave && (FORMAS as readonly string[]).includes(clave);

/** Colores de empaque: oscuros (se ven sobre la pared y aguantan texto blanco) y sin el amarillo de la acción. */
export const PALETA = ["#1F5C99", "#7A3E9D", "#A63A1E", "#0F6B4F", "#85500A", "#A3245F", "#3D4A63"] as const;

/** El mismo producto siempre sale del mismo color. */
export function colorEmpaque(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETA[h % PALETA.length];
}

/** Lo que cabe legible en la etiqueta. */
export const MAX_ETIQUETA = 9;
const RELLENO = new Set(["de", "del", "la", "el", "los", "las", "con", "para", "y", "en", "x"]);

/** La primera palabra si cabe entera; si no, las iniciales. Nunca se parte una palabra. */
export function etiquetaEmpaque(nombre: string): string {
  const partes = nombre.trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (partes.length === 0) return "";
  if (partes[0].length <= MAX_ETIQUETA) return partes[0];
  return partes
    .filter((p) => !RELLENO.has(plegar(p)))
    .slice(0, 3)
    .map((p) => p[0].toUpperCase())
    .join("");
}
