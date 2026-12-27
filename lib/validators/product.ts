// Productos y entradas de inventario (servidor y navegador). Precios y costos: pesos enteros (amountField).
import Decimal from "decimal.js";
import { z } from "zod";
import { ICON_KEYS } from "@/lib/icons";
import { amountField } from "./amount";
import { clientIdField } from "./common";

/** Tope de cantidad por movimiento (unidades, libras o kilos). */
export const MAX_QUANTITY = 100_000;
// Punto decimal y máximo 3 decimales, sin signos ni ceros a la izquierda.
const QUANTITY = /^(0|[1-9]\d*)(\.\d{1,3})?$/;
const QUANTITY_MESSAGE = "Escribe una cantidad válida (por ejemplo 2 o 0.5)";

/** Cadena decimal → Decimal. Que en UNIDAD sea entera se revisa aparte, porque depende del producto. */
export const quantityField = (min: "cero" | "positiva") =>
  z
    .string({ required_error: QUANTITY_MESSAGE, invalid_type_error: QUANTITY_MESSAGE })
    .superRefine((v, ctx) => {
      const ok = QUANTITY.test(v) && new Decimal(v).lte(MAX_QUANTITY) && (min === "cero" || new Decimal(v).gt(0));
      if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, message: QUANTITY_MESSAGE, params: { appCode: "INVALID_QUANTITY" } });
    })
    .transform((v) => new Decimal(v));

const nameField = z
  .string({ required_error: "Escribe el nombre", invalid_type_error: "Escribe el nombre" })
  .trim()
  .min(2, "Escribe el nombre (mínimo 2 letras)")
  .max(80, "El nombre es muy largo (máximo 80 letras)")
  .refine((v) => !v.includes("\u0000"), "Escribe el nombre");

export const PRODUCT_UNITS = ["UNIDAD", "LIBRA", "KILO"] as const;
export type ProductUnitName = (typeof PRODUCT_UNITS)[number];
const unitField = z.enum(PRODUCT_UNITS, { errorMap: () => ({ message: "Elige unidad, libra o kilo" }) });

const iconKeyField = z
  .string({ invalid_type_error: "Ese dibujo no existe" })
  .nullable()
  .superRefine((v, ctx) => {
    if (v !== null && !(ICON_KEYS as readonly string[]).includes(v)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Ese dibujo no existe", params: { appCode: "INVALID_ICON" } });
    }
  });

export const productCreateSchema = z.object({
  clientId: clientIdField,
  name: nameField,
  salePrice: amountField,
  unit: unitField,
  iconKey: iconKeyField.optional(),
  /** Costo por unidad, libra o kilo. Sin dato = sin costo (nunca 0). */
  unitCost: amountField.nullish(),
  /** Con dato (0 incluido) el producto nace llevando inventario. */
  initialStock: quantityField("cero").nullish(),
});

export const productPatchSchema = z
  .object({
    name: nameField.optional(),
    salePrice: amountField.optional(),
    unit: unitField.optional(),
    iconKey: iconKeyField.optional(),
    /** null borra el costo. */
    unitCost: amountField.nullable().optional(),
    archived: z.boolean({ invalid_type_error: "Dato inválido" }).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "No hay nada que cambiar" });

export const stockEntrySchema = z.object({
  clientId: clientIdField,
  quantity: quantityField("positiva"),
  /** Lo que costó todo el lote. Opcional. */
  totalCost: amountField.nullish(),
});

export type ProductCreateInput = z.output<typeof productCreateSchema>;
export type ProductPatchInput = z.output<typeof productPatchSchema>;
export type StockEntryInput = z.output<typeof stockEntrySchema>;
