// GET /api/clientes/[id]/movimientos — historial del cliente (fiados y abonos), del más reciente al más viejo,
// 50 por página con ?cursor=. Cada línea trae el saldo resultante; los anulados vienen marcados con su motivo.
import { NextResponse } from "next/server";
import { InvalidCursorError, listMovements } from "@/lib/fiados";
import { notFoundCustomer } from "@/lib/fiados-http";
import { jsonError } from "@/lib/http";
import { route } from "@/lib/route";

export const runtime = "nodejs";

export const GET = route({ action: "customer.read" }, async ({ store, params }, req) => {
  const id = String((await params).id ?? "");
  const cursor = new URL(req.url).searchParams.get("cursor");
  try {
    const page = await listMovements(store.id, id, { cursor });
    if (!page) return notFoundCustomer();
    return NextResponse.json(page);
  } catch (e) {
    if (e instanceof InvalidCursorError) {
      return jsonError(400, "INVALID_CURSOR", "No pudimos cargar más movimientos. Vuelve a abrir la ficha.");
    }
    throw e;
  }
});
