// GET /api/ventas/[id] — detalle. Una venta de otra tienda, o de otra persona si es empleado, responde 404 como una
// inexistente. No hay PATCH ni DELETE: una venta se anula y se hace otra.
import { NextResponse } from "next/server";
import { route } from "@/lib/route";
import { getSale } from "@/lib/ventas";

export const runtime = "nodejs";

export const GET = route({ action: "sale.read" }, async ({ user, store, params }) => {
  const actor = { storeId: store.id, userId: user.id, userName: user.name, role: user.role };
  return NextResponse.json({ sale: await getSale(actor, String((await params).id ?? "")) });
});
