import { describe, expect, it } from "vitest";
import { PIN_FORMAT_MESSAGE, PIN_WEAK_MESSAGE, isTrivialPin, validatePin } from "./pin-policy";

describe("validatePin: formato", () => {
  it.each(["", "123", "1234567", "12a4", "12 34", "٣٤٥٦"])("rechaza %j por formato", (pin) => {
    expect(validatePin(pin)).toEqual({ ok: false, problem: "FORMAT", message: PIN_FORMAT_MESSAGE });
  });
});

describe("validatePin: PIN triviales", () => {
  const weak = [
    "0000", "1111", "7777", "999999", "00000", // todos iguales
    "1234", "4321", "2345", "7890", "9012", "3210", "12345", "54321", "123456", "654321", "345678", // secuencias
    "1212", "4545", "123123", "121212", "456456", "0101", // bloques repetidos
    "2580", "0852", // columna del teclado
    "1950", "1990", "2000", "2024", "2025", "2026", "2030", // años
    "1004", "6969", "112233", "159753", // lista común
  ];
  it.each(weak)("rechaza %s como muy fácil de adivinar", (pin) => {
    expect(isTrivialPin(pin)).toBe(true);
    expect(validatePin(pin)).toEqual({ ok: false, problem: "WEAK", message: PIN_WEAK_MESSAGE });
  });

  const fine = ["8264", "5039", "7391", "482915", "630418", "91735", "2031", "1949", "3874", "6402"];
  it.each(fine)("acepta %s", (pin) => {
    expect(validatePin(pin)).toEqual({ ok: true });
  });

  it("rechaza los últimos dígitos del propio celular (4, 5 o 6)", () => {
    const phone = "3104827391";
    expect(validatePin("7391", { phone }).ok).toBe(false);
    expect(validatePin("27391", { phone }).ok).toBe(false);
    expect(validatePin("827391", { phone }).ok).toBe(false);
    expect(validatePin("7391").ok).toBe(true); // sin celular de contexto no aplica
    expect(validatePin("7392", { phone }).ok).toBe(true);
  });

  it("el mensaje para el tendero es el acordado", () => {
    expect(PIN_WEAK_MESSAGE).toBe("Ese PIN es muy fácil de adivinar. Prueba con otro");
  });
});
