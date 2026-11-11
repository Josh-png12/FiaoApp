import { z } from "zod";
import { amountField } from "./amount";
import { clientIdField, idField, noteField } from "./common";

/** "Le fío": venta CREDIT libre (sin productos) a un cliente. Todo lo demás que venga en el body se IGNORA. */
export const fiadoSchema = z.object({
  customerId: idField,
  amount: amountField,
  note: noteField,
  clientId: clientIdField,
});

export type FiadoInput = z.output<typeof fiadoSchema>;
