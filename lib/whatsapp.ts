// Recordatorio de cobro por WhatsApp (deep link wa.me). Respetuoso y sin presión. Puro: sirve en servidor y navegador.
import { formatCOP } from "@/lib/money";

/** Mensaje de recordatorio: tono amable, sin amenazas ni plazos. */
export function reminderMessage(opts: { name: string; store: string; balance: string | number }): string {
  return `Hola ${opts.name}, te escribo de ${opts.store}. Te recuerdo que queda un saldo de ${formatCOP(opts.balance)}. Cuando puedas, avísame. ¡Gracias!`;
}

/**
 * Enlace wa.me con prefijo 57. Solo si hay celular colombiano de 10 dígitos y el cliente debe algo; si no, null.
 */
export function whatsappReminderUrl(opts: {
  phone: string | null;
  name: string;
  store: string;
  balance: string | number;
}): string | null {
  const digits = (opts.phone ?? "").replace(/\D/g, "");
  if (!/^3\d{9}$/.test(digits)) return null;
  if (!(Number(opts.balance) > 0)) return null;
  return `https://wa.me/57${digits}?text=${encodeURIComponent(reminderMessage(opts))}`;
}
