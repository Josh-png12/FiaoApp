// Teclas de la calculadora y del teclado de cantidad. PURO: el valor es un entero (pesos o unidades).
export const TECLAS = ["7", "8", "9", "4", "5", "6", "1", "2", "3", "000", "0", "Borrar"] as const;
export type Tecla = (typeof TECLAS)[number];

/** El valor después de tocar una tecla. Lo que pasaría del tope se ignora. */
export function pulsar(valor: number, tecla: Tecla, tope: number): number {
  if (tecla === "Borrar") return Math.floor(valor / 10);
  const siguiente = Number(`${valor}${tecla}`);
  return siguiente <= tope ? siguiente : valor;
}
