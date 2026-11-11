import { z } from "zod";

export const VOID_REASON_MIN = 3;
export const VOID_REASON_MAX = 200;

/** Anular (fiado o abono): el motivo es obligatorio, de 3 a 200 caracteres. */
export const anulacionSchema = z.object({
  reason: z
    .string({ required_error: "Cuéntanos por qué lo anulas", invalid_type_error: "Cuéntanos por qué lo anulas" })
    .trim()
    .min(VOID_REASON_MIN, "Cuéntanos por qué lo anulas (mínimo 3 letras)")
    .max(VOID_REASON_MAX, "El motivo es muy largo (máximo 200 letras)"),
});

export type AnulacionInput = z.output<typeof anulacionSchema>;
