// =====================================================================
// lib/token.ts — Token de sesión (R2 paso 2, docs/R2-AUTENTICACION.md §4.1).
//
// Módulo SIN base de datos y SIN next/headers: corre igual en el middleware (Edge) y en Node.
// El token lleva SOLO lo mínimo para identificar la sesión:
//   sub     = id del usuario
//   tv      = tokenVersion del usuario al iniciar sesión (revocación: si no coincide con la BD, no vale)
//   auth_at = momento del login original (segundos). Fija el tope absoluto de la sesión.
//   iat/exp = estándar.
// El rol, el nombre y la tienda NUNCA van en el token: se leen siempre de la BD en cada petición.
//
// Vigencia (D2): 30 días deslizantes, con tope de 90 días desde el login original.
// Renovación: solo cuando falta menos de la mitad de la vigencia, y nunca más allá del tope.
// =====================================================================
import { SignJWT, jwtVerify } from "jose";

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 días
export const SESSION_MAX_SECONDS = 90 * 24 * 60 * 60; // tope absoluto desde el login original
const RENEW_WHEN_LEFT_SECONDS = SESSION_TTL_SECONDS / 2; // renovar si falta menos de la mitad

/** En producción el nombre lleva el prefijo __Host- (exige Secure, Path=/ y sin Domain). */
export function sessionCookieName(production: boolean): string {
  return production ? "__Host-fiao_session" : "fiao_session";
}
export const SESSION_COOKIE = sessionCookieName(process.env.NODE_ENV === "production");

export interface TokenClaims {
  userId: string;
  tokenVersion: number;
  /** Login original, en segundos Unix. */
  authAt: number;
  iat: number;
  exp: number;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Falta JWT_SECRET en variables de entorno");
  if (process.env.NODE_ENV === "production" && secret.length < 32) {
    throw new Error("JWT_SECRET debe tener al menos 32 caracteres en producción");
  }
  return new TextEncoder().encode(secret);
}

/** Vencimiento de un token emitido ahora: 30 días, sin pasar del tope de 90 días desde el login. */
function expiryFor(now: number, authAt: number): number {
  return Math.min(now + SESSION_TTL_SECONDS, authAt + SESSION_MAX_SECONDS);
}

export interface SignedToken {
  token: string;
  /** Segundos de vida de la cookie (hasta el vencimiento del token). */
  maxAge: number;
}

/** Emite un token. `authAt` se omite en un login nuevo y se conserva al renovar. */
export async function signToken(input: {
  userId: string;
  tokenVersion: number;
  authAt?: number;
  now?: number;
}): Promise<SignedToken> {
  const now = input.now ?? nowSeconds();
  const authAt = input.authAt ?? now;
  const exp = expiryFor(now, authAt);
  const token = await new SignJWT({ tv: input.tokenVersion, auth_at: authAt })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(input.userId)
    .setIssuedAt(now)
    .setExpirationTime(exp)
    .sign(getSecret());
  return { token, maxAge: exp - now };
}

/**
 * Verifica firma, vencimiento y forma del token. Devuelve null si algo no cuadra.
 * Los tokens anteriores a R2 (sin `tv`/`auth_at`, con role/name) quedan inválidos: obligan a volver a entrar (D11).
 */
export async function verifyToken(token: string, now: number = nowSeconds()): Promise<TokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      algorithms: ["HS256"],
      currentDate: new Date(now * 1000),
    });
    const { sub, tv, auth_at: authAt, iat, exp } = payload as Record<string, unknown>;
    if (typeof sub !== "string" || sub.length === 0) return null;
    if (typeof tv !== "number" || !Number.isInteger(tv) || tv < 0) return null;
    if (typeof authAt !== "number" || !Number.isInteger(authAt)) return null;
    if (typeof iat !== "number" || typeof exp !== "number") return null;
    // Tope absoluto: ningún token vale más de 90 días desde el login original.
    if (exp > authAt + SESSION_MAX_SECONDS || now >= authAt + SESSION_MAX_SECONDS) return null;
    return { userId: sub, tokenVersion: tv, authAt, iat, exp };
  } catch {
    return null;
  }
}

/** ¿Toca renovar? Solo si falta menos de la mitad de la vigencia y todavía hay margen antes del tope. */
export function renewalDue(claims: TokenClaims, now: number = nowSeconds()): boolean {
  const left = claims.exp - now;
  if (left >= RENEW_WHEN_LEFT_SECONDS) return false;
  return expiryFor(now, claims.authAt) > claims.exp; // si ya está en el tope, renovar no extiende nada
}

/** Renueva conservando `tv` y el login original. Devuelve null si no toca renovar. */
export async function renewToken(claims: TokenClaims, now: number = nowSeconds()): Promise<SignedToken | null> {
  if (!renewalDue(claims, now)) return null;
  return signToken({ userId: claims.userId, tokenVersion: claims.tokenVersion, authAt: claims.authAt, now });
}

export interface SessionCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
}

/** httpOnly, Secure en producción, SameSite=Lax (los enlaces desde WhatsApp son navegaciones externas). */
export function sessionCookieOptions(
  maxAge: number,
  production: boolean = process.env.NODE_ENV === "production"
): SessionCookieOptions {
  return { httpOnly: true, secure: production, sameSite: "lax", path: "/", maxAge };
}
