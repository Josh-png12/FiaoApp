// POST /api/auth/login — teléfono + PIN. Ruta pública (aún no hay sesión).
// Endurecida en R2 paso 3: límite de intentos (429 + Retry-After), PIN con pepper, sin enumeración, auditoría.
import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizePhone } from "@/lib/auth";
import { login } from "@/lib/auth-service";
import { getClientIp } from "@/lib/client-ip";
import { getEnv } from "@/lib/env";
import { jsonError, tooManyRequests } from "@/lib/http";
import { route, withSessionCookie } from "@/lib/route";
import { signToken } from "@/lib/token";

export const runtime = "nodejs";

const schema = z.object({ phone: z.string(), pin: z.string() });

// Mensaje único: celular inexistente, desactivado o PIN incorrecto se ven IGUAL.
const fail = () => jsonError(401, "INVALID_CREDENTIALS", "El celular o el PIN no coinciden");

export const POST = route({ public: true }, async (req) => {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail();

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return fail();

  const result = await login(
    { phone, pin: parsed.data.pin },
    { ip: getClientIp(req.headers, getEnv().trustedIpHeader), userAgent: req.headers.get("user-agent") }
  );
  if (result.kind === "locked") return tooManyRequests(result.retryAfterSeconds);
  if (result.kind === "invalid") return fail();

  const { user } = result;
  const { token, maxAge } = await signToken({ userId: user.id, tokenVersion: user.tokenVersion });
  return withSessionCookie(NextResponse.json({ ok: true, storeName: user.storeName }), token, maxAge);
});
