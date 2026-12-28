// POST /api/ventas/[id]/anular — anula una venta (solo dueño). Motivo obligatorio (3–200).
import { NextResponse } from "next/server";
import { parseJson } from "@/lib/api-parse";
import { route } from "@/lib/route";
import { anulacionSchema } from "@/lib/validators";
import { voidSale, vuelveAlEstante } from "@/lib/ventas";

export const runtime = "nodejs";

/** Antes de confirmar: qué productos volverían al estante. */
export const GET = route({ action: "sale.void" }, async ({ store, params }) =>
  NextResponse.json({ vuelven: await vuelveAlEstante(store.id, String((await params).id ?? "")) })
);

export const POST = route({ action: "sale.void" }, async ({ user, store, params }, req) => {
  const { reason } = await parseJson(req, anulacionSchema);
  const result = await voidSale(store.id, user.id, String((await params).id ?? ""), reason);
  return NextResponse.json({ ok: true, ...result });
});
