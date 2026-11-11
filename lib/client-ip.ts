// =====================================================================
// lib/client-ip.ts — IP del cliente (R2 paso 3, docs §5.3). Un solo helper, UN solo header de confianza.
//
// La IP se lee del header que declara TRUSTED_IP_HEADER, según el hosting. NUNCA x-forwarded-for a ciegas:
// el cliente puede mandarlo con valores falsos para esquivar los límites.
//
//   Hosting                  TRUSTED_IP_HEADER   Condición para confiar
//   VPS + Nginx              x-real-ip           Nginx lo SOBRESCRIBE: `proxy_set_header X-Real-IP $remote_addr;`
//                                                y Node escucha solo en 127.0.0.1.
//   Cloudflare + Nginx       cf-connecting-ip    Nginx solo acepta conexiones desde rangos de Cloudflare.
//   Vercel                   x-real-ip           Vercel lo fija con la IP real (no la pone el cliente);
//                                                en x-forwarded-for Vercel también sobrescribe el del cliente.
//   Heroku                   x-forwarded-for     El router de Heroku AÑADE la IP real AL FINAL de la lista;
//                                                por eso se toma la ÚLTIMA entrada, nunca la primera.
//   Desarrollo / pruebas     (opcional)          Sin header → "unknown" (límites más estrictos).
//
// Si el header falta o no es una IP válida, devuelve "unknown": un cubo compartido con límites MÁS estrictos,
// y el login/registro lo anotan en AuthEvent (meta.ipUnknown).
// =====================================================================
import { isIP } from "node:net";

export const UNKNOWN_IP = "unknown";

type HeadersLike = { get(name: string): string | null };

/** Quita el puerto (`1.2.3.4:5678`, `[::1]:80`) y corchetes. */
function stripPort(v: string): string {
  const bracket = /^\[([^\]]+)\](?::\d+)?$/.exec(v);
  if (bracket) return bracket[1];
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(v)) return v.slice(0, v.lastIndexOf(":"));
  return v;
}

export function getClientIp(headers: HeadersLike, trustedHeader: string): string {
  if (!trustedHeader) return UNKNOWN_IP;
  const raw = headers.get(trustedHeader);
  if (!raw) return UNKNOWN_IP;
  const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
  const last = parts[parts.length - 1]; // la entrada que añadió NUESTRO proxy
  if (!last) return UNKNOWN_IP;
  const ip = stripPort(last);
  return isIP(ip) ? ip.toLowerCase() : UNKNOWN_IP;
}

// ---- Aviso de configuración (producción) ----
const WARN_INTERVAL_MS = 60 * 60 * 1000;
let lastWarnAt = -Infinity;

/**
 * En PRODUCCIÓN, si llegó una petición con IP "unknown" (TRUSTED_IP_HEADER ausente o mal configurado), emite como
 * máximo UN console.warn por hora, sin datos de usuario. Devuelve true si avisó. Fuera de producción no hace nada.
 */
export function warnUnknownIpOnce(
  opts: { now?: number; production?: boolean; warn?: (msg: string) => void } = {}
): boolean {
  const production = opts.production ?? process.env.NODE_ENV === "production";
  if (!production) return false;
  const now = opts.now ?? Date.now();
  if (now - lastWarnAt < WARN_INTERVAL_MS) return false;
  lastWarnAt = now;
  (opts.warn ?? console.warn)(
    "[auth] La IP del cliente llegó como \"unknown\": revisa TRUSTED_IP_HEADER y el proxy (límites por IP degradados)."
  );
  return true;
}

/** Solo para pruebas. */
export function resetUnknownIpWarning(): void {
  lastWarnAt = -Infinity;
}
