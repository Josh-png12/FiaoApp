// POST /api/ventas/[id]/anular — anula una venta (solo dueño). Motivo obligatorio (3–200).
import { NextResponse } from "next/server";
import { parseJson } from "@/lib/api-parse";
import { route } from "@/lib/route";
import { anulacionSchema } from "@/lib/validators";
import { voidSale } from "@/lib/ventas";

export const runtime = "nodejs";

export const POST = route({ action: "sale.void" }, async ({ user, store, params }, req) => {
  const { reason } = await parseJson(req, anulacionSchema);
  const result = await voidSale(store.id, user.id, String((await params).id ?? ""), reason);
  return NextResponse.json({ ok: true, ...result });
});
