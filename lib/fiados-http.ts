// Traduce los resultados de lib/fiados.ts a respuestas HTTP con el formato único { error, code }.
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { formatCOP } from "@/lib/money";
import type { RegisterResult, VoidResult } from "@/lib/fiados";

export const notFoundCustomer = () => jsonError(404, "NOT_FOUND", "No encontramos a ese cliente");
export const notFoundMovement = () => jsonError(404, "NOT_FOUND", "No encontramos ese movimiento");

export const exceedsMessage = (balance: string) =>
  Number(balance) > 0 ? `Este cliente solo te debe ${formatCOP(balance)}` : "Este cliente no te debe nada";

export function registerResponse(r: RegisterResult): NextResponse {
  switch (r.kind) {
    case "ok":
      // 201 si se creó; 200 si el clientId ya existía (reintento): se devuelve el mismo movimiento sin duplicar.
      return NextResponse.json(
        { ok: true, created: r.created, movement: r.movement, balance: r.balance },
        { status: r.created ? 201 : 200 }
      );
    case "not_found":
      return notFoundCustomer();
    case "archived":
      return jsonError(409, "CUSTOMER_ARCHIVED", "Este cliente está archivado. Reactívalo para fiarle o recibirle abonos.");
    case "exceeds":
      return jsonError(409, "EXCEEDS_BALANCE", exceedsMessage(r.balance));
  }
}

export function voidResponse(r: VoidResult): NextResponse {
  switch (r.kind) {
    case "ok":
      return NextResponse.json({ ok: true, balance: r.balance });
    case "not_found":
      return notFoundMovement();
    case "already_voided":
      return jsonError(409, "ALREADY_VOIDED", "Este movimiento ya está anulado.");
    case "would_go_negative":
      return jsonError(
        409,
        "WOULD_GO_NEGATIVE",
        "Este cliente ya abonó más de lo que quedaría debiendo. Anula primero los abonos que correspondan."
      );
  }
}
