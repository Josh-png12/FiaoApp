// =====================================================================
// lib/validators/amount.ts — Monto de entrada (servidor Y navegador). Sin Node.
//
// CONTRATO: el servidor EXIGE el formato canónico de SOLO DÍGITOS (/^(0|[1-9]\d*)$/: sin puntos, sin "$", sin
// espacios) y luego llama a parseAmount() de lib/money.ts (positividad y tope: NUNCA se reimplementan aquí).
// La UI es quien acepta "12.500" o "$12.500" y lo normaliza con normalizeAmountInput() antes de enviar.
// =====================================================================
import Decimal from "decimal.js";
import { z } from "zod";
import { MAX_AMOUNT, formatCOP, parseAmount, parseCOP } from "@/lib/money";

export const CANONICAL_AMOUNT = /^(0|[1-9]\d*)$/;

export type AmountErrorCode = "INVALID" | "NOT_POSITIVE" | "TOO_LARGE";

/** Mensajes cotidianos (sin jerga). */
export const AMOUNT_MESSAGES: Record<AmountErrorCode, string> = {
  INVALID: "Escríbelo así: 12.500",
  NOT_POSITIVE: "El valor tiene que ser mayor que cero",
  TOO_LARGE: `El valor máximo es ${formatCOP(MAX_AMOUNT)}`,
};

export type AmountResult = { ok: true; value: Decimal } | { ok: false; code: AmountErrorCode; message: string };

/** Valida un monto que llega por la API: canónico de dígitos + parseAmount(). */
export function validateAmountString(input: unknown): AmountResult {
  if (typeof input !== "string" || !CANONICAL_AMOUNT.test(input)) {
    return { ok: false, code: "INVALID", message: AMOUNT_MESSAGES.INVALID };
  }
  const r = parseAmount(input);
  if (!r.ok) return { ok: false, code: r.code, message: AMOUNT_MESSAGES[r.code] };
  return { ok: true, value: r.value };
}

/**
 * Para la UI: lo que escribió la persona ("12.500", "$12.500", "12500") → string canónico ("12500"), o null si
 * no se entiende. No valida positividad ni tope (eso lo hace el servidor y, para avisar antes, validateAmountString).
 */
export function normalizeAmountInput(raw: string): string | null {
  const v = parseCOP(raw);
  return v ? v.toFixed(0) : null;
}

/** Campo zod de monto: entra string canónico, sale Decimal ya validado por parseAmount(). */
export const amountField = z
  .string({ required_error: AMOUNT_MESSAGES.INVALID, invalid_type_error: AMOUNT_MESSAGES.INVALID })
  .superRefine((v, ctx) => {
    const r = validateAmountString(v);
    if (!r.ok) ctx.addIssue({ code: z.ZodIssueCode.custom, message: r.message, params: { appCode: `${r.code === "INVALID" ? "INVALID" : r.code}_AMOUNT` } });
  })
  .transform((v) => {
    const r = validateAmountString(v);
    return (r as { ok: true; value: Decimal }).value;
  });
