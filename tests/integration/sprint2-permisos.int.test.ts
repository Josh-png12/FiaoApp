// D13 y P4: el EMPLOYEE ve en /hoy solo lo suyo y ningún total de deudas en /hoy, /fiados ni GET /api/clientes.
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as clientesGET } from "@/app/api/clientes/route";
import { listarCartera, registerAbono, registerFiado } from "@/lib/fiados";
import { resumenDeHoy } from "@/lib/hoy";
import { money } from "@/lib/money";
import { SESSION_COOKIE, signToken } from "@/lib/token";
import { montos, prisma, resetDb, seedTwoStores, type Seed } from "./helpers";

// Registro de consultas, para comprobar que el total ni siquiera se calcula.
const queries: string[] = [];
const original = (globalThis as { prisma?: PrismaClient }).prisma;
let A: Seed;
let B: Seed;
const empleado: Record<string, string> = {};

async function movimientos(s: Seed, userId: string, fiado: string, abono: string) {
  const base = { customerId: s.customerId, note: null };
  expect((await registerFiado(s.storeId, userId, { ...base, amount: money(fiado), clientId: randomUUID() })).kind).toBe("ok");
  expect((await registerAbono(s.storeId, userId, { ...base, amount: money(abono), clientId: randomUUID() })).kind).toBe("ok");
}

beforeAll(async () => {
  const logging = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  (logging as unknown as { $on: (e: string, cb: (q: { query: string }) => void) => void }).$on("query", (q) => queries.push(q.query));
  (globalThis as { prisma?: PrismaClient }).prisma = logging;
  await resetDb();
  ({ A, B } = await seedTwoStores());
  for (const [s, k] of [[A, "A"], [B, "B"]] as const) {
    const u = await prisma.user.create({ data: { storeId: s.storeId, name: "Caja " + k, role: "EMPLOYEE", username: "caja", pinHash: "x" } });
    empleado[k] = u.id;
  }
  // Cada tienda ya trae una venta en efectivo de 1.000 anotada por el dueño.
  await movimientos(A, A.userId, "10000", "1000");
  await movimientos(A, empleado.A, "3000", "500");
  await movimientos(B, B.userId, "70000", "7000");
  await movimientos(B, empleado.B, "900", "100");
  await prisma.sale.create({ data: { storeId: A.storeId, createdByUserId: empleado.A, ...montos("CASH", "2000") } });
}, 120_000);

afterAll(async () => {
  await (globalThis as { prisma?: PrismaClient }).prisma?.$disconnect();
  (globalThis as { prisma?: PrismaClient }).prisma = original;
});

const pedir = async (userId: string, path = "/api/clientes") => {
  const { token } = await signToken({ userId, tokenVersion: 0 });
  const req = new NextRequest("http://localhost" + path, { headers: { cookie: SESSION_COOKIE + "=" + token } });
  const res = await clientesGET(req, { params: Promise.resolve({}) });
  expect(res.status).toBe(200);
  return (await res.json()) as { customers: { balance: string }[]; summary?: { totalOwed: string; debtors: number } };
};

describe("/hoy", () => {
  it("el dueño ve toda su tienda, y nada de la otra", async () => {
    expect(await resumenDeHoy(A.storeId, { userId: A.userId, role: "OWNER" })).toEqual(
      { vendido: "3000.00", fiado: "13000.00", abonado: "1500.00", meDeben: "11500.00" }
    );
    expect(await resumenDeHoy(B.storeId, { userId: B.userId, role: "OWNER" })).toEqual(
      { vendido: "1000.00", fiado: "70900.00", abonado: "7100.00", meDeben: "63800.00" }
    );
  });

  it("el empleado ve solo lo que él registró y no recibe el total de deudas", async () => {
    queries.length = 0;
    const a = await resumenDeHoy(A.storeId, { userId: empleado.A, role: "EMPLOYEE" });
    expect(queries.filter((q) => q !== "SELECT 1")).toHaveLength(1); // solo las sumas del día: la cartera no se consulta
    expect(a).toStrictEqual({ vendido: "2000.00", fiado: "3000.00", abonado: "500.00" });
    expect(await resumenDeHoy(B.storeId, { userId: empleado.B, role: "EMPLOYEE" })).toStrictEqual(
      { vendido: "0.00", fiado: "900.00", abonado: "100.00" }
    );
  });
});

describe.each([
  ["/fiados (su carga de datos)", (s: Seed, userId: string, role: "OWNER" | "EMPLOYEE", q: string) => listarCartera(s.storeId, role, { q })],
  ["GET /api/clientes", (_s: Seed, userId: string, _r: "OWNER" | "EMPLOYEE", q: string) => pedir(userId, "/api/clientes?q=" + q)],
])("%s", (_n, cargar) => {
  it.each(["", "zzzz"])("el empleado no recibe la clave summary (búsqueda '%s') y sí el saldo de cada cliente", async (q) => {
    for (const [s, k, saldo] of [[A, "A", "11500.00"], [B, "B", "63800.00"]] as const) {
      queries.length = 0;
      const r = await cargar(s, empleado[k], "EMPLOYEE", q);
      expect(r).not.toHaveProperty("summary");
      expect(r.customers.map((c) => c.balance)).toEqual(q ? [] : [saldo]);
      expect(queries.join(" ")).not.toMatch(/total_owed|debtors/);
    }
  });

  it.each(["", "zzzz"])("el dueño recibe el total de SU tienda (búsqueda '%s')", async (q) => {
    expect((await cargar(A, A.userId, "OWNER", q)).summary).toEqual({ totalOwed: "11500.00", debtors: 1 });
    expect((await cargar(B, B.userId, "OWNER", q)).summary).toEqual({ totalOwed: "63800.00", debtors: 1 });
  });
});
