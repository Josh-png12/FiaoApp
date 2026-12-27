// Utilidades para llamar handlers de ruta con sesión, y para contar viajes a la BD.
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { SESSION_COOKIE, signToken } from "@/lib/token";

type Handler = (req: NextRequest, args: { params: Promise<Record<string, string | string[]>> }) => Promise<Response>;

export async function call(
  handler: Handler,
  userId: string,
  o: { method?: string; path?: string; body?: unknown; id?: string } = {}
) {
  const { token } = await signToken({ userId, tokenVersion: 0 });
  const req = new NextRequest(`http://localhost${o.path ?? "/api/x"}`, {
    method: o.method ?? (o.body === undefined ? "GET" : "POST"),
    headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE}=${token}` },
    ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
  });
  const res = await handler(req, { params: Promise.resolve<Record<string, string>>(o.id ? { id: o.id } : {}) });
  return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Sustituye el cliente Prisma por uno que anota cada consulta. Llamar restore() al final. */
export function logQueries() {
  const g = globalThis as { prisma?: PrismaClient };
  const original = g.prisma;
  const queries: string[] = [];
  const client = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
  (client as unknown as { $on: (e: string, cb: (q: { query: string }) => void) => void }).$on("query", (q) => {
    if (q.query !== "SELECT 1") queries.push(q.query); // ping del pool, no es un viaje de la operación
  });
  g.prisma = client;
  return {
    queries,
    /** Viajes de la operación, sin la lectura de la sesión. */
    async trips(op: () => Promise<unknown>): Promise<number> {
      queries.length = 0;
      await op();
      await new Promise((ok) => setTimeout(ok, 200));
      return queries.filter((q) => !/FROM "public"\."User"/.test(q)).length;
    },
    async restore() {
      await client.$disconnect();
      g.prisma = original;
    },
  };
}
