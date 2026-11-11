// POST /api/auth/login — teléfono + PIN. Ruta pública (aún no hay sesión).
import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizePhone } from "@/lib/auth";
import { authenticate } from "@/lib/auth-service";
import { jsonError } from "@/lib/http";
import { route, withSessionCookie } from "@/lib/route";
import { signToken } from "@/lib/token";

export const runtime = "nodejs";

const schema = z.object({ phone: z.string(), pin: z.string() });

// Mensaje único para no revelar si el teléfono existe.
const fail = () => jsonError(401, "INVALID_CREDENTIALS", "Celular o PIN incorrecto");

export const POST = route({ public: true }, async (req) => {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail();

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return fail();

  const user = await authenticate(phone, parsed.data.pin);
  if (!user) return fail();

  const { token, maxAge } = await signToken({ userId: user.id, tokenVersion: user.tokenVersion });
  return withSessionCookie(NextResponse.json({ ok: true, storeName: user.storeName }), token, maxAge);
});
