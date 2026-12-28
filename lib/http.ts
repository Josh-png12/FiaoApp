// =====================================================================
// lib/http.ts — Formato de error ÚNICO para toda la API (se reutiliza en el Sprint 1).
//   { "error": "<mensaje en español para mostrar>", "code": "<CODIGO_ESTABLE>" }
// `error` conserva el nombre que ya leen las pantallas; `code` es para lógica de cliente y tests.
// Sin base de datos: sirve también en el middleware (Edge).
// =====================================================================
import { NextResponse } from "next/server";
import { esErrorDeConexion } from "@/lib/conexion";
import { rateLimitedMessage } from "@/lib/wait-text";

export interface ErrorBody {
  error: string;
  code: string;
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    /** Datos que la pantalla necesita para actualizarse (van junto a error y code). */
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const unauthorized = (message = "No autorizado") => new HttpError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "No tienes permiso para hacer esto") =>
  new HttpError(403, "FORBIDDEN", message);
export const badRequest = (message: string, code = "BAD_REQUEST") => new HttpError(400, code, message);

export function jsonError(
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>
): NextResponse<ErrorBody> {
  return NextResponse.json({ error: message, code }, { status, headers });
}

/** 429 con Retry-After (segundos). Mismo mensaje exista o no la cuenta. */
export function tooManyRequests(retryAfterSeconds: number): NextResponse<ErrorBody> {
  return jsonError(429, "RATE_LIMITED", rateLimitedMessage(retryAfterSeconds), {
    "Retry-After": String(retryAfterSeconds),
  });
}

/** Convierte un error en la respuesta única. Lo desconocido es 500 genérico (nunca se filtra el detalle). */
export function errorResponse(e: unknown): NextResponse<ErrorBody> {
  if (e instanceof HttpError) {
    if (e.details) return NextResponse.json({ ...e.details, error: e.message, code: e.code }, { status: e.status });
    return jsonError(e.status, e.code, e.message);
  }
  console.error("[api] error no controlado:", e instanceof Error ? e.name : typeof e);
  // Base de datos dormida o caída: las pantallas lo tratan como "sin respuesta" y la sesión no se toca.
  if (esErrorDeConexion(e)) return jsonError(503, "DB_UNAVAILABLE", "Estamos abriendo la tienda. Espera un momento e intenta de nuevo.");
  return jsonError(500, "INTERNAL", "Algo salió mal. Intenta de nuevo.");
}
