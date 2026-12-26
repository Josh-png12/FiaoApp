import { z } from "zod";
import { amountField } from "./amount";
import { clientIdField, idField, noteField } from "./common";

/** "Abonó": pago contra el SALDO GENERAL del cliente. Todo lo demás que venga en el body se IGNORA. */
export const abonoSchema = z.object({
  customerId: idField,
  amount: amountField,
  note: noteField,
  clientId: clientIdField,
  /** Medio del abono. Si no viene, efectivo. */
  method: z
    .enum(["CASH", "NEQUI", "DAVIPLATA", "TRANSFER"], { errorMap: () => ({ message: "Elige cómo te pagó" }) })
    .default("CASH"),
});

export type AbonoInput = z.output<typeof abonoSchema>;
