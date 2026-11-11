// POST /api/auth/register — crea la tienda + usuario DUEÑO y abre sesión. Ruta pública.
// R2 paso 3: política de PIN, hash con pepper (v2), 5 registros/hora por IP, 409 en la carrera por celular.
// El éxito sigue siendo 200 (no se cambia a 201).
import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizePhone } from "@/lib/auth";
import { registerOwnerStore } from "@/lib/auth-service";
import { getClientIp } from "@/lib/client-ip";
import { getEnv } from "@/lib/env";
import { jsonError, tooManyRequests } from "@/lib/http";
import { validatePin } from "@/lib/pin-policy";
import { route, withSessionCookie } from "@/lib/route";
import { signToken } from "@/lib/token";

export const runtime = "nodejs";

const schema = z.object({
  storeName: z.string().min(2).max(80),
  ownerName: z.string().min(2).max(80),
  phone: z.string(),
  pin: z.string(),
});

export const POST = route({ public: true }, async (req) => {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, "BAD_REQUEST", "Datos incompletos");

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return jsonError(400, "INVALID_PHONE", "El número de celular no es válido");

  const pinCheck = validatePin(parsed.data.pin, { phone });
  if (!pinCheck.ok) {
    return jsonError(400, pinCheck.problem === "WEAK" ? "WEAK_PIN" : "INVALID_PIN", pinCheck.message);
  }

  const result = await registerOwnerStore(
    {
      storeName: parsed.data.storeName.trim(),
      ownerName: parsed.data.ownerName.trim(),
      phone,
      pin: parsed.data.pin,
    },
    { ip: getClientIp(req.headers, getEnv().trustedIpHeader), userAgent: req.headers.get("user-agent") }
  );
  if (result.kind === "locked") return tooManyRequests(result.retryAfterSeconds);
  if (result.kind === "phone_taken") {
    return jsonError(409, "PHONE_TAKEN", "Ese celular ya está registrado. Intenta entrar.");
  }

  const { token, maxAge } = await signToken({ userId: result.user.id, tokenVersion: result.user.tokenVersion });
  return withSessionCookie(NextResponse.json({ ok: true, storeName: result.storeName }), token, maxAge);
});
