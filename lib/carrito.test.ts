import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  agregar,
  avisosDeStock,
  bajaMucho,
  cobroEnEfectivo,
  fijar,
  filtrar,
  lineas,
  puestosPorRepisa,
  quitar,
  reconciliar,
  repisas,
  subeMucho,
  valorDeLineas,
  type ProductoVenta,
} from "./carrito";
import { teclaDeTeclado } from "./teclado";

const p = (id: string, name: string, salePrice: string, stock: string | null = null, unit: ProductoVenta["unit"] = "UNIDAD"): ProductoVenta => ({
  unit,
  id,
  name,
  salePrice,
  iconKey: null,
  stock,
});
const huevo = p("h", "Huevo", "700.00", "2");
const pina = p("p", "Piña", "1399.00", "0");
const cafe = p("c", "Café", "1200.00");
const todos = [huevo, pina, cafe];

describe("carrito", () => {
  it("tocar suma 1, quitar resta 1 y en cero desaparece", () => {
    let c = agregar(agregar({}, "h"), "h");
    expect(c).toEqual({ h: 2 });
    c = quitar(quitar(c, "h"), "h");
    expect(c).toEqual({});
    expect(quitar({}, "h")).toEqual({});
  });
  it("la cantidad se puede escribir (una cubeta son 30) y tiene tope", () => {
    expect(fijar({}, "h", 30)).toEqual({ h: 30 });
    expect(fijar({ h: 30 }, "h", 0)).toEqual({});
    expect(fijar({}, "h", 10_000_000).h).toBe(100_000);
  });
  it("no pasa de 100 líneas", () => {
    let c = {};
    for (let i = 0; i < 101; i++) c = agregar(c, `p${i}`);
    expect(Object.keys(c)).toHaveLength(100);
    expect(agregar(c, "p0")).toHaveProperty("p0", 2);
  });
  it("saca lo que ya no está en el estante", () => {
    expect(reconciliar({ h: 2, x: 1 }, todos)).toEqual({ carrito: { h: 2 }, quitados: 1 });
  });
});

describe("cuentas (las de lib/venta-calculo)", () => {
  it("suma las líneas", () => {
    expect(valorDeLineas(lineas(todos, { h: 4, p: 1 })).toFixed()).toBe("4199");
  });
  it("en efectivo cobra redondeado hacia abajo a $50", () => {
    const r = cobroEnEfectivo(new Decimal(1399));
    expect([r.total.toFixed(), r.rounding.toFixed()]).toEqual(["1350", "49"]);
    expect(cobroEnEfectivo(new Decimal(49)).total.toFixed()).toBe("49");
  });
});

describe("avisos y búsqueda", () => {
  it("avisa cuando vende más de lo que queda, sin inventario no", () => {
    expect(avisosDeStock(lineas(todos, { h: 3, p: 1, c: 9 }))).toEqual([
      "Huevo: quedan 2, vas a vender 3",
      "Piña: no queda ninguno, vas a vender 1",
    ]);
    expect(avisosDeStock(lineas(todos, { h: 2 }))).toEqual([]);
  });
  it("busca sin tildes y con la ñ como n", () => {
    expect(filtrar(todos, " pina ").map((x) => x.name)).toEqual(["Piña"]);
    expect(filtrar(todos, "CAFE").map((x) => x.name)).toEqual(["Café"]);
    expect(filtrar(todos, "")).toHaveLength(3);
    expect(filtrar(todos, "aguacate")).toEqual([]);
  });
  it("tres puestos en celular y más según el ancho", () => {
    expect([320, 390, 327, 428].map(puestosPorRepisa)).toEqual([3, 3, 3, 3]);
    expect([684, 1100].map(puestosPorRepisa)).toEqual([5, 8]);
  });
  it("reparte en repisas de tres", () => {
    expect(repisas([1, 2, 3, 4]).map((r) => r.length)).toEqual([3, 1]);
    expect(repisas([])).toEqual([]);
  });
});

describe("teclado físico", () => {
  it("números y Borrar; Enter no hace nada", () => {
    expect(["0", "7", "Backspace", "Enter", "a", " ", "000"].map(teclaDeTeclado)).toEqual(["0", "7", "Borrar", null, null, null, null]);
  });
});

describe("libra y kilo en la venta", () => {
  const queso = p("q", "Queso", "7000", "1.5", "LIBRA");
  it("cuenta por fracciones con las cuentas del servidor", () => {
    expect(valorDeLineas(lineas([queso], { q: 0.666 })).toFixed()).toBe("4662");
    expect(avisosDeStock(lineas([queso], { q: 2 }))).toEqual(["Queso: quedan 1½ libras, vas a vender 2 libras"]);
  });
  it("lo que se cuenta por unidades no admite fracciones", () => {
    expect(reconciliar({ q: 0.5, h: 0.5 }, [queso, huevo])).toEqual({ carrito: { q: 0.5 }, quitados: 1 });
  });
});

describe("precio cambiado y descuento", () => {
  it("la línea se cobra al precio puesto, y el del producto no cambia", () => {
    const [l] = lineas(todos, { h: 3 }, { h: 600 });
    expect([l.precio.toFixed(), l.subtotal.toFixed(), l.producto.salePrice]).toEqual(["600", "1800", "700.00"]);
  });
  it("pide confirmar si el precio puesto es MÁS del doble", () => {
    expect([2000, 2001, 1000, 500].map((n) => subeMucho(new Decimal(1000), new Decimal(n)))).toEqual([false, true, false, false]);
  });
  it("pide confirmar solo si baja MÁS del 30 %", () => {
    const antes = new Decimal(1000);
    expect([700, 699, 1200, 1].map((n) => bajaMucho(antes, new Decimal(n)))).toEqual([false, true, false, true]);
  });
});
