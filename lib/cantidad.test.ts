import { describe, expect, it } from "vitest";
import { cantidadDesdeGramos, cantidadValida, leerCantidad, numeroTienda, textoCantidadDe, preguntaPrecio } from "./cantidad";

describe("cantidades por peso", () => {
  it("la libra es de 500 g y el kilo de 1000 g", () => {
    expect(cantidadDesdeGramos(250, "LIBRA")).toBe(0.5);
    expect(cantidadDesdeGramos(250, "KILO")).toBe(0.25);
    expect(cantidadDesdeGramos(333, "LIBRA")).toBe(0.666);
    expect(cantidadDesdeGramos(1, "KILO")).toBe(0.001);
    expect(cantidadDesdeGramos(0, "LIBRA")).toBeNull();
    expect(cantidadDesdeGramos(60_000_000, "LIBRA")).toBeNull();
  });
  it("lee lo escrito con coma o punto, máximo 3 decimales", () => {
    expect(["1,5", "1.5", ",25", "2", "3,"].map(leerCantidad)).toEqual([1.5, 1.5, 0.25, 2, 3]);
    expect(["", "0", "1,2345", "abc", "-1", "1.000,5", "100001"].map(leerCantidad)).toEqual([null, null, null, null, null, null, null]);
  });
  it("solo acepta cantidades que la venta acepta", () => {
    expect([1, 0.001, 100_000].every(cantidadValida)).toBe(true);
    expect([0, -1, 0.0001, 100_001, NaN, "1"].some(cantidadValida)).toBe(false);
  });
  it("se lee como se dice en la tienda", () => {
    expect([0.25, 0.5, 0.75, 1, 1.5, 2.3].map(numeroTienda)).toEqual(["¼", "½", "¾", "1", "1½", "2,3"]);
    expect([textoCantidadDe("LIBRA", 0.5), textoCantidadDe("LIBRA", 1), textoCantidadDe("LIBRA", 0.6), textoCantidadDe("KILO", 2.5), textoCantidadDe("UNIDAD", 12)]).toEqual([
      "½ libra",
      "1 libra",
      "0,6 libras",
      "2½ kilos",
      "12",
    ]);
  });
});

describe("preguntaPrecio", () => {
  it("dice la unidad en el rótulo", () => {
    expect(preguntaPrecio("LIBRA")).toBe("¿A cómo la libra?");
    expect(preguntaPrecio("KILO")).toBe("¿A cómo el kilo?");
    expect(preguntaPrecio("UNIDAD")).toBe("¿A cómo la unidad?");
  });
});
