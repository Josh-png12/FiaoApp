// GET /api/auth/expired — la sesión ya no vale (revocada, usuario desactivado, vencida).
// Borra la cookie vieja y manda a /login. Existe para romper el bucle que habría entre el middleware
// (que solo mira la firma y mandaría /login → /hoy) y el layout (que valida contra la BD y manda /hoy → /login).
import { NextResponse } from "next/server";
import { route, withoutSessionCookie } from "@/lib/route";

export const runtime = "nodejs";

export const GET = route({ public: true }, async (req) => {
  return withoutSessionCookie(NextResponse.redirect(new URL("/login", req.url)));
});
