import { z } from "zod";
import { normalizePhone } from "@/lib/phone";
import { clientIdField, noteField } from "./common";

const nameField = z
  .string({ required_error: "Escribe el nombre", invalid_type_error: "Escribe el nombre" })
  .trim()
  .min(2, "Escribe el nombre (mínimo 2 letras)")
  .max(80, "El nombre es muy largo (máximo 80 letras)");

/** Celular opcional: vacío → null; si lo escriben, se normaliza (acepta +57, espacios y guiones). */
const phoneField = z
  .string({ invalid_type_error: "El celular no es válido" })
  .trim()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Escribe un celular válido (10 números, empieza por 3)", params: { appCode: "INVALID_PHONE" } });
      return z.NEVER;
    }
    return n;
  });

export const customerCreateSchema = z.object({
  name: nameField,
  phone: phoneField,
  note: noteField,
  clientId: clientIdField.optional(),
});

/** Editar datos / archivar. Todos los campos son opcionales, pero debe venir al menos uno. */
export const customerPatchSchema = z
  .object({
    name: nameField.optional(),
    phone: phoneField.optional(),
    note: noteField.optional(),
    archived: z.boolean({ invalid_type_error: "Dato inválido" }).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "No hay nada que cambiar" });

export type CustomerCreateInput = z.output<typeof customerCreateSchema>;
export type CustomerPatchInput = z.output<typeof customerPatchSchema>;
