// Reintento ACOTADO solo para el error de conexión en frío (Neon suspende el cómputo tras ~5 min sin uso
// y tarda unos segundos en despertar). Jamás reintenta fallos de aserción, de SQL ni de restricciones.

const COLD_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);
const COLD_MESSAGES = [
  /can'?t reach database server/i,
  /server has closed the connection/i,
  /terminating connection/i,
  /connection terminated/i,
  /timed out fetching a new connection/i,
  /ECONNRESET|ETIMEDOUT|ECONNREFUSED/,
];

/** ¿Es un error de conexión (frío/caída), y no un fallo real de la prueba? */
export function isColdStartError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { code?: unknown; message?: unknown };
  if (typeof err.code === "string" && COLD_CODES.has(err.code)) return true;
  const msg = typeof err.message === "string" ? err.message : "";
  return COLD_MESSAGES.some((re) => re.test(msg));
}

export interface ColdRetryOptions {
  attempts?: number;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export async function withColdRetry<T>(fn: () => Promise<T>, opts: ColdRetryOptions = {}): Promise<T> {
  const attempts = opts.attempts ?? 4;
  const delayMs = opts.delayMs ?? 3000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= attempts || !isColdStartError(e)) throw e;
      await sleep(delayMs * i);
    }
  }
}
