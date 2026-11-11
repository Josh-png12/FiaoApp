// POST /api/fiados — "Le fío": venta CREDIT libre (sin productos) a un cliente.
// createdByUserId y storeId salen de la SESIÓN; cualquier userId/storeId/createdBy del body se ignora.
import { parseJson } from "@/lib/api-parse";
import { registerFiado } from "@/lib/fiados";
import { registerResponse } from "@/lib/fiados-http";
import { route } from "@/lib/route";
import { fiadoSchema } from "@/lib/validators";

export const runtime = "nodejs";

export const POST = route({ action: "fiado.create" }, async ({ user, store }, req) => {
  const input = await parseJson(req, fiadoSchema);
  return registerResponse(await registerFiado(store.id, user.id, input));
});
