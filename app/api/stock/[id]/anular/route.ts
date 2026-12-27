// POST /api/stock/[id]/anular — anula una entrada de inventario (solo dueño). Motivo obligatorio (3–200).
// voidedByUserId sale de la sesión. Una entrada de otra tienda responde 404 igual que una inexistente.
import { NextResponse } from "next/server";
import { parseJson } from "@/lib/api-parse";
import { route } from "@/lib/route";
import { voidStockEntry } from "@/lib/stock";
import { anulacionSchema } from "@/lib/validators";

export const runtime = "nodejs";

export const POST = route({ action: "stock.void" }, async ({ user, store, params }, req) => {
  const { reason } = await parseJson(req, anulacionSchema);
  const result = await voidStockEntry(store.id, user.id, String((await params).id ?? ""), reason);
  return NextResponse.json({ ok: true, ...result });
});
