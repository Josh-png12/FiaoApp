import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "@/lib/api-client";
import { saleSchema } from "@/lib/validators/venta";
import { aplicarPrecios, cambio, comoSePaga, cuerpoVenta, metodoAbono, desenlace, sugerenciasAbono, sugerenciasPago, totalDelCuerpo, type CuerpoVenta, type Pago } from "./cobro";

const huevo = { id: "h", name: "Huevo", salePrice: "700.00", unit: "UNIDAD" as const, iconKey: null, stock: null };
const ID = "0f8b0f7e-1c2d-4e3f-8a9b-0c1d2e3f4a5b";

describe("lo que se envía", () => {
  it("con productos: pasa el validador de la API, precios en pesos enteros y sin redondear", () => {
    const c = cuerpoVenta(ID, new Decimal(2100), { tipo: "efectivo" }, [{ producto: huevo, precio: new Decimal(700), cantidad: 3, subtotal: new Decimal(2100) }]);
    expect(c).toEqual({ clientId: ID, items: [{ productId: "h", quantity: "3", listPrice: "700", unitPrice: "700" }], amount: "2100", cash: "2100" });
    expect(saleSchema.safeParse(c).success).toBe(true);
  });
  it("por valor va sin items", () => {
    const c = cuerpoVenta(ID, new Decimal(1399), { tipo: "efectivo" });
    expect(c).toEqual({ clientId: ID, amount: "1399", cash: "1399" });
    expect(saleSchema.safeParse(c).success).toBe(true);
  });
});

const fallo = (status: number): ApiResult<{ sale?: unknown }> => ({ ok: false, status, code: "X", message: "x", sessionEnded: status === 401 });

describe("qué significa la respuesta", () => {
  it("guardada solo si el servidor devuelve la venta", () => {
    expect(desenlace({ ok: true, status: 201, data: { sale: {} } }, false)).toBe("guardada");
    expect(desenlace({ ok: true, status: 200, data: null }, false)).toBe("desconocida");
  });
  it.each([0, 408, 500, 502, 504])("%i: no se sabe", (s) => {
    expect(desenlace(fallo(s), false)).toBe("desconocida");
    expect(desenlace(fallo(s), true)).toBe("desconocida");
  });
  it.each([400, 409, 422])("%i: rechazo claro, también al reintentar", (s) => {
    expect(desenlace(fallo(s), false)).toBe("rechazada");
    expect(desenlace(fallo(s), true)).toBe("rechazada");
  });
  it("403 y 429 rechazan un primer intento, pero no aclaran uno anterior", () => {
    for (const s of [403, 429]) {
      expect(desenlace(fallo(s), false)).toBe("rechazada");
      expect(desenlace(fallo(s), true)).toBe("desconocida");
    }
    expect(desenlace(fallo(401), true)).toBe("sesion");
  });
  it("precio cambiado: actualiza y dice cuál", () => {
    const r = aplicarPrecios([huevo, { ...huevo, id: "p", name: "Pan" }], { products: [{ id: "h", name: "Huevo", salePrice: "800.00" }] });
    expect(r.productos.map((p) => p.salePrice)).toEqual(["800.00", "700.00"]);
    expect(r.mensaje).toBe("Cambió el precio: Huevo ahora vale $800. Revisa y vuelve a cobrar.");
  });
});

describe("cambio", () => {
  const c = (total: number, recibido: number) => {
    const r = cambio(new Decimal(total), new Decimal(recibido));
    return [r.estado, r.monto.toFixed(), r.piezas];
  };
  it("reparte el mayor primero", () => {
    expect(c(7300, 10000)).toEqual(["devolver", "2700", [2000, 500, 200]]);
    expect(c(500, 100000)).toEqual(["devolver", "99500", [50000, 20000, 20000, 5000, 2000, 2000, 500]]);
  });
  it("lo que no es múltiplo de $50 se devuelve hacia arriba", () => {
    expect(c(1399, 2000)).toEqual(["devolver", "650", [500, 100, 50]]); // exacto serían 601
    expect(c(49, 50)).toEqual(["devolver", "50", [50]]);
  });
  it("completo y faltante", () => {
    expect(c(2000, 2000)).toEqual(["completo", "0", []]);
    expect(c(7300, 5000)).toEqual(["falta", "2300", []]);
  });
});

