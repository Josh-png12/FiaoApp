// Texto de espera para el tendero ("5 minutos", "1 minuto"). Puro: lo usan el servidor y el navegador.
export function waitText(retryAfterSeconds: number): string {
  const min = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `${min} ${min === 1 ? "minuto" : "minutos"}`;
}

/** Mensaje de bloqueo (429), con los minutos tomados de Retry-After. */
export function rateLimitedMessage(retryAfterSeconds: number): string {
  return `Demasiados intentos. Intenta de nuevo en ${waitText(retryAfterSeconds)}`;
}

/** Lee Retry-After (segundos) de una respuesta; 5 minutos si falta o no es un número. */
export function retryAfterFrom(res: { headers: { get(name: string): string | null } }): number {
  const n = Number(res.headers.get("Retry-After"));
  return Number.isFinite(n) && n > 0 ? Math.ceil(n) : 300;
}
