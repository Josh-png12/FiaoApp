// =====================================================================
// lib/pin.ts — Hash y verificación del PIN (R2 paso 3, D9/D16). SOLO Node.
//
//   v1: bcrypt(pin)                                        (hashes anteriores al paso 3, sin pepper)
//   v2: bcrypt( base64( HMAC-SHA256(PIN_PEPPER, pin) ) )   costo 10. La salida del HMAC mide 44 caracteres:
//       cabe en el límite de 72 bytes de bcrypt.
//
// Los hashes v1 se verifican como v1 y, si el login es correcto, el llamador los re-hashea a v2 en ese
// mismo login (needsRehash). No hay fecha de corte para v1.
//
// ROTACIÓN del pepper: agregar un pepper nuevo (p. ej. PIN_PEPPER_V3), subir PIN_VERSION_CURRENT a 3 y dejar
// `pepperFor(2)` apuntando al pepper anterior mientras queden usuarios en v2; cada usuario sube de versión
// en su próximo login. Si el pepper se pierde, nadie puede entrar: respáldalo en un gestor de contraseñas.
// =====================================================================
import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";

export const BCRYPT_COST = 10;
export const PIN_VERSION_CURRENT = 2;

/** Hash bcrypt (costo 10) de un valor que no es un PIN real: sirve para igualar el tiempo con un usuario inexistente. */
const DUMMY_HASH = "$2b$10$dB0.7xEx/cEHH/UBXkSNxePGosBKP4KWz5Sn8Wc5hbo95RTo1iQP6";

/** HMAC-SHA256(pepper, pin) en base64 (44 caracteres). */
export function pepperedPin(pin: string, pepper: string): string {
  return createHmac("sha256", pepper).update(pin).digest("base64");
}

/** Pepper de cada versión (hoy solo la 2). Punto único de rotación. */
function pepperFor(version: number, pepper: string): string {
  if (version === 2) return pepper;
  throw new Error(`Versión de hash de PIN sin pepper configurado: ${version}`);
}

/** Hash de la versión vigente (v2). */
export async function hashPin(pin: string, pepper: string): Promise<string> {
  return bcrypt.hash(pepperedPin(pin, pepperFor(PIN_VERSION_CURRENT, pepper)), BCRYPT_COST);
}

export interface PinVerification {
  ok: boolean;
  /** true si el PIN es correcto pero el hash está en una versión anterior a la vigente. */
  needsRehash: boolean;
}

export async function verifyPin(pin: string, hash: string, version: number, pepper: string): Promise<PinVerification> {
  const input = version <= 1 ? pin : pepperedPin(pin, pepperFor(version, pepper));
  const ok = await bcrypt.compare(input, hash);
  return { ok, needsRehash: ok && version < PIN_VERSION_CURRENT };
}

/** Comparación simulada (celular inexistente): mismo HMAC y mismo bcrypt.compare que un v2 real. */
export async function dummyVerify(pin: string, pepper: string): Promise<void> {
  await bcrypt.compare(pepperedPin(pin, pepper), DUMMY_HASH);
}
