import { describe, expect, it } from "vitest";
import { cuandoFue, diaDe, diaValido, lineaDe, medioValido, mediosDe, periodoValido, rangoDe, resumenDe, rutaVentas } from "./historial";

// 26 dic 2026, 11:30 p. m. en Bogotá = 27 dic 04:30 UTC.
const AHORA = new Date("2026-12-27T04:30:00Z");

describe("rango de cada filtro, en hora de Bogotá", () => {
  it("hoy y ayer no usan la fecha UTC", () => {
    expect(rangoDe("hoy", AHORA)).toEqual({ desde: "2026-12-26", hasta: "2026-12-26" });
    expect(rangoDe("ayer", AHORA)).toEqual({ desde: "2026-12-25", hasta: "2026-12-25" });
  });
  it("7 días incluye hoy; todo no pone fechas", () => {
    expect(rangoDe("semana", AHORA)).toEqual({ desde: "2026-12-20", hasta: "2026-12-26" });
    expect(rangoDe("todo", AHORA)).toEqual({});
  });
  it("arma la ruta con medio y cursor", () => {
    expect(rutaVentas("todo", "", null, AHORA)).toBe("/api/ventas");
    expect(rutaVentas("ayer", "fiado", "abc", AHORA)).toBe("/api/ventas?desde=2026-12-25&hasta=2026-12-25&medio=fiado&cursor=abc");
  });
  it("lo que no se reconoce cae en Hoy y en todos los medios", () => {
    expect(periodoValido("x")).toBe("hoy");
    expect(medioValido("x")).toBe("");
  });
});

describe("cómo se muestra una venta", () => {
  it("cada medio lleva su palabra", () => {
    expect(mediosDe({ cash: "5000", transfer: "2000", transferMethod: "NEQUI", credit: "10000" }).map((m) => m.palabra)).toEqual(["Efectivo", "Nequi", "Fiado"]);
    expect(mediosDe({ cash: "0", transfer: "2000", transferMethod: null, credit: "0" })[0].palabra).toBe("Transferencia");
  });
  it("resume los productos", () => {
    expect(resumenDe([], 0)).toBe("Por valor");
    expect(resumenDe(["Arroz", "Huevo"], 2)).toBe("Arroz, Huevo");
    expect(resumenDe(["Arroz", "Huevo", "Pan"], 5)).toBe("Arroz, Huevo, Pan y 2 más");
  });
  it("dice hoy, ayer o la fecha según Bogotá", () => {
    expect(diaDe("2026-12-26T06:00:00Z", AHORA)).toBe("Hoy");
    expect(diaDe("2026-12-26T04:00:00Z", AHORA)).toBe("Ayer");
    expect(diaDe("2026-12-12T15:00:00Z", AHORA)).toMatch(/^12 (de )?dic$/);
    expect(cuandoFue("2026-12-26T20:45:00Z", AHORA)).toMatch(/^hoy 3:45/);
  });
  it("escribe las líneas por unidad y por peso", () => {
    expect(lineaDe({ name: "Huevo", unit: "UNIDAD", quantity: "2", unitPrice: "700" })).toBe("2 × Huevo a $700");
    expect(lineaDe({ name: "Queso", unit: "LIBRA", quantity: "0.5", unitPrice: "7000" })).toContain("de Queso a $7.000 la libra");
  });
});

describe("un día en particular", () => {
  it("solo acepta una fecha que exista", () => {
    expect([diaValido("2026-12-31"), diaValido("2026-02-30"), diaValido("ayer"), diaValido(undefined)]).toEqual(["2026-12-31", null, null, null]);
  });
  it("pide las ventas de ese día, sin importar el período elegido", () => {
    expect(rutaVentas("todo", "", null, new Date(), "2026-12-24")).toBe("/api/ventas?desde=2026-12-24&hasta=2026-12-24");
  });
});
