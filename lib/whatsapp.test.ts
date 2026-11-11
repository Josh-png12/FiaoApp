import { describe, expect, it } from "vitest";
import { reminderMessage, whatsappReminderUrl } from "./whatsapp";

describe("recordatorio de WhatsApp", () => {
  it("mensaje respetuoso y sin presión", () => {
    expect(reminderMessage({ name: "Rosa", store: "Tienda Doña Ana", balance: "12500.00" })).toBe(
      "Hola Rosa, te escribo de Tienda Doña Ana. Te recuerdo que queda un saldo de $12.500. Cuando puedas, avísame. ¡Gracias!"
    );
  });

  it("enlace wa.me con prefijo 57 y el texto codificado", () => {
    const url = whatsappReminderUrl({ phone: "3001234567", name: "Rosa", store: "Mi tienda", balance: "5000" })!;
    expect(url.startsWith("https://wa.me/573001234567?text=")).toBe(true);
    expect(decodeURIComponent(url.split("text=")[1])).toContain("saldo de $5.000");
  });

  it("sin celular válido o sin deuda: no hay enlace", () => {
    expect(whatsappReminderUrl({ phone: null, name: "R", store: "T", balance: "5000" })).toBeNull();
    expect(whatsappReminderUrl({ phone: "12345", name: "R", store: "T", balance: "5000" })).toBeNull();
    expect(whatsappReminderUrl({ phone: "3001234567", name: "R", store: "T", balance: "0" })).toBeNull();
  });
});
