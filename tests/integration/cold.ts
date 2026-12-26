// Reintento ACOTADO solo para errores de CONEXIÓN (arranque en frío, red caída, conexión cortada).
// Jamás reintenta fallos de aserción, de SQL ni de restricciones. Cada reintento deja un aviso en la salida:
// si el arnés está reintentando, hay que verlo.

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
  if (typeof err.code === "string") {
    if (COLD_CODES.has(err.code)) return true;
    // Otro código de Prisma (P2002, P2003, P2028…) es un fallo real aunque su mensaje, que incluye líneas
    // del código fuente, mencione algo parecido a una conexión. P2010 (SQL crudo) sí se mira por mensaje.
    if (/^P\d{4}$/.test(err.code) && err.code !== "P2010") return false;
  }
  const msg = typeof err.message === "string" ? err.message : "";
  return COLD_MESSAGES.some((re) => re.test(msg));
}

export interface ColdRetryOptions {
  attempts?: number;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, error: unknown) => void;
}

/** Solo el código: el mensaje de Prisma trae el host y no debe salir en los registros. */
function warnRetry(attempt: number, error: unknown) {
  const code = (error as { code?: unknown }).code;
  console.warn(`[arnés] error de conexión (${typeof code === "string" ? code : "sin código"}); reintento ${attempt}`);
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
      (opts.onRetry ?? warnRetry)(i, e);
      await sleep(delayMs * i);
    }
  }
}

/**
 * Inserción de siembra, repetible sin duplicar. La fila lleva un id fijado por quien llama: si la conexión se cae
 * DESPUÉS de que la BD guardó, el reintento choca con P2002 y se da por hecho. Un P2002 en el primer intento
 * es un choque real y se propaga.
 */
export async function insertWithColdRetry(insert: () => PromiseLike<unknown>, opts: ColdRetryOptions = {}): Promise<void> {
  let attempt = 0;
  await withColdRetry(async () => {
    attempt++;
    try {
      await insert();
    } catch (e) {
      if (attempt > 1 && (e as { code?: unknown }).code === "P2002") return;
      throw e;
    }
  }, opts);
}
