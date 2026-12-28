import { describe, expect, it } from "vitest";
import { queVaAPasar } from "./anulacion-venta";

const base = { cash: "0", transfer: "0", transferMethod: null, credit: "0", customer: null };

describe("qué va a pasar al anular", () => {
  it("dice cuánto devolver por cada medio y quién deja de deber", () => {
    expect(queVaAPasar({ cash: "5000", transfer: "2000", transferMethod: "NEQUI", credit: "10000", customer: { name: "Marta" } }, [])).toEqual([
      "Devuelve $5.000 en efectivo",
      "Devuelve $2.000 por Nequi",
      "Marta deja de deber $10.000",
    ]);
  });
  it("solo habla del estante si algo lleva inventario", () => {
    expect(queVaAPasar({ ...base, cash: "2800" }, [])).toHaveLength(1);
    expect(queVaAPasar(base, [{ name: "Huevo", unit: "UNIDAD", quantity: "4" }])).toEqual(["Vuelven al estante: 4 × Huevo"]);
  });
});
