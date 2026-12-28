// =====================================================================
// lib/auth.ts — Sesión validada contra la BD (R2 paso 2, docs/R2-AUTENTICACION.md §4).
// SOLO Node (usa Prisma): el middleware (Edge) usa lib/token.ts y no importa este archivo.
//
// Reparto:
//   - lib/token.ts  : firma, vencimiento, renovación y cookie. Sin BD.
//   - lib/auth.ts   : resolveSession() = UNA lectura por PK (usuario + tienda) y las reglas de revocación.
//   - lib/route.ts  : envoltorio obligatorio de los route handlers (sesión + rol + db de la tienda).
//
// El rol y el nombre salen SIEMPRE de la BD, nunca del token.
// =====================================================================
import { cache } from "react";
import { cookies } from "next/headers";
import { leer } from "@/lib/conexion";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, verifyToken, type TokenClaims } from "@/lib/token";
import type { Role } from "@/lib/permissions";

export { SESSION_COOKIE } from "@/lib/token";

export interface SessionUser {
  id: string;
  name: string;
  role: Role;
  mustChangePin: boolean;
}

export interface SessionStore {
  id: string;
  name: string;
  code: string;
}

export interface Session {
  user: SessionUser;
  store: SessionStore;
  /** Claims del token con el que se resolvió (para quien necesite saber cuándo expira). */
  claims: TokenClaims;
}

/**
 * Valida un token contra la BD con UNA sola lectura por PK (User + Store en un solo viaje):
 *   - firma, vencimiento y forma (lib/token.ts)
 *   - el usuario existe y está activo, y su tienda también
 *   - el tokenVersion del token es el vigente (si subió, la sesión se revocó)
 * Devuelve null ante cualquier fallo; nunca explica por qué (no se filtra el motivo).
 */
export async function resolveSession(token: string): Promise<Session | null> {
  const claims = await verifyToken(token);
  if (!claims) return null;

  const u = await leer(() => prisma.user.findUnique({
    relationLoadStrategy: "join", // User + Store en UNA consulta (por defecto Prisma hace dos)
    where: { id: claims.userId },
    select: {
      id: true,
      name: true,
      role: true,
      isActive: true,
      tokenVersion: true,
      mustChangePin: true,
      store: { select: { id: true, name: true, code: true, isActive: true } },
    },
  }));
  if (!u || !u.isActive || !u.store.isActive) return null;
  if (u.tokenVersion !== claims.tokenVersion) return null;

  return {
    user: { id: u.id, name: u.name, role: u.role, mustChangePin: u.mustChangePin },
    store: { id: u.store.id, name: u.store.name, code: u.store.code },
    claims,
  };
}

/**
 * Sesión del request actual para server components (layouts y páginas). Memoizada por render con
 * React.cache: layout y página comparten UNA sola lectura a la BD. Los route handlers NO usan esto:
 * pasan por route() (lib/route.ts), que lee la cookie del propio request.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return resolveSession(token);
});

export { normalizePhone } from "@/lib/phone";

