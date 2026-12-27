// Billetes y monedas: formas propias con el valor escrito (no imitan los reales). PURO.
export const TEXTO_CLARO = "#FFFFFF";
export const TEXTO_OSCURO = "#12182B";

export const BILLETES = [
  { valor: 2000, color: "#2B5AA0" },
  { valor: 5000, color: "#7A5230" },
  { valor: 10000, color: "#B3261E" },
  { valor: 20000, color: "#AD4A0B" },
  { valor: 50000, color: "#6B3FA0" },
  { valor: 100000, color: "#125C31" },
] as const;

export const MONEDAS = [
  { valor: 1000, color: "#E3C27A" },
  { valor: 500, color: "#E3C27A" },
  { valor: 200, color: "#D5DAE0" },
  { valor: 100, color: "#D5DAE0" },
  { valor: 50, color: "#D5DAE0" },
] as const;

export const colorBillete = (valor: number): string | undefined => BILLETES.find((b) => b.valor === valor)?.color;
export const colorMoneda = (valor: number): string | undefined => MONEDAS.find((m) => m.valor === valor)?.color;
