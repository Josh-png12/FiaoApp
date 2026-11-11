// POST /api/abonos/[id]/anular — anula un abono (solo OWNER). Motivo obligatorio (3–200). Siempre permitido: el saldo sube.
import { parseJson } from "@/lib/api-parse";
import { voidAbono } from "@/lib/fiados";
import { voidResponse } from "@/lib/fiados-http";
import { route } from "@/lib/route";
import { anulacionSchema } from "@/lib/validators";

export const runtime = "nodejs";

export const POST = route({ action: "payment.void" }, async ({ user, store, params }, req) => {
  const { reason } = await parseJson(req, anulacionSchema);
  return voidResponse(await voidAbono(store.id, user.id, String((await params).id ?? ""), reason));
});
