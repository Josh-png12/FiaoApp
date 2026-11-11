// POST /api/abonos — "Abonó": pago contra el SALDO GENERAL del cliente. No puede superar el saldo actual.
// createdByUserId y storeId salen de la SESIÓN; cualquier userId/storeId/createdBy del body se ignora.
import { parseJson } from "@/lib/api-parse";
import { registerAbono } from "@/lib/fiados";
import { registerResponse } from "@/lib/fiados-http";
import { route } from "@/lib/route";
import { abonoSchema } from "@/lib/validators";

export const runtime = "nodejs";

export const POST = route({ action: "payment.create" }, async ({ user, store }, req) => {
  const input = await parseJson(req, abonoSchema);
  return registerResponse(await registerAbono(store.id, user.id, input));
});
