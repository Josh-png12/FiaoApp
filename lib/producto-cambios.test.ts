import { describe, expect, it } from "vitest";
import { cambiosDe, formularioDe } from "./producto-cambios";
import { productPatchSchema } from "./validators/product";

const queso = { name: "Queso", salePrice: "7000.00", unit: "LIBRA" as const, iconKey: null, unitCost: "321.50" };

describe("editar un producto", () => {
  it("sin tocar nada no se envía nada", () => {
    expect(cambiosDe(queso, formularioDe(queso))).toEqual({});
  });
  it("cambiar la unidad no reenvía precio ni costo, y la API lo acepta", () => {
    const patch = cambiosDe(queso, { ...formularioDe(queso), unidad: "UNIDAD" });
    expect(patch).toEqual({ unit: "UNIDAD" });
    expect(productPatchSchema.safeParse(patch).success).toBe(true);
  });
  it("precio nuevo en pesos; borrar el costo lo manda en null", () => {
    const patch = cambiosDe(queso, { ...formularioDe(queso), precio: "7500", costo: "" });
    expect(patch).toEqual({ salePrice: "7500", unitCost: null });
    expect(productPatchSchema.safeParse(patch).success).toBe(true);
  });
});
