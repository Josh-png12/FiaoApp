// Base de datos caída y luego recuperada, con las rutas reales. La "caída" es un cliente apuntando a un puerto cerrado.
import { PrismaClient } from "@prisma/client";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as historial, POST as vender } from "@/app/api/ventas/route";
import { randomUUID } from "node:crypto";
import { call } from "./api";
import { prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

const g = globalThis as { prisma?: PrismaClient };
let A: Seed;

beforeAll(async () => {
  await resetDb();
  ({ A } = await seedTwoStores());
}, 120_000);

async function caida<T>(despiertaEnMs: number | null, f: () => Promise<T>): Promise<T> {
  const buena = g.prisma;
  const mala = new PrismaClient({ datasourceUrl: "postgresql://nadie:nada@127.0.0.1:1/nada?connect_timeout=1" });
  g.prisma = mala;
  const reloj = despiertaEnMs === null ? null : setTimeout(() => (g.prisma = buena), despiertaEnMs);
  try {
    return await f();
  } finally {
    if (reloj) clearTimeout(reloj);
    g.prisma = buena;
    await mala.$disconnect();
  }
}

describe("base de datos dormida", () => {
  it("si despierta a tiempo, la lectura se responde sin que nadie note nada", async () => {
    const res = await caida(300, () => call(historial, A.userId));
    expect(res.status).toBe(200);
  }, 60_000);

  it("si sigue caída: 503 con código, sin cerrar la sesión", async () => {
    const res = await caida(null, () => call(historial, A.userId));
    expect(res).toMatchObject({ status: 503, body: { code: "DB_UNAVAILABLE" } });
  }, 60_000);

  it("una venta con la base caída responde 503 y no escribe nada; al volver, se guarda una sola vez", async () => {
    const antes = await prisma.sale.count({ where: { storeId: A.storeId } });
    const body = { clientId: randomUUID(), amount: "2000", cash: "2000" };
    expect((await caida(null, () => call(vender, A.userId, { body }))).status).toBe(503);
    expect(await prisma.sale.count({ where: { storeId: A.storeId } })).toBe(antes);
    expect((await call(vender, A.userId, { body })).status).toBe(201);
    expect((await call(vender, A.userId, { body })).status).toBe(200);
    expect(await prisma.sale.count({ where: { storeId: A.storeId } })).toBe(antes + 1);
  }, 60_000);
});
