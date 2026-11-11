// =====================================================================
// lib/env.ts — Variables de entorno de seguridad (R2 paso 3). Comprobaciones simples, sin zod.
//
// Solo Node (el middleware no importa este archivo). NO se valida al importar: `next build` corre con
// NODE_ENV=production y sin secretos. La validación de arranque la hace instrumentation.ts (assertEnv),
// y getEnv() vuelve a validar al primer uso en una petición.
//
// Variables:
//   JWT_SECRET        firma del token de sesión.
//   PIN_PEPPER        pepper del PIN: bcrypt(HMAC-SHA256(PIN_PEPPER, pin)), pinHashVersion = 2.
//                     ⚠ Si se pierde, NADIE puede iniciar sesión (habría que resetear todos los PIN).
//                       Respáldalo en un gestor de contraseñas. Rotación: ver lib/pin.ts (PIN_VERSION).
//   IP_HASH_KEY       clave propia para el HMAC de la IP y del celular en la bitácora (AuthEvent).
//   TRUSTED_IP_HEADER header del que se lee la IP del cliente (x-real-ip, cf-connecting-ip, x-forwarded-for…).
//   APP_ORIGINS       orígenes permitidos para POST/PUT/PATCH/DELETE (defensa CSRF).
// En producción las cinco son OBLIGATORIAS; JWT_SECRET, PIN_PEPPER e IP_HASH_KEY deben ser distintas entre sí.
// =====================================================================

export interface AppEnv {
  jwtSecret: string;
  pinPepper: string;
  ipHashKey: string;
  /** Nombre del header de confianza en minúsculas, o "" si no está configurado (solo fuera de producción). */
  trustedIpHeader: string;
  appOrigins: string[];
}

const MIN_SECRET = 32;
const HEADER_NAME = /^[a-z0-9][a-z0-9-]*$/i;

type Source = Record<string, string | undefined>;

/** Lista de problemas (vacía si todo está bien). Nunca incluye los valores, solo los nombres. */
export function envProblems(src: Source, production: boolean): string[] {
  const p: string[] = [];
  const need = (name: string, min = 1) => {
    const v = src[name]?.trim();
    if (!v) return p.push(`Falta ${name}`), false;
    if (v.length < min) return p.push(`${name} es demasiado corta (mínimo ${min} caracteres)`), false;
    return true;
  };
  const jwt = need("JWT_SECRET", production ? MIN_SECRET : 1);
  const pepper = need("PIN_PEPPER", MIN_SECRET);
  const ipKey = need("IP_HASH_KEY", MIN_SECRET);
  if (jwt && pepper && src.JWT_SECRET === src.PIN_PEPPER) p.push("PIN_PEPPER debe ser distinta de JWT_SECRET");
  if (ipKey && pepper && src.IP_HASH_KEY === src.PIN_PEPPER) p.push("IP_HASH_KEY debe ser distinta de PIN_PEPPER");
  if (jwt && ipKey && src.IP_HASH_KEY === src.JWT_SECRET) p.push("IP_HASH_KEY debe ser distinta de JWT_SECRET");

  const hdr = src.TRUSTED_IP_HEADER?.trim();
  if (hdr && !HEADER_NAME.test(hdr)) p.push("TRUSTED_IP_HEADER no es un nombre de header válido");
  if (production && !hdr) p.push("Falta TRUSTED_IP_HEADER");

  const origins = (src.APP_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (production && origins.length === 0) p.push("Falta APP_ORIGINS");
  for (const o of origins) {
    try {
      const u = new URL(o);
      if (u.origin !== o) p.push("APP_ORIGINS debe tener orígenes sin ruta ni barra final");
    } catch {
      p.push("APP_ORIGINS contiene un origen inválido");
    }
  }
  return p;
}

export class EnvError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Configuración de entorno inválida: ${problems.join("; ")}`);
    this.name = "EnvError";
  }
}

export function loadEnv(src: Source = process.env, production = process.env.NODE_ENV === "production"): AppEnv {
  const problems = envProblems(src, production);
  if (problems.length) throw new EnvError(problems);
  return {
    jwtSecret: src.JWT_SECRET!.trim(),
    pinPepper: src.PIN_PEPPER!.trim(),
    ipHashKey: src.IP_HASH_KEY!.trim(),
    trustedIpHeader: (src.TRUSTED_IP_HEADER ?? "").trim().toLowerCase(),
    appOrigins: (src.APP_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  };
}

let cached: AppEnv | undefined;
/** Configuración validada (memoizada). Lanza EnvError si falta algo. */
export function getEnv(): AppEnv {
  return (cached ??= loadEnv());
}

/** Para el arranque (instrumentation.ts): en producción NO se arranca con la configuración incompleta. */
export function assertEnv(): void {
  getEnv();
}

/** Solo para pruebas. */
export function resetEnvCache(): void {
  cached = undefined;
}
