// Cliente de la API para el NAVEGADOR (componentes "use client"). Traduce los errores a mensajes cotidianos:
//   401 → "Tu sesión terminó. Entra de nuevo" (y la pantalla lleva a /login)
//   403 → "No tienes permiso para esto"
// No inventa estados offline: si no hay red, lo dice y deja reintentar (el clientId del formulario se reutiliza).

export const SESSION_ENDED_MESSAGE = "Tu sesión terminó. Entra de nuevo";
export const FORBIDDEN_MESSAGE = "No tienes permiso para esto";
export const NETWORK_MESSAGE = "No hay conexión. Intenta de nuevo.";
export const GENERIC_MESSAGE = "Algo salió mal. Intenta de nuevo.";

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string; message: string; sessionEnded: boolean };

export async function apiSend<T = Record<string, unknown>>(
  path: string,
  method: "POST" | "PATCH" | "GET",
  body?: unknown
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    return { ok: false, status: 0, code: "NETWORK", message: NETWORK_MESSAGE, sessionEnded: false };
  }
  const data = await res.json().catch(() => null);
  if (res.ok) return { ok: true, status: res.status, data: data as T };
  if (res.status === 401) return { ok: false, status: 401, code: "UNAUTHORIZED", message: SESSION_ENDED_MESSAGE, sessionEnded: true };
  if (res.status === 403) return { ok: false, status: 403, code: "FORBIDDEN", message: FORBIDDEN_MESSAGE, sessionEnded: false };
  const message = typeof data?.error === "string" ? data.error : GENERIC_MESSAGE;
  return { ok: false, status: res.status, code: String(data?.code ?? "ERROR"), message, sessionEnded: false };
}

/** Lleva a /login limpiando la cookie vieja (la ruta pública /api/auth/expired la borra y redirige). */
export function goToLogin(): void {
  window.location.assign("/api/auth/expired");
}
