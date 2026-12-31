// GET /api/negocio?periodo=dia|semana|mes&atras=N — cómo va la tienda (solo dueño). La tienda sale de la sesión.
import { NextResponse } from "next/server";
import { HttpError } from "@/lib/http";
import { resumenDelNegocio } from "@/lib/negocio";
import { MAX_ATRAS, PERIODOS_NEGOCIO, type PeriodoNegocio } from "@/lib/periodos";
import { route } from "@/lib/route";

export const runtime = "nodejs";

export const GET = route({ action: "stats.read" }, async ({ store }, req) => {
  const query = new URL(req.url).searchParams;
  const periodo = query.get("periodo") ?? "semana";
  const atras = query.get("atras") ?? "0";
  if (!(PERIODOS_NEGOCIO as readonly string[]).includes(periodo) || !/^\d{1,3}$/.test(atras) || Number(atras) > MAX_ATRAS) {
    throw new HttpError(400, "BAD_REQUEST", "Ese filtro no es válido");
  }
  return NextResponse.json(await resumenDelNegocio(store.id, periodo as PeriodoNegocio, Number(atras)));
});
