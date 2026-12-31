import { describe, expect, it } from "vitest";
import { altoBarra, barrasVisibles, fraseDelPeriodo, horaCorta, nombrePunto, porcentaje, rotuloBarra, tituloPeriodo, type DatosDeFrase } from "./frase";

const HOY = "2026-12-31"; // jueves
const punto = (clave: string, ventas = 1, vendido = "1000.00") => ({ clave, ventas, vendido, entro: vendido, fiado: "0.00", futuro: false });
const datos = (o: Partial<DatosDeFrase> = {}): DatosDeFrase => ({
  periodo: "semana", atras: 0, desde: "2026-12-28", hasta: "2027-01-03", vendido: "840000.00", ventas: 90,
  anterior: null, mejorDia: null, mejorHora: null, serie: [punto("2026-12-28"), punto("2026-12-29")], ...o,
});
const antes = (vendido: string) => ({ desde: "2026-12-21", vendido, ventas: 80 });

describe("fraseDelPeriodo", () => {
  it("la frase completa", () => {
    expect(fraseDelPeriodo(datos({ anterior: antes("780000.00"), mejorDia: { clave: "2026-12-26", vendido: "1.00" } }), HOY)).toBe(
      "Esta semana vendiste $840.000, $60.000 más que la pasada a esta misma hora. Tu mejor día fue el sábado."
    );
  });
  it("menos, igual, y sin con qué comparar", () => {
    expect(fraseDelPeriodo(datos({ anterior: antes("900000.00") }), HOY)).toBe(
      "Esta semana vendiste $840.000, $60.000 menos que la pasada a esta misma hora."
    );
    expect(fraseDelPeriodo(datos({ anterior: antes("840000.00") }), HOY)).toContain(", lo mismo que la pasada a esta misma hora.");
    expect(fraseDelPeriodo(datos(), HOY)).toBe("Esta semana vendiste $840.000.");
  });
  it("sin ventas no habla de plata ni de mejores días", () => {
    expect(fraseDelPeriodo(datos({ ventas: 0, anterior: antes("5000.00") }), HOY)).toBe("Esta semana todavía no has anotado ventas.");
    expect(fraseDelPeriodo(datos({ periodo: "dia", atras: 1, desde: "2026-12-30", ventas: 0 }), HOY)).toBe("Ayer no anotaste ventas.");
  });
  it("con un solo día de ventas no hay mejor día", () => {
    expect(fraseDelPeriodo(datos({ serie: [punto("2026-12-28")], mejorDia: { clave: "2026-12-28", vendido: "1" } }), HOY)).toBe(
      "Esta semana vendiste $840.000."
    );
  });
  it("si el mejor es hoy, lo dice en presente", () => {
    expect(fraseDelPeriodo(datos({ mejorDia: { clave: HOY, vendido: "1" } }), HOY)).toContain("Tu mejor día va siendo hoy.");
  });
  it("por día habla de la mejor hora y compara con el mismo día de la semana pasada", () => {
    const d = datos({ periodo: "dia", desde: HOY, hasta: HOY, anterior: antes("800000.00"), mejorHora: { hora: 18, vendido: "1" }, serie: [punto("8"), punto("18")] });
    expect(fraseDelPeriodo(d, HOY)).toBe(
      "Hoy vendiste $840.000, $40.000 más que el jueves pasado a esta hora. Tu mejor hora fue a las 6 p. m."
    );
    expect(fraseDelPeriodo({ ...d, mejorHora: { hora: 13, vendido: "1" } }, HOY)).toContain("fue a la 1 p. m.");
  });
  it("períodos viejos se nombran con su fecha, y con el año si no es este", () => {
    expect(fraseDelPeriodo(datos({ atras: 1, anterior: antes("1.00") }), HOY)).toMatch(/^La semana pasada vendiste .* que la semana anterior\./);
    expect(fraseDelPeriodo(datos({ atras: 3, desde: "2026-12-07", hasta: "2026-12-13" }), HOY)).toBe("Del 7 al 13 de diciembre vendiste $840.000.");
    expect(fraseDelPeriodo(datos({ atras: 5, desde: "2026-11-30", hasta: "2026-12-06" }), HOY)).toMatch(/^Del 30 de noviembre al 6 de diciembre/);
    expect(fraseDelPeriodo(datos({ periodo: "mes", atras: 2, desde: "2026-10-01", hasta: "2026-10-31" }), HOY)).toBe("En octubre vendiste $840.000.");
    expect(fraseDelPeriodo(datos({ periodo: "mes", atras: 12, desde: "2025-12-01", hasta: "2025-12-31" }), HOY)).toBe("En diciembre de 2025 vendiste $840.000.");
    expect(fraseDelPeriodo(datos({ periodo: "dia", atras: 3, desde: "2026-12-28", hasta: "2026-12-28" }), HOY)).toBe(
      "El lunes 28 de diciembre vendiste $840.000."
    );
  });
  it("el mejor día del mes lleva el número", () => {
    const d = datos({ periodo: "mes", desde: "2026-12-01", hasta: "2026-12-31", mejorDia: { clave: "2026-12-12", vendido: "1" } });
    expect(fraseDelPeriodo(d, HOY)).toContain("Tu mejor día fue el sábado 12.");
  });
});

describe("rótulos y barras", () => {
  it("títulos entre las flechas", () => {
    expect(tituloPeriodo({ periodo: "semana", atras: 0, desde: "2026-12-28", hasta: "2027-01-03" })).toBe("28 dic – 3 ene");
    expect(tituloPeriodo({ periodo: "mes", atras: 0, desde: "2026-12-01", hasta: "2026-12-31" })).toBe("Diciembre 2026");
    expect(tituloPeriodo({ periodo: "dia", atras: 0, desde: HOY, hasta: HOY })).toBe("Hoy, 31 dic");
    expect(tituloPeriodo({ periodo: "dia", atras: 2, desde: "2026-12-29", hasta: "2026-12-29" })).toBe("Martes 29 dic");
  });
  it("rótulos, nombres y horas", () => {
    expect([rotuloBarra("semana", "2026-12-28"), rotuloBarra("mes", "2026-12-08"), rotuloBarra("dia", "0"), rotuloBarra("dia", "12")]).toEqual(["Lu", "8", "12a", "12p"]);
    expect([nombrePunto("semana", HOY), nombrePunto("dia", "13"), nombrePunto("dia", "9")]).toEqual(["Jueves 31 de diciembre", "A la 1 p. m.", "A las 9 a. m."]);
    expect(horaCorta(0)).toBe("12 a. m.");
  });
  it("en un día se dibuja de 6 a. m. a 8 p. m., y más si vendió fuera de eso", () => {
    const dia = Array.from({ length: 24 }, (_, h) => punto(String(h), 0, "0.00"));
    expect(barrasVisibles("dia", dia).map((p) => p.clave)).toEqual(Array.from({ length: 15 }, (_, i) => String(i + 6)));
    dia[4] = punto("4");
    dia[22] = punto("22");
    expect([barrasVisibles("dia", dia)[0].clave, barrasVisibles("dia", dia).at(-1)!.clave]).toEqual(["4", "22"]);
  });
  it("altos y porcentajes", () => {
    expect([altoBarra("0.00", 100), altoBarra("1.00", 1000), altoBarra("500.00", 1000)]).toEqual([0, 4, 50]);
    expect([porcentaje("1", "3"), porcentaje("0", "0")]).toEqual([33, 0]);
  });
});
