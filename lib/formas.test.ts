import { describe, expect, it } from "vitest";
import { ICON_KEYS } from "@/lib/icons";
import { productCreateSchema } from "@/lib/validators/product";
import { FORMAS, PALETA, colorEmpaque, etiquetaEmpaque, formaPorNombre } from "./formas";

describe("forma por el nombre", () => {
  it.each([
    ["Arroz Diana 500g", "bolsa"],
    ["AZÚCAR", "bolsa"],
    ["Gaseosa 1.5", "botella"],
    ["Aceite", "botella"],
    ["Atún en lata", "lata"],
    ["Fósforos", "caja"],
    ["Salsa de tomate", "frasco"],
    ["Papas", "empaque"],
    ["Papa", "suelto"],
    ["Galletas Festival", "empaque"],
    ["Jabones", "barra"],
    ["Papel higiénico", "rollo"],
    ["Huevos", "suelto"],
    ["Limones", "suelto"],
    ["Martillo", "herramienta"],
    ["Destornilladores", "herramienta"],
  ])("%s → %s", (nombre, forma) => {
    expect(formaPorNombre(nombre)).toBe(forma);
  });
  it("lo que no reconoce es una caja", () => {
    expect(formaPorNombre("Xilófono")).toBe("caja");
    expect(formaPorNombre("")).toBe("caja");
  });
  it("son diez formas", () => {
    expect(FORMAS).toHaveLength(10);
  });
});

describe("etiqueta del empaque", () => {
  it.each([
    ["Arroz Diana", "Arroz"],
    ["Chocolate", "Chocolate"],
    ["Destornillador de estrella", "DE"],
    ["Desodorante Rexona", "DR"],
    ["  ", ""],
  ])("%s → %s", (nombre, etiqueta) => {
    expect(etiquetaEmpaque(nombre)).toBe(etiqueta);
  });
});

/** Contraste WCAG entre dos colores #RRGGBB. */
function contraste(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

describe("color del empaque", () => {
  it("siempre el mismo para el mismo producto", () => {
    expect(colorEmpaque("abc123")).toBe(colorEmpaque("abc123"));
    expect(new Set(Array.from({ length: 60 }, (_, i) => colorEmpaque(`cm${i}x`))).size).toBeGreaterThan(3);
  });
  it.each(PALETA)("%s: contraste con texto blanco y con la pared, y no es el amarillo", (color) => {
    expect(contraste(color, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contraste(color, "#8ED6CB")).toBeGreaterThanOrEqual(3);
    expect(color).not.toBe("#EDFF3A");
  });
});

describe("claves que acepta la API", () => {
  const base = { clientId: "0f8b0f7e-1c2d-4e3f-8a9b-0c1d2e3f4a5b", name: "Arroz", salePrice: "500", unit: "UNIDAD" };
  it("los 9 dibujos y las 10 formas, y nada más", () => {
    expect(ICON_KEYS).toHaveLength(19);
    expect(new Set(ICON_KEYS).size).toBe(19);
    for (const iconKey of ICON_KEYS) expect(productCreateSchema.safeParse({ ...base, iconKey }).success).toBe(true);
    for (const iconKey of ["azucar", "unicornio"]) expect(productCreateSchema.safeParse({ ...base, iconKey }).success).toBe(false);
  });
});
