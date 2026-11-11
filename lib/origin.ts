// =====================================================================
// lib/origin.ts — Validación de Origin en peticiones que modifican (defensa CSRF, R2 paso 2).
// Sin base de datos: corre en el middleware (Edge).
//
// Se aplica a POST/PUT/PATCH/DELETE sobre /api/**. La cookie de sesión es SameSite=Lax, que ya
// impide enviarla en POST entre sitios; esta validación es la segunda capa.
//
// HOST ESPERADO, POR ENTORNO:
//   - Variable APP_ORIGINS (opcional): lista de orígenes completos separados por coma, p. ej.
//       APP_ORIGINS=https://fiao.midominio.com
//       APP_ORIGINS=https://fiao.midominio.com,https://www.fiao.midominio.com
//     Si está definida, el Origin debe coincidir EXACTAMENTE (esquema + host + puerto) con uno de ellos.
//     Recomendada en producción (VPS con Nginx): fija el dominio real sin depender de cabeceras del proxy.
//   - Si NO está definida (desarrollo local, pruebas): se compara el host (host:puerto) del Origin con la
//     cabecera Host de la propia petición, ignorando el esquema (detrás de un proxy que termina TLS el
//     esquema interno puede ser http aunque el navegador use https). Nginx debe reenviar el Host original
//     (`proxy_set_header Host $host;`).
// Un navegador siempre manda Origin en POST/PUT/PATCH/DELETE con fetch/formularios: si falta, o es "null",
// se rechaza.
// =====================================================================

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isMutatingMethod(method: string): boolean {
  return MUTATING.has(method.toUpperCase());
}

/** Orígenes permitidos declarados en APP_ORIGINS (normalizados), o null si no hay configuración. */
export function configuredOrigins(env: string | undefined = process.env.APP_ORIGINS): string[] | null {
  if (!env || !env.trim()) return null;
  const list: string[] = [];
  for (const raw of env.split(",")) {
    const v = raw.trim();
    if (!v) continue;
    try {
      list.push(new URL(v).origin);
    } catch {
      // Un valor inválido en la configuración no abre nada: simplemente no cuenta.
    }
  }
  return list;
}

/**
 * ¿El Origin recibido es aceptable? `requestHost` es la cabecera Host de la petición (host:puerto).
 * Devuelve false si falta, es "null" o no coincide.
 */
export function isAllowedOrigin(
  origin: string | null,
  requestHost: string | null,
  allowed: string[] | null = configuredOrigins()
): boolean {
  if (!origin || origin === "null") return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (allowed !== null) return allowed.includes(parsed.origin);
  if (!requestHost) return false;
  return parsed.host.toLowerCase() === requestHost.toLowerCase();
}
