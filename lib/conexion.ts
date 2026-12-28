// La base de datos (Neon) puede estar dormida. Se reintentan SOLO errores de conexión y SOLO en lecturas: cada lectura
// lo pide envolviéndose en leer(). Las escrituras nunca se reintentan en el servidor (algunas usan las mismas funciones
// crudas de Prisma, así que no se puede decidir en bloque). Sin imports: lib/http.ts también corre en el Edge.

const CODIGOS = ["P1001", "P1002", "P1008", "P1017", "P2024"];
const MENSAJES = /Can't reach database server|Server has closed the connection|Timed out fetching a new connection/;

export function esErrorDeConexion(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const codigo = (e as { code?: unknown; errorCode?: unknown }).code ?? (e as { errorCode?: unknown }).errorCode;
  if (typeof codigo === "string" && CODIGOS.includes(codigo)) return true;
  // Sin código al arrancar el cliente. Con otro código (clave errada, base inexistente) reintentar no sirve.
  if (e.name === "PrismaClientInitializationError" && !codigo) return true;
  return MENSAJES.test(e.message);
}

export interface Reintentos {
  /** Pausa antes de cada reintento; su largo es el número de reintentos. */
  esperas?: number[];
  /** Pasado este tiempo desde el primer intento no se empieza otro. */
  totalMs?: number;
  ahora?: () => number;
  dormir?: (ms: number) => Promise<unknown>;
}

export async function leer<T>(consulta: () => PromiseLike<T>, o: Reintentos = {}): Promise<T> {
  const { esperas = [500, 1500], totalMs = 12_000, ahora = Date.now, dormir = (ms) => new Promise((ok) => setTimeout(ok, ms)) } = o;
  const inicio = ahora();
  for (let n = 0; ; n++) {
    try {
      return await consulta();
    } catch (e) {
      const espera = esperas[n];
      if (!esErrorDeConexion(e) || espera === undefined || ahora() - inicio + espera >= totalMs) throw e;
      await dormir(espera);
    }
  }
}
