import { describe, expect, it } from "vitest";
import type { ApiResult } from "./api-client";
import { claveDeEnvio, enviarUnaVez, leerPendiente, type AlmacenSimple } from "./envio";

interface Cuerpo {
  clientId: string;
  amount: string;
}
type Datos = { movement: { amount: string } };

const almacen = (): AlmacenSimple => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

/** Un servidor que guarda por clientId, como la API. `falla` decide qué le llega al celular. */
function servidor() {
  const guardados = new Map<string, string>();
  let falla: null | number = null;
  return {
    guardados,
    perder: (status = 0) => void (falla = status),
    async enviar(c: Cuerpo): Promise<ApiResult<Datos>> {
      const status = falla;
      falla = null;
      if (status === 409) return { ok: false, status, code: "EXCEEDS_BALANCE", message: "no", sessionEnded: false };
      if (!guardados.has(c.clientId)) guardados.set(c.clientId, c.amount);
      if (status !== null) return { ok: false, status, code: "X", message: "sin respuesta", sessionEnded: status === 401 };
      return { ok: true, status: 201, data: { movement: { amount: guardados.get(c.clientId)! } } };
    },
  };
}

const CLAVE = claveDeEnvio("t", "u", "abono", "c");
const uno = (s: ReturnType<typeof servidor>, a: AlmacenSimple, clientId: string, amount: string, reintento = false, clave = CLAVE) =>
  enviarUnaVez<Cuerpo, Datos>({ almacen: a, clave, cuerpo: { clientId, amount }, reintento, enviar: (c) => s.enviar(c), guardado: (d) => !!d?.movement });

describe("envío sin respuesta", () => {
  it("la clave separa tienda, usuario, tipo y cliente", () => {
    const claves = [claveDeEnvio("t", "u", "abono", "c"), claveDeEnvio("t2", "u", "abono", "c"), claveDeEnvio("t", "u2", "abono", "c"), claveDeEnvio("t", "u", "fiado", "c"), claveDeEnvio("t", "u", "abono", "c2")];
    expect(new Set(claves).size).toBe(5);
  });

  it("respuesta perdida y monto cambiado: no sale otro; el reintento trae el monto del servidor", async () => {
    const s = servidor();
    const a = almacen();
    s.perder();
    expect((await uno(s, a, "id1", "5000")).que).toBe("desconocida");
    const cambiado = await uno(s, a, "id2", "10000");
    expect([cambiado.que, cambiado.cuerpo.amount]).toEqual(["desconocida", "5000"]);
    const r = await uno(s, a, "id3", "10000", true);
    expect([r.que, r.r?.ok && r.r.data.movement.amount]).toEqual(["guardada", "5000"]);
    expect([...s.guardados]).toEqual([["id1", "5000"]]);
    expect(leerPendiente(a, CLAVE)).toBeNull();
  });

  it("sobrevive a cerrar la hoja y recargar (solo queda el almacén), también con 5xx", async () => {
    const s = servidor();
    const a = almacen();
    s.perder(503);
    await uno(s, a, "id1", "5000");
    const alVolver = leerPendiente<Cuerpo>(a, CLAVE)!;
    expect(alVolver).toEqual({ clientId: "id1", amount: "5000" });
    expect((await uno(s, a, alVolver.clientId, alVolver.amount, true)).que).toBe("guardada");
    expect(s.guardados.size).toBe(1);
  });

  it("recargar mientras todavía se está enviando deja el pendiente anotado", async () => {
    const a = almacen();
    void enviarUnaVez<Cuerpo, Datos>({ almacen: a, clave: "otra", cuerpo: { clientId: "id1", amount: "1" }, reintento: false, enviar: () => new Promise(() => {}), guardado: () => true });
    expect(leerPendiente(a, "otra")).not.toBeNull();
  });

  it("doble toque: un solo envío", async () => {
    const s = servidor();
    const a = almacen();
    const [x, y] = await Promise.all([uno(s, a, "id1", "5000"), uno(s, a, "id2", "5000")]);
    expect([x.que, y.que]).toEqual(["guardada", "ocupado"]);
    expect(s.guardados.size).toBe(1);
  });

  it("un rechazo claro libera: se corrige y sale con otro clientId", async () => {
    const s = servidor();
    const a = almacen();
    s.perder(409);
    expect((await uno(s, a, "id1", "90000")).que).toBe("rechazada");
    expect((await uno(s, a, "id2", "5000")).que).toBe("guardada");
    expect([...s.guardados]).toEqual([["id2", "5000"]]);
  });

  it("sesión vencida: al primer envío no queda pendiente; en un reintento sí", async () => {
    const s = servidor();
    const a = almacen();
    s.perder(401);
    expect((await uno(s, a, "id1", "5000")).que).toBe("sesion");
    expect(leerPendiente(a, CLAVE)).toBeNull();
    s.perder();
    await uno(s, a, "id2", "5000");
    s.perder(401);
    expect((await uno(s, a, "id2", "5000", true)).que).toBe("sesion");
    expect(leerPendiente(a, CLAVE)).not.toBeNull();
  });
});
