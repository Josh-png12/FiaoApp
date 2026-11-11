// =====================================================================
// lib/audit.ts — Auditoría de autenticación (AuthEvent, R2 paso 3, D13/D14). SOLO Node.
//
// QUÉ SE GUARDA: tipo, ok, storeId/userId (si hay), HMAC de la IP (ipHash), userAgent recortado y un `meta`
// con datos no sensibles. QUÉ NO: jamás PIN (ni hash), token, cookie, cuerpo de la petición ni la IP en claro.
//
// El CELULAR: nunca en claro. En `meta` van `acct` (HMAC-SHA256 con IP_HASH_KEY del celular normalizado,
// sirve para correlacionar intentos) y `phoneLast4` (solo los últimos 4 dígitos, para que el dueño reconozca
// "su" número). Nada de esto va a la consola.
//
// Eventos usados en el paso 3: LOGIN_OK, LOGIN_FAIL, LOGIN_LOCKED (login y registro bloqueados; meta.scope),
// STORE_REGISTERED. El re-hash de v1 a v2 queda como `meta.rehashedToV2` en el LOGIN_OK (no hay tipo propio
// en el enum; añadirlo requeriría una migración y no aporta más que ese dato).
// =====================================================================
import { createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getEnv } from "@/lib/env";

const UA_MAX = 200;

export function hmacHex(key: string, value: string): string {
  return createHmac("sha256", key).update(value).digest("hex");
}

/** HMAC de la IP (con IP_HASH_KEY). Es también lo que se usa como parte de las claves de RateLimit. */
export const hashIp = (ip: string, key = getEnv().ipHashKey) => hmacHex(key, `ip:${ip}`);

/** HMAC del celular normalizado (con IP_HASH_KEY). */
export const hashAccount = (phone: string, key = getEnv().ipHashKey) => hmacHex(key, `phone:${phone}`);

export const phoneLast4 = (phone: string) => phone.replace(/\D/g, "").slice(-4);

export const trimUserAgent = (ua: string | null | undefined): string | null =>
  ua ? ua.slice(0, UA_MAX) : null;

export interface AuditEntry {
  type: "LOGIN_OK" | "LOGIN_FAIL" | "LOGIN_LOCKED" | "STORE_REGISTERED";
  ok: boolean;
  storeId?: string | null;
  userId?: string | null;
  ipHash?: string | null;
  userAgent?: string | null;
  meta?: Prisma.InputJsonValue;
}

/** Registra un evento. Un fallo al auditar NO debe tumbar el login: se traga el error (sin imprimir datos). */
export async function recordAuthEvent(e: AuditEntry): Promise<void> {
  try {
    await prisma.authEvent.create({
      data: {
        type: e.type,
        ok: e.ok,
        storeId: e.storeId ?? null,
        userId: e.userId ?? null,
        ipHash: e.ipHash ?? null,
        userAgent: trimUserAgent(e.userAgent),
        meta: e.meta ?? undefined,
      },
    });
  } catch {
    console.error("[audit] no se pudo registrar el evento", e.type);
  }
}
