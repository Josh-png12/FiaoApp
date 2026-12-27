import { describe, expect, it } from "vitest";
import { TECLAS, pulsar, type Tecla } from "./teclado";

const escribir = (teclas: Tecla[], tope = 20_000_000) => teclas.reduce((v, t) => pulsar(v, t, tope), 0);

describe("teclado de la calculadora", () => {
  it("7-8-9 va arriba", () => expect(TECLAS.slice(0, 3)).toEqual(["7", "8", "9"]));
  it("escribe, agrega miles y borra", () => {
    expect(escribir(["8", "000", "5", "0", "0"])).toBe(8000500);
    expect(escribir(["8", "5", "Borrar"])).toBe(8);
    expect(escribir(["0", "000", "Borrar"])).toBe(0);
  });
  it("no pasa del tope", () => {
    expect(escribir(["2", "000", "000", "0", "0"])).toBe(20_000_000);
    expect(escribir(["9", "9", "9"], 99)).toBe(99);
  });
});
