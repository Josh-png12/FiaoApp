// GET   /api/clientes/[id] — ficha del cliente con su saldo.
// PATCH /api/clientes/[id] — editar datos / archivar o reactivar (solo OWNER; archivar exige saldo 0).
// Un cliente de OTRA tienda responde 404 igual que uno inexistente (no se revela su existencia).
import { NextResponse } from "next/server";
import { parseJson } from "@/lib/api-parse";
import { getCustomer, updateCustomer } from "@/lib/fiados";
import { notFoundCustomer } from "@/lib/fiados-http";
import { forbidden, jsonError } from "@/lib/http";
import { formatCOP } from "@/lib/money";
import { can } from "@/lib/permissions";
import { route } from "@/lib/route";
import { customerPatchSchema } from "@/lib/validators";

export const runtime = "nodejs";

const idOf = async (params: Promise<Record<string, string | string[]>>) => String((await params).id ?? "");

export const GET = route({ action: "customer.read" }, async ({ store, params }) => {
  const customer = await getCustomer(store.id, await idOf(params));
  if (!customer) return notFoundCustomer();
  return NextResponse.json({ customer });
});

export const PATCH = route({ action: "customer.update" }, async ({ user, store, params }, req) => {
  const patch = await parseJson(req, customerPatchSchema);
  // Archivar / reactivar es OTRA acción de la matriz (hoy también solo OWNER, pero se decide por separado).
  if (patch.archived !== undefined && !can(user.role, "customer.archive")) throw forbidden();

  const r = await updateCustomer(store.id, await idOf(params), patch);
  if (r.kind === "not_found") return notFoundCustomer();
  if (r.kind === "has_balance") {
    return jsonError(409, "HAS_BALANCE", `Este cliente aún te debe ${formatCOP(r.balance)}. Solo puedes archivarlo cuando esté en $0.`);
  }
  return NextResponse.json({ ok: true, customer: r.customer });
});
