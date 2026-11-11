// POST /api/auth/logout — borra la cookie de ESTE dispositivo. No sube tokenVersion (D1b):
// "cerrar sesión en todos los dispositivos" es otra acción (session.revoke, paso 3).
import { NextResponse } from "next/server";
import { route, withoutSessionCookie } from "@/lib/route";

export const runtime = "nodejs";

export const POST = route({ action: "session.logout" }, async () => {
  return withoutSessionCookie(NextResponse.json({ ok: true }));
});
