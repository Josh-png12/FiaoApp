// Lectura y validación del body de una ruta: devuelve el dato ya validado o lanza HttpError(400) con el
// mensaje cotidiano del primer problema. Solo para el SERVIDOR (lanza HttpError de lib/http).
import { z } from "zod";
import { HttpError } from "@/lib/http";
import { FALLBACK_MESSAGE } from "@/lib/validators/common";

// Mensaje por defecto en español para cualquier problema sin mensaje propio (zod trae los suyos en inglés).
// Los mensajes explícitos de cada campo (required_error, .min(n, "..."), addIssue) tienen prioridad.
z.setErrorMap(() => ({ message: FALLBACK_MESSAGE }));

export function validate<S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  const appCode = (issue as { params?: { appCode?: string } }).params?.appCode;
  throw new HttpError(400, appCode ?? "BAD_REQUEST", issue?.message || FALLBACK_MESSAGE);
}

export async function parseJson<S extends z.ZodTypeAny>(req: Request, schema: S): Promise<z.output<S>> {
  const body = await req.json().catch(() => undefined);
  if (body === undefined || body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "BAD_REQUEST", FALLBACK_MESSAGE);
  }
  return validate(schema, body);
}
