import { describe, expect, it } from "vitest";
import { mensajeUnidad, preguntaStock, textoExistencias } from "./productos-texto";

describe("textos de Mis productos", () => {
  it("existencias", () => {
    expect(textoExistencias("24", "UNIDAD")).toBe("Quedan 24");
    expect(textoExistencias(null, "UNIDAD")).toBe("Sin inventario");
    expect(textoExistencias("0", "UNIDAD")).toBe("Quedan 0");
    expect(textoExistencias("-3", "UNIDAD")).toBe("Vendiste 3 de más");
    expect(textoExistencias("0", "LIBRA")).toBe("Quedan 0 libras");
  });
  it("la unidad bloqueada se explica con las dos", () => {
    expect(mensajeUnidad("LIBRA", "UNIDAD")).toBe(
      "Este producto ya tiene ventas o entradas por libra. Crea uno nuevo para venderlo por unidad"
    );
  });
  it("pregunta distinto la primera vez", () => {
    expect(preguntaStock(null)).toBe("¿Cuánto tienes ahora?");
    expect(preguntaStock("0")).toBe("¿Cuánto llegó?");
  });
});
