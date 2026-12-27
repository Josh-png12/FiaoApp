import { describe, expect, it } from "vitest";
import { BILLETES, MONEDAS, TEXTO_CLARO, TEXTO_OSCURO } from "./billetes";

// Contraste WCAG 2.x. AA para texto normal: 4,5.
const luminancia = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: string, b: string) => {
  const [hi, lo] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("contraste de billetes y monedas (AA)", () => {
  it.each(BILLETES.map((b) => [b.valor, b.color]))("billete %i", (_v, color) => {
    expect(contraste(color as string, TEXTO_CLARO)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(MONEDAS.map((m) => [m.valor, m.color]))("moneda %i", (_v, color) => {
    expect(contraste(color as string, TEXTO_OSCURO)).toBeGreaterThanOrEqual(4.5);
  });
});
