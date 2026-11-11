import { describe, expect, it } from "vitest";
import { configuredOrigins, isAllowedOrigin, isMutatingMethod } from "./origin";

describe("isMutatingMethod", () => {
  it.each(["POST", "PUT", "PATCH", "DELETE", "post", "delete"])("%s modifica", (m) =>
    expect(isMutatingMethod(m)).toBe(true)
  );
  it.each(["GET", "HEAD", "OPTIONS"])("%s no modifica", (m) => expect(isMutatingMethod(m)).toBe(false));
});

describe("isAllowedOrigin sin APP_ORIGINS (compara con el Host de la petición)", () => {
  const host = "localhost:3000";
  it("acepta el mismo host", () => expect(isAllowedOrigin("http://localhost:3000", host, null)).toBe(true));
  it("ignora el esquema (proxy que termina TLS)", () => {
    expect(isAllowedOrigin("https://fiao.app", "fiao.app", null)).toBe(true);
  });
  it("es insensible a mayúsculas del host", () =>
    expect(isAllowedOrigin("http://LOCALHOST:3000", host, null)).toBe(true));
  it("rechaza otro host, otro puerto y subdominios", () => {
    expect(isAllowedOrigin("https://evil.com", host, null)).toBe(false);
    expect(isAllowedOrigin("http://localhost:3001", host, null)).toBe(false);
    expect(isAllowedOrigin("http://localhost:3000.evil.com", host, null)).toBe(false);
    expect(isAllowedOrigin("http://evil.localhost:3000", host, null)).toBe(false);
  });
  it("rechaza Origin ausente, vacío, 'null' o inválido", () => {
    expect(isAllowedOrigin(null, host, null)).toBe(false);
    expect(isAllowedOrigin("", host, null)).toBe(false);
    expect(isAllowedOrigin("null", host, null)).toBe(false);
    expect(isAllowedOrigin("esto no es una url", host, null)).toBe(false);
  });
  it("rechaza si la petición no trae Host", () =>
    expect(isAllowedOrigin("http://localhost:3000", null, null)).toBe(false));
});

describe("isAllowedOrigin con APP_ORIGINS (lista exacta de orígenes)", () => {
  const allowed = configuredOrigins("https://fiao.midominio.com, https://www.fiao.midominio.com")!;
  it("normaliza la lista", () =>
    expect(allowed).toEqual(["https://fiao.midominio.com", "https://www.fiao.midominio.com"]));
  it("acepta un origen de la lista", () => {
    expect(isAllowedOrigin("https://fiao.midominio.com", "cualquiera", allowed)).toBe(true);
    expect(isAllowedOrigin("https://www.fiao.midominio.com", "cualquiera", allowed)).toBe(true);
  });
  it("exige esquema, host y puerto exactos (el Host de la petición ya no cuenta)", () => {
    expect(isAllowedOrigin("http://fiao.midominio.com", "fiao.midominio.com", allowed)).toBe(false);
    expect(isAllowedOrigin("https://fiao.midominio.com:8443", "fiao.midominio.com", allowed)).toBe(false);
    expect(isAllowedOrigin("https://otro.com", "otro.com", allowed)).toBe(false);
  });
  it("un valor inválido en la configuración no abre nada", () => {
    expect(configuredOrigins("basura, https://ok.com")).toEqual(["https://ok.com"]);
    expect(isAllowedOrigin("https://x.com", "x.com", configuredOrigins("basura"))).toBe(false);
  });
  it("sin configuración (vacío) devuelve null: se usa el Host", () => {
    expect(configuredOrigins("")).toBeNull();
    expect(configuredOrigins("   ")).toBeNull();
    expect(configuredOrigins(undefined)).toBeNull();
  });
});