describe("con qué pagó", () => {
  it.each([
    [500, [1000, 2000, 5000, 10000, 20000]],
    [7300, [10000, 20000, 50000, 100000]],
    [23000, [25000, 30000, 50000, 100000]],
    [120000, [125000, 130000, 150000, 200000]],
    // Un total que ya es redondo no se sugiere a sí mismo.
    [50000, [55000, 60000, 100000]],
    // En el tope de una venta todavía se puede pagar de más.
    [20_000_000, [20_005_000, 20_010_000, 20_050_000, 20_100_000]],
  ])("%i", (total, esperado) => {
    expect(sugerenciasPago(new Decimal(total))).toEqual(esperado);
  });
});

describe("transferencia y fiado", () => {
  const valor = new Decimal(7399);
  const cliente = "cliente1";
  const enviar = (pago: Pago) => cuerpoVenta(ID, valor, pago);
  /** El validador de la API los acepta y los medios suman el valor, sin redondear. */
  const revisar = (c: CuerpoVenta) => {
    const r = saleSchema.safeParse(c);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.cash.plus(r.data.transfer).plus(r.data.credit).toFixed()).toBe(c.amount);
    return c;
  };
  it("transferencia: todo por el canal", () => {
    const c = revisar(enviar({ tipo: "transferencia", canal: "NEQUI" }));
    expect(c).toEqual({ clientId: ID, amount: "7399", transfer: "7399", transferMethod: "NEQUI" });
    expect([totalDelCuerpo(c).toFixed(), comoSePaga(c)]).toEqual(["7399", "por Nequi"]);
  });
  it("fiado completo, con parte en efectivo y con parte por banco", () => {
    expect(revisar(enviar({ tipo: "fiado", customerId: cliente, pagaAhora: 0, canal: null }))).toEqual({ clientId: ID, amount: "7399", credit: "7399", customerId: cliente });
    const efectivo = revisar(enviar({ tipo: "fiado", customerId: cliente, pagaAhora: 2000, canal: null }));
    expect(efectivo).toMatchObject({ cash: "2000", credit: "5399" });
    expect(totalDelCuerpo(efectivo).toFixed()).toBe("7399");
    expect(comoSePaga(efectivo, "Marta")).toBe("fiada a Marta");
    expect(revisar(enviar({ tipo: "fiado", customerId: cliente, pagaAhora: 2000, canal: "TRANSFER" }))).toMatchObject({ transfer: "2000", transferMethod: "TRANSFER", credit: "5399" });
  });
  it("si paga todo no es fiado", () => {
    for (const pagaAhora of [7399, 8000, -1, 1.5]) {
      expect(() => enviar({ tipo: "fiado", customerId: cliente, pagaAhora, canal: null })).toThrow();
    }
  });
  it("el efectivo sí se redondea", () => {
    expect(totalDelCuerpo(enviar({ tipo: "efectivo" })).toFixed()).toBe("7350");
    expect(totalDelCuerpo(cuerpoVenta(ID, new Decimal(49), { tipo: "efectivo" })).toFixed()).toBe("49");
  });
  it("sugiere pagos menores que la venta", () => {
    expect(sugerenciasAbono(new Decimal(7300))).toEqual([1000, 2000, 5000]);
    expect(sugerenciasAbono(new Decimal(120000))).toEqual([10000, 20000, 50000, 100000]);
    expect(sugerenciasAbono(new Decimal(1000))).toEqual([]);
  });
});

describe("precio cambiado y descuento en el envío", () => {
  it("viaja el precio de lista, el cobrado y el descuento, y el total cuadra", () => {
    const linea = {
      producto: { id: "prod1", name: "Arroz", salePrice: "2800.00", unit: "UNIDAD" as const, iconKey: null, stock: null },
      precio: new Decimal(2500),
      cantidad: 2,
      subtotal: new Decimal(5000),
    };
    const c = cuerpoVenta(ID, new Decimal(4500), { tipo: "efectivo" }, [linea], 500);
    expect(c).toEqual({ clientId: ID, items: [{ productId: "prod1", quantity: "2", listPrice: "2800", unitPrice: "2500" }], discount: "500", amount: "4500", cash: "4500" });
    expect(saleSchema.safeParse(c).success).toBe(true);
    expect(cuerpoVenta(ID, new Decimal(5000), { tipo: "efectivo" }, [linea])).not.toHaveProperty("discount");
  });
});

describe("medio del abono", () => {
  it("efectivo es CASH; transferencia sin canal todavía no se puede guardar", () => {
    expect((["efectivo", "NEQUI", "DAVIPLATA", "TRANSFER", null] as const).map(metodoAbono)).toEqual(["CASH", "NEQUI", "DAVIPLATA", "TRANSFER", null]);
  });
});
