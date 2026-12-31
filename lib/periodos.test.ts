import { describe, expect, it } from "vitest";
import { diaDeLaSemana, diasEntre, rangoDePeriodo, sumarDias } from "./periodos";

const bogota = (s: string) => new Date(`${s}-05:00`);
const iso = (d: Date) => d.toISOString();

describe("días y semanas", () => {
  it("la semana empieza el lunes", () => {
    expect(diaDeLaSemana("2026-12-28")).toBe(0); // lunes
    expect(diaDeLaSemana("2027-01-03")).toBe(6); // domingo
  });
  it("suma días a través de mes y año", () => {
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
    expect(diasEntre("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
});

describe("rangoDePeriodo", () => {
  it("el día va de medianoche a medianoche de Bogotá, no de UTC", () => {
    // 11:30 p. m. del 30 en Bogotá ya es 31 en UTC.
    const r = rangoDePeriodo("dia", 0, bogota("2026-12-30T23:30:00"));
    expect([r.desde, iso(r.gte), iso(r.lt)]).toEqual(["2026-12-30", "2026-12-30T05:00:00.000Z", "2026-12-31T05:00:00.000Z"]);
    expect(rangoDePeriodo("dia", 0, bogota("2026-12-31T00:00:00")).desde).toBe("2026-12-31");
  });

  it("el día se compara con el mismo día de la semana pasada hasta la misma hora", () => {
    const r = rangoDePeriodo("dia", 0, bogota("2026-12-30T15:00:00"));
    expect([r.anterior.desde, iso(r.anterior.gte), iso(r.anterior.lt)]).toEqual([
      "2026-12-23",
      iso(bogota("2026-12-23T00:00:00")),
      iso(bogota("2026-12-23T15:00:00")),
    ]);
  });

  it("la semana en curso se compara con la pasada hasta el mismo día y hora, cruzando el año", () => {
    const r = rangoDePeriodo("semana", 0, bogota("2027-01-02T10:00:00")); // sábado
    expect([r.desde, r.hasta]).toEqual(["2026-12-28", "2027-01-03"]);
    expect([r.anterior.desde, r.anterior.hasta, iso(r.anterior.lt)]).toEqual(["2026-12-21", "2026-12-26", iso(bogota("2026-12-26T10:00:00"))]);
  });

  it("el lunes a las 00:00 empieza una semana nueva", () => {
    expect(rangoDePeriodo("semana", 0, bogota("2027-01-03T23:59:59")).desde).toBe("2026-12-28");
    const lunes = rangoDePeriodo("semana", 0, bogota("2027-01-04T00:00:00"));
    expect(lunes.desde).toBe("2027-01-04");
    expect(iso(lunes.anterior.lt)).toBe(iso(lunes.anterior.gte)); // todavía no hay nada que comparar
  });

  it("una semana terminada se compara con la anterior completa", () => {
    const r = rangoDePeriodo("semana", 1, bogota("2026-12-31T10:00:00"));
    expect([r.desde, r.hasta, r.actual]).toEqual(["2026-12-21", "2026-12-27", false]);
    expect([r.anterior.desde, r.anterior.hasta, iso(r.anterior.lt)]).toEqual(["2026-12-14", "2026-12-20", iso(r.gte)]);
  });

  it("el mes cruza el año", () => {
    const r = rangoDePeriodo("mes", 0, bogota("2027-01-15T12:00:00"));
    expect([r.desde, r.hasta, r.anterior.desde]).toEqual(["2027-01-01", "2027-01-31", "2026-12-01"]);
    expect(iso(r.anterior.lt)).toBe(iso(bogota("2026-12-15T12:00:00")));
    expect(rangoDePeriodo("mes", 1, bogota("2027-01-15T12:00:00")).desde).toBe("2026-12-01");
  });

  it("si el mes pasado es más corto, se compara con todo ese mes y no se mete en este", () => {
    const r = rangoDePeriodo("mes", 0, bogota("2026-03-30T12:00:00"));
    expect([r.anterior.desde, r.anterior.hasta, iso(r.anterior.lt)]).toEqual(["2026-02-01", "2026-02-28", iso(r.gte)]);
  });
});
