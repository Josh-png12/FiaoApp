import { describe, expect, it } from "vitest";
import { UNKNOWN_IP, getClientIp } from "./client-ip";

const h = (o: Record<string, string>) => new Headers(o);

describe("getClientIp", () => {
  it("lee SOLO el header de confianza", () => {
    const headers = h({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "6.6.6.6", "cf-connecting-ip": "7.7.7.7" });
    expect(getClientIp(headers, "x-real-ip")).toBe("203.0.113.7");
    expect(getClientIp(headers, "cf-connecting-ip")).toBe("7.7.7.7");
  });

  it("x-forwarded-for falsificado NO se usa si no es el header de confianza", () => {
    expect(getClientIp(h({ "x-forwarded-for": "6.6.6.6" }), "x-real-ip")).toBe(UNKNOWN_IP);
  });

  it("con lista separada por comas toma la ÚLTIMA entrada (la de nuestro proxy), nunca la primera", () => {
    expect(getClientIp(h({ "x-forwarded-for": "6.6.6.6, 9.9.9.9, 198.51.100.4" }), "x-forwarded-for")).toBe("198.51.100.4");
  });

  it("si no hay header de confianza configurado, siempre 'unknown'", () => {
    expect(getClientIp(h({ "x-real-ip": "203.0.113.7" }), "")).toBe(UNKNOWN_IP);
  });

  it.each(["", "no-es-ip", "999.1.1.1", "1.2.3", "<script>", "1.2.3.4.5"])("valor inválido %j → unknown", (v) => {
    expect(getClientIp(h({ "x-real-ip": v || " " }), "x-real-ip")).toBe(UNKNOWN_IP);
  });

  it("header ausente → unknown", () => {
    expect(getClientIp(h({}), "x-real-ip")).toBe(UNKNOWN_IP);
  });

  it("acepta IPv6 y quita el puerto", () => {
    expect(getClientIp(h({ "x-real-ip": "2001:db8::1" }), "x-real-ip")).toBe("2001:db8::1");
    expect(getClientIp(h({ "x-real-ip": "[2001:db8::1]:443" }), "x-real-ip")).toBe("2001:db8::1");
    expect(getClientIp(h({ "x-real-ip": "203.0.113.7:51234" }), "x-real-ip")).toBe("203.0.113.7");
  });
});
