import { describe, expect, it } from "vitest";
import { esErrorDeConexion, leer } from "./conexion";
import { errorResponse } from "./http";

const caida = () => Object.assign(new Error("Can't reach database server at x:5432"), { name: "PrismaClientInitializationError" });
const sinEsperar = { dormir: async () => {} };

function falla(veces: number, error: () => Error) {
  let n = 0;
  return { intentos: () => n, consulta: async () => (++n <= veces ? Promise.reject(error()) : "listo") };
}

describe("qué es un error de conexión", () => {
  it("la base dormida sí; una clave errada o un dato repetido no", () => {
    expect(esErrorDeConexion(caida())).toBe(true);
    expect(esErrorDeConexion(Object.assign(new Error("x"), { code: "P1017" }))).toBe(true);
    expect(esErrorDeConexion(Object.assign(new Error("x"), { name: "PrismaClientInitializationError", errorCode: "P1000" }))).toBe(false);
    expect(esErrorDeConexion(Object.assign(new Error("x"), { code: "P2002" }))).toBe(false);
    expect(esErrorDeConexion(new Error("otra cosa"))).toBe(false);
  });
});

describe("leer", () => {
  it("se recupera cuando la base despierta", async () => {
    const f = falla(2, caida);
    expect(await leer(f.consulta, sinEsperar)).toBe("listo");
    expect(f.intentos()).toBe(3);
  });
  it("con la base caída se rinde a los 3 intentos", async () => {
    const f = falla(99, caida);
    await expect(leer(f.consulta, sinEsperar)).rejects.toThrow("reach");
    expect(f.intentos()).toBe(3);
  });
  it("no pasa del tiempo total", async () => {
    let reloj = 0;
    const f = falla(99, caida);
    await expect(leer(() => ((reloj += 12_000), f.consulta()), { ...sinEsperar, ahora: () => reloj })).rejects.toThrow();
    expect(f.intentos()).toBe(1);
  });
  it("otro error no se reintenta", async () => {
    const f = falla(99, () => new Error("mala consulta"));
    await expect(leer(f.consulta, sinEsperar)).rejects.toThrow("mala");
    expect(f.intentos()).toBe(1);
  });
});

describe("la API", () => {
  it("responde 503 con error y código, sin detalles", async () => {
    const res = errorResponse(caida());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Estamos abriendo la tienda. Espera un momento e intenta de nuevo.", code: "DB_UNAVAILABLE" });
  });
});
