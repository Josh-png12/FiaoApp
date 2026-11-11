// POST /api/fiados/[id]/anular — anula un fiado (solo OWNER). Motivo obligatorio (3–200).
// Se BLOQUEA (409) si el saldo del cliente quedaría negativo. voidedByUserId sale de la sesión.
import { parseJson } from "@/lib/api-parse";
import { voidFiado } from "@/lib/fiados";
import { voidResponse } from "@/lib/fiados-http";
import { route } from "@/lib/route";
import { anulacionSchema } from "@/lib/validators";

export const runtime = "nodejs";

export const POST = route({ action: "fiado.void" }, async ({ user, store, params }, req) => {
  const { reason } = await parseJson(req, anulacionSchema);
  return voidResponse(await voidFiado(store.id, user.id, String((await params).id ?? ""), reason));
});
