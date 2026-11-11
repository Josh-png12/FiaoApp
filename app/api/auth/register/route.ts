// POST /api/auth/register — crea la tienda + usuario DUEÑO y abre sesión. Ruta pública.
import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidPin, normalizePhone } from "@/lib/auth";
import { registerOwnerStore } from "@/lib/auth-service";
import { jsonError } from "@/lib/http";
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
  if (!isValidPin(parsed.data.pin)) {
    return jsonError(400, "INVALID_PIN", "El PIN debe tener entre 4 y 6 números");
  }

  const result = await registerOwnerStore({
    storeName: parsed.data.storeName.trim(),
    ownerName: parsed.data.ownerName.trim(),
    phone,
    pin: parsed.data.pin,
  });
  if (result.kind === "phone_taken") {
    return jsonError(409, "PHONE_TAKEN", "Ese celular ya está registrado. Intenta entrar.");
  }

  const { token, maxAge } = await signToken({ userId: result.user.id, tokenVersion: result.user.tokenVersion });
  return withSessionCookie(NextResponse.json({ ok: true, storeName: result.storeName }), token, maxAge);
});
