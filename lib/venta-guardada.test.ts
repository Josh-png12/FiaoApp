import { describe, expect, it } from "vitest";
import { VENTA_VACIA, claveDeVenta, leerVenta, olvidarVentas, type Almacen } from "./venta-guardada";
import { conOtraCuenta } from "./venta-guardada";

function almacen(inicial: Record<string, string>): Almacen & { datos: Map<string, string> } {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, v),
    removeItem: (k) => void datos.delete(k),
    key: (i) => [...datos.keys()][i] ?? null,
    get length() {
      return datos.size;
    },
  };
}

describe("venta guardada", () => {
  it("se separa por tienda y usuario", () => {
    expect(new Set([claveDeVenta("a", "1"), claveDeVenta("a", "2"), claveDeVenta("b", "1")]).size).toBe(3);
  });
  it("lee lo que guardó", () => {
    const v = { modo: "valor" as const, carrito: { h: 2 }, valor: 8500, pendiente: { clientId: "x", amount: "8500", cash: "8500" } };
    expect(leerVenta(JSON.stringify(v))).toEqual(v);
  });
  it("conserva medias libras y kilos (máximo 3 decimales)", () => {
    expect(leerVenta('{"carrito":{"q":0.5,"k":1.5}}').carrito).toEqual({ q: 0.5, k: 1.5 });
  });
  it("descarta lo que no entiende", () => {
    expect(leerVenta(null)).toEqual(VENTA_VACIA);
    expect(leerVenta("{roto")).toEqual(VENTA_VACIA);
    expect(leerVenta('{"modo":"x","carrito":{"h":-1,"p":1.2345,"c":"2"},"valor":-3}')).toEqual(VENTA_VACIA);
  });
  it("al salir borra las ventas guardadas y nada más", () => {
    const s = almacen({ [claveDeVenta("a", "1")]: "{}", [claveDeVenta("b", "2")]: "{}", otra: "x" });
    olvidarVentas(s);
    expect([...s.datos.keys()]).toEqual(["otra"]);
  });
  it("un cobro sin respuesta no se borra al salir", () => {
    const clave = claveDeVenta("a", "1");
    const s = almacen({ [clave]: JSON.stringify({ pendiente: { clientId: "x", amount: "500", cash: "500" } }) });
    olvidarVentas(s);
    expect([...s.datos.keys()]).toEqual([clave]);
  });
});

describe("precios y descuento guardados", () => {
  const v = { ...VENTA_VACIA, carrito: { a: 1, b: 2 }, precios: { a: 500, b: 900 }, descuento: 100 };
  it("sobreviven a recargar", () => {
    expect(leerVenta(JSON.stringify(v))).toEqual(v);
    expect(leerVenta('{"carrito":{"a":1},"precios":{"a":-5,"z":9},"descuento":1.5}')).toEqual({ ...VENTA_VACIA, carrito: { a: 1 } });
  });
  it("si cambia la cuenta se quita el descuento, y el precio de lo que ya no está", () => {
    expect(conOtraCuenta(v, { b: 2, a: 1 })).toBe(v);
    expect(conOtraCuenta(v, { a: 3 })).toEqual({ ...VENTA_VACIA, carrito: { a: 3 }, precios: { a: 500 } });
    expect(conOtraCuenta(v, {})).toEqual(VENTA_VACIA);
  });
});
