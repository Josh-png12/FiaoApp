// GET  /api/clientes  — lista con saldo; ?q= busca por nombre o celular; ?archivados=1 muestra los archivados.
//                       `summary` (total de deudas) solo va con debt.summary.read; si no, la clave se omite.
// POST /api/clientes  — crea un cliente (opcionalmente idempotente por clientId).
// storeId SIEMPRE sale de la sesión (route()); nunca del body ni de la URL.
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { parseJson } from "@/lib/api-parse";
import { getCustomer, listarCartera } from "@/lib/fiados";
import { route } from "@/lib/route";
import { customerCreateSchema } from "@/lib/validators";

export const runtime = "nodejs";

export const GET = route({ action: "customer.read" }, async ({ store, user }, req) => {
  const url = new URL(req.url);
  const result = await listarCartera(store.id, user.role, {
    q: url.searchParams.get("q") ?? "",
    archived: url.searchParams.get("archivados") === "1",
  });
  return NextResponse.json(result);
});

export const POST = route({ action: "customer.create" }, async ({ db, store }, req) => {
  const input = await parseJson(req, customerCreateSchema);
  try {
    const created = await db.customer.create({
      name: input.name,
      phone: input.phone,
      note: input.note,
      ...(input.clientId ? { clientId: input.clientId } : {}),
    });
    const customer = await getCustomer(store.id, created.id);
    return NextResponse.json({ ok: true, created: true, customer }, { status: 201 });
  } catch (e) {
    // Reintento con el mismo clientId: se devuelve el cliente que ya existe, sin duplicar.
    if (input.clientId && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const existing = await db.customer.findFirst({ where: { clientId: input.clientId }, select: { id: true } });
      if (existing) {
        return NextResponse.json({ ok: true, created: false, customer: await getCustomer(store.id, existing.id) });
      }
    }
    throw e;
  }
});
