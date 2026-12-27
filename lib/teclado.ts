// Teclas de la calculadora y del teclado de cantidad. PURO: el valor es un entero (pesos o unidades).
export const TECLAS = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "000", "0", "Borrar"] as const;
export type Tecla = (typeof TECLAS)[number];

/** El valor después de tocar una tecla. Lo que pasaría del tope se ignora. */
export function pulsar(valor: number, tecla: Tecla, tope: number): number {
  if (tecla === "Borrar") return Math.floor(valor / 10);
  const siguiente = Number(`${valor}${tecla}`);
  return siguiente <= tope ? siguiente : valor;
}

/** La tecla de la pantalla que corresponde a una del teclado físico, o null. Enter no cuenta: nunca cobra solo. */
export function teclaDeTeclado(key: string): Tecla | null {
  if (key === "Backspace") return "Borrar";
  return /^[0-9]$/.test(key) ? (key as Tecla) : null;
}
