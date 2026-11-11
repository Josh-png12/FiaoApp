// Piezas comunes de los validadores (servidor y navegador).
import { z } from "zod";

/** UUID v4 generado en el dispositivo (clientId para idempotencia). */
export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const clientIdField = z
  .string({ required_error: "Falta el identificador del movimiento", invalid_type_error: "Identificador inválido" })
  .regex(UUID_V4, "Identificador inválido");

export const idField = z
  .string({ required_error: "Falta el cliente", invalid_type_error: "Cliente inválido" })
  .min(1, "Falta el cliente")
  .max(64, "Cliente inválido");

/** Nota opcional (máx. 200): vacía → null. */
export const noteField = z
  .string({ invalid_type_error: "La nota no es válida" })
  .trim()
  .max(200, "La nota es muy larga (máximo 200 letras)")
  .nullish()
  .transform((v) => (v ? v : null));

export const FALLBACK_MESSAGE = "Revisa los datos e intenta de nuevo";
