// Body de POST /api/ventas (docs/SPRINT2-VENTAS.md §2l). Solo FORMA: lo que depende de la BD (precio, total, producto,
// cliente) se revisa en lib/ventas.ts DESPUÉS de mirar si el clientId ya existe.
import Decimal from "decimal.js";
import { z } from "zod";
import { amountField } from "./amount";
import { clientIdField, idField, noteField } from "./common";
import { quantityField } from "./product";

export const MAX_SALE_LINES = 100;

/** Monto de un medio o descuento: ausente o "0" = 0; si no, pasa por parseAmount(). */
const optionalAmount = z
  .unknown()
  .transform((v, ctx): Decimal => {
    if (v === undefined || v === "0") return new Decimal(0);
    const r = amountField.safeParse(v);
    if (r.success) return r.data;
    ctx.addIssue(r.error.issues[0] as z.IssueData);
    return z.NEVER;
  });

const itemSchema = z.object(
  {
    productId: idField,
    quantity: quantityField("positiva"),
    listPrice: amountField,
    unitPrice: amountField,
  },
  { invalid_type_error: "Revisa los productos" }
);

export const saleSchema = z
  .object({
    clientId: clientIdField,
    /** Ausente = venta por valor. */
    items: z
      .array(itemSchema, { invalid_type_error: "Revisa los productos" })
      .min(1, "Agrega al menos un producto")
      .max(MAX_SALE_LINES, `Son demasiados productos (máximo ${MAX_SALE_LINES})`)
      .optional(),
    amount: amountField,
    discount: optionalAmount,
    cash: optionalAmount,
    transfer: optionalAmount,
    transferMethod: z.enum(["NEQUI", "DAVIPLATA", "TRANSFER"], { errorMap: () => ({ message: "Elige Nequi, Daviplata o banco" }) }).nullish(),
    credit: optionalAmount,
    customerId: idField.nullish(),
    note: noteField,
    /** Nunca causa rechazo (§2j): se interpreta en fechaEfectiva(). */
    occurredAt: z.unknown().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.transfer.gt(0) !== Boolean(v.transferMethod)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: v.transferMethod ? "Falta el valor de la transferencia" : "Elige Nequi, Daviplata o banco",
      });
    }
    if (v.credit.gt(0) && !v.customerId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "¿A quién le fías?", params: { appCode: "CUSTOMER_REQUIRED" } });
    }
    if (!v.items && v.discount.gt(0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "La venta por valor no lleva descuento" });
    }
  });

export type SaleInput = z.output<typeof saleSchema>;
