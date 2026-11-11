// =====================================================================
// lib/pin-policy.ts — Política de PIN (R2 paso 3, docs §5.1). PURO y sin dependencias de Node:
// lo importan el servidor (registro) y el navegador (formulario), así la lista vive en UN solo lugar.
// =====================================================================

export type PinProblem = "FORMAT" | "WEAK";

export type PinCheck = { ok: true } | { ok: false; problem: PinProblem; message: string };

export const PIN_FORMAT_MESSAGE = "El PIN debe tener entre 4 y 6 números";
export const PIN_WEAK_MESSAGE = "Ese PIN es muy fácil de adivinar. Prueba con otro";

/** PIN muy comunes (además de las reglas de patrón). Cualquier largo de 4 a 6 dígitos. */
export const COMMON_PINS: ReadonlySet<string> = new Set([
  // 4 dígitos
  "1004", "2000", "6969", "1122", "2001", "0852", "1379", "7410", "1590", "0987", "1357", "2468",
  "1342", "5683", "1313", "0007", "4545", "2323", "8520", "7894", "1230", "3000", "1000", "5000",
  "2002", "0101", "0202", "1020", "2030", "1235", "1236", "4200", "1478", "3690",
  // 5 y 6 dígitos
  "12345", "54321", "11223", "123456", "654321", "112233", "159753", "147258", "258369", "789456",
  "456456", "696969", "520520", "123321", "159357", "123654", "987654", "147852", "102030", "121314",
  "007007", "159951", "111222", "222333", "369369",
]);

const isAllSame = (p: string) => /^(\d)\1+$/.test(p);

/** Cada dígito es el anterior +1 (o -1), con vuelta 9→0 / 0→9: 1234, 4321, 7890, 3210, 123456. */
function isSequence(p: string): boolean {
  const d = [...p].map(Number);
  const step = (d[1] - d[0] + 10) % 10;
  if (step !== 1 && step !== 9) return false;
  return d.every((x, i) => i === 0 || (x - d[i - 1] + 10) % 10 === step);
}

/** Bloque que se repite: 1212, 123123, 121212, 4545. */
function isRepeatedBlock(p: string): boolean {
  for (let n = 1; n <= p.length / 2; n++) {
    if (p.length % n === 0 && p.slice(0, n).repeat(p.length / n) === p) return true;
  }
  return false;
}

/** Columna central del teclado numérico: 2580 y 0852. */
const isKeypadColumn = (p: string) => p === "2580" || p === "0852";

/** Un año reciente (1950–2030) con 4 dígitos: 1990, 2024, 2025, 2026… */
const isYear = (p: string) => p.length === 4 && Number(p) >= 1950 && Number(p) <= 2030;

/** Los últimos 4, 5 o 6 dígitos del propio celular del usuario. */
const isPhoneTail = (p: string, phone?: string) => !!phone && phone.replace(/\D/g, "").endsWith(p);

export function isTrivialPin(pin: string, ctx: { phone?: string } = {}): boolean {
  return (
    isAllSame(pin) ||
    isSequence(pin) ||
    isRepeatedBlock(pin) ||
    isKeypadColumn(pin) ||
    isYear(pin) ||
    COMMON_PINS.has(pin) ||
    isPhoneTail(pin, ctx.phone)
  );
}

/** Formato: 4 a 6 dígitos numéricos. */
export const hasValidPinFormat = (pin: string) => /^\d{4,6}$/.test(pin);

/** Valida un PIN NUEVO (registro o cambio). Los PIN que ya existen no se tocan: no se usa en el login. */
export function validatePin(pin: string, ctx: { phone?: string } = {}): PinCheck {
  if (!hasValidPinFormat(pin)) return { ok: false, problem: "FORMAT", message: PIN_FORMAT_MESSAGE };
  if (isTrivialPin(pin, ctx)) return { ok: false, problem: "WEAK", message: PIN_WEAK_MESSAGE };
  return { ok: true };
}
