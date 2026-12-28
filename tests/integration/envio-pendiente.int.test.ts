// La regla de lib/envio.ts contra las rutas reales: la respuesta se pierde y aun así queda UN solo movimiento.
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as abonar } from "@/app/api/abonos/route";
import { POST as crearCliente } from "@/app/api/clientes/route";
import { POST as fiar } from "@/app/api/fiados/route";
import { POST as crearProducto } from "@/app/api/productos/route";
import type { ApiResult } from "@/lib/api-client";
import { claveDeEnvio, enviarUnaVez, type AlmacenSimple, type TipoEnvio } from "@/lib/envio";
import { call } from "./api";
import { prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

let A: Seed;

beforeAll(resetDb, 120_000);
beforeEach(async () => {
  await resetDb();
  ({ A } = await seedTwoStores());
});

const almacen = (): AlmacenSimple => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

type Cuerpo = { clientId: string } & Record<string, unknown>;

function cliente(tipo: TipoEnvio, ruta: Parameters<typeof call>[0]) {
  const a = almacen();
  const clave = claveDeEnvio(A.storeId, A.userId, tipo, A.customerId);
  return (cuerpo: Cuerpo, o: { reintento?: boolean; perder?: boolean } = {}) =>
    enviarUnaVez<Cuerpo, Record<string, unknown>>({
      almacen: a,
      clave,
      cuerpo,
      reintento: o.reintento ?? false,
      guardado: () => true,
      async enviar(c): Promise<ApiResult<Record<string, unknown>>> {
        const res = await call(ruta, A.userId, { body: c });
        if (o.perder) return { ok: false, status: 0, code: "NETWORK", message: "", sessionEnded: false };
        if (res.status < 300) return { ok: true, status: res.status, data: res.body };
        return { ok: false, status: res.status, code: String(res.body.code), message: "", sessionEnded: false };
      },
    });
}

const casos: { tipo: TipoEnvio; ruta: Parameters<typeof call>[0]; cuerpo: (n: number) => Record<string, unknown>; cuantos: () => PromiseLike<number> }[] = [
  {
    tipo: "abono",
    ruta: abonar,
    cuerpo: (n) => ({ customerId: A.customerId, amount: String(5000 * n) }),
    cuantos: () => prisma.payment.count({ where: { storeId: A.storeId } }),
  },
  {
    tipo: "fiado",
    ruta: fiar,
    cuerpo: (n) => ({ customerId: A.customerId, amount: String(5000 * n) }),
    cuantos: async () => (await prisma.sale.count({ where: { storeId: A.storeId, paymentType: "CREDIT" } })) - 1,
  },
  {
    tipo: "cliente",
    ruta: crearCliente,
    cuerpo: (n) => ({ name: `Marta ${n}` }),
    cuantos: async () => (await prisma.customer.count({ where: { storeId: A.storeId } })) - 1,
  },
  {
    tipo: "producto",
    ruta: crearProducto,
    cuerpo: (n) => ({ name: `Panela ${n}`, salePrice: "4000", unit: "UNIDAD" }),
    cuantos: async () => (await prisma.product.count({ where: { storeId: A.storeId } })) - 1,
  },
];

describe.each(casos)("respuesta perdida: $tipo", ({ tipo, ruta, cuerpo, cuantos }) => {
  // Para que haya de dónde abonar (y para descontarlo al contar fiados).
  beforeEach(async () => {
    const r = await call(fiar, A.userId, { body: { customerId: A.customerId, amount: "37000", clientId: randomUUID() } });
    expect(r.status).toBe(201);
  });
  const nuevo = (n: number): Cuerpo => ({ ...cuerpo(n), clientId: randomUUID() });

  it("con los datos cambiados, cerrando o recargando: un solo registro", async () => {
    const enviar = cliente(tipo, ruta);
    const primero = nuevo(1);
    expect((await enviar(primero, { perder: true })).que).toBe("desconocida");
    expect((await enviar(nuevo(2))).cuerpo).toEqual(primero);
    expect((await enviar(nuevo(2), { reintento: true, perder: true })).que).toBe("desconocida");
    expect((await enviar(nuevo(2), { reintento: true })).que).toBe("guardada");
    expect(await cuantos()).toBe(1);
  });

  it("doble toque: un solo registro", async () => {
    const enviar = cliente(tipo, ruta);
    const c = nuevo(1);
    const r = await Promise.all([enviar(c), enviar(c)]);
    expect(r.map((x) => x.que)).toEqual(["guardada", "ocupado"]);
    expect(await cuantos()).toBe(1);
  });
});
