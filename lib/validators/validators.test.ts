import { describe, expect, it } from "vitest";
import { MAX_AMOUNT } from "@/lib/money";
import { HttpError } from "@/lib/http";
import { validate } from "@/lib/api-parse";
import {
  AMOUNT_MESSAGES,
  abonoSchema,
  anulacionSchema,
  customerCreateSchema,
  customerPatchSchema,
  fiadoSchema,
  normalizeAmountInput,
  validateAmountString,
} from "./index";

const UUID = "3b6f0f0e-8a3c-4c43-9a5e-2f1d7a9b1c11";

describe("monto de entrada: el servidor exige SOLO DÍGITOS y luego parseAmount()", () => {
  it.each(["1", "500", "12500", "20000000"])("acepta %s", (v) => {
    const r = validateAmountString(v);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.toString()).toBe(v);
  });

  it.each(["12.500", "$12.500", "$ 12500", "12,500", " 12500", "12500 ", "012", "1e3", "12.5", "-500", "+500", "", "abc", "١٢٣"])(
    "rechaza el formato no canónico %j con el mensaje cotidiano",
    (v) => {
      const r = validateAmountString(v);
      expect(r).toEqual({ ok: false, code: "INVALID", message: "Escríbelo así: 12.500" });
    }
  );

  it("cero → NOT_POSITIVE; sobre el tope → TOO_LARGE", () => {
    expect(validateAmountString("0")).toMatchObject({ ok: false, code: "NOT_POSITIVE" });
    expect(validateAmountString(MAX_AMOUNT.toFixed(0))).toMatchObject({ ok: true });
    expect(validateAmountString(MAX_AMOUNT.plus(1).toFixed(0))).toMatchObject({ ok: false, code: "TOO_LARGE" });
    expect(validateAmountString("9".repeat(40))).toMatchObject({ ok: false, code: "TOO_LARGE" });
  });

  it("no-strings → INVALID", () => {
    for (const v of [5000, null, undefined, {}, [], true]) expect(validateAmountString(v).ok).toBe(false);
  });

  it("los mensajes son cotidianos", () => {
    expect(AMOUNT_MESSAGES.NOT_POSITIVE).toBe("El valor tiene que ser mayor que cero");
    expect(AMOUNT_MESSAGES.TOO_LARGE).toBe("El valor máximo es $20.000.000");
  });

  it("la UI normaliza lo que escribe la persona", () => {
    expect(normalizeAmountInput("12.500")).toBe("12500");
    expect(normalizeAmountInput("$12.500")).toBe("12500");
    expect(normalizeAmountInput("$ 1.250.000")).toBe("1250000");
    expect(normalizeAmountInput("12500")).toBe("12500");
    expect(normalizeAmountInput("12,5")).toBeNull();
    expect(normalizeAmountInput("")).toBeNull();
  });
});

describe("fiado y abono", () => {
  const base = { customerId: "c1", amount: "12500", clientId: UUID };

  it.each([
    ["fiado", fiadoSchema],
    ["abono", abonoSchema],
  ] as const)("%s: devuelve el monto ya como Decimal y la nota vacía como null", (_n, schema) => {
    const r = validate(schema, { ...base, note: "  " });
    expect(r.amount.toString()).toBe("12500");
    expect(r.note).toBeNull();
    expect(validate(schema, { ...base, note: " pan y huevos " }).note).toBe("pan y huevos");
  });

  it("IGNORA userId, storeId y createdBy que vengan en el body (no llegan al resultado)", () => {
    const r = validate(fiadoSchema, { ...base, userId: "x", storeId: "y", createdByUserId: "z", createdBy: "w" }) as Record<string, unknown>;
    expect(Object.keys(r).sort()).toEqual(["amount", "clientId", "customerId", "note"]);
  });

  it("clientId debe ser UUID v4", () => {
    expect(() => validate(fiadoSchema, { ...base, clientId: "no-es-uuid" })).toThrow(HttpError);
    expect(() => validate(fiadoSchema, { ...base, clientId: "3b6f0f0e-8a3c-1c43-9a5e-2f1d7a9b1c11" })).toThrow(HttpError); // v1
    expect(() => validate(fiadoSchema, { customerId: "c1", amount: "1" })).toThrow(HttpError);
  });

  it("errores de monto con código y mensaje cotidiano", () => {
    const catchErr = (amount: unknown) => {
      try {
        validate(abonoSchema, { ...base, amount });
      } catch (e) {
        return e as HttpError;
      }
      throw new Error("debió fallar");
    };
    expect(catchErr("12.500")).toMatchObject({ status: 400, code: "INVALID_AMOUNT", message: "Escríbelo así: 12.500" });
    expect(catchErr("0")).toMatchObject({ code: "NOT_POSITIVE_AMOUNT" });
    expect(catchErr("-5")).toMatchObject({ code: "INVALID_AMOUNT" });
    expect(catchErr("99999999999")).toMatchObject({ code: "TOO_LARGE_AMOUNT" });
    expect(catchErr(undefined)).toMatchObject({ message: "Escríbelo así: 12.500" });
  });

  it("nota de más de 200 caracteres se rechaza", () => {
    expect(() => validate(fiadoSchema, { ...base, note: "x".repeat(201) })).toThrow(/muy larga/);
  });

  it("mensajes genéricos en español, nunca los de zod en inglés", () => {
    try {
      validate(fiadoSchema, { customerId: 5, amount: "1", clientId: UUID });
    } catch (e) {
      expect((e as HttpError).message).not.toMatch(/Expected|Required|Invalid/);
    }
  });
});

describe("anulación", () => {
  it("motivo obligatorio de 3 a 200 caracteres (se recorta)", () => {
    expect(validate(anulacionSchema, { reason: "  Me equivoqué  " }).reason).toBe("Me equivoqué");
    expect(validate(anulacionSchema, { reason: "abc" }).reason).toBe("abc");
    for (const reason of ["", "  ", "ab", "x".repeat(201), undefined, 5]) {
      expect(() => validate(anulacionSchema, { reason })).toThrow(HttpError);
    }
    expect(validate(anulacionSchema, { reason: "x".repeat(200) }).reason).toHaveLength(200);
  });
});

describe("cliente", () => {
  it("crear: nombre obligatorio (2–80), celular opcional normalizado, nota opcional", () => {
    const r = validate(customerCreateSchema, { name: "  Doña Rosa ", phone: "+57 300 123 4567", note: "" });
    expect(r).toEqual({ name: "Doña Rosa", phone: "3001234567", note: null, clientId: undefined });
    expect(validate(customerCreateSchema, { name: "Pedro" }).phone).toBeNull();
    expect(validate(customerCreateSchema, { name: "Pedro", phone: "" }).phone).toBeNull();
  });

  it("celular inválido y nombre muy corto/largo se rechazan con mensaje cotidiano", () => {
    expect(() => validate(customerCreateSchema, { name: "Pedro", phone: "12345" })).toThrow(/celular válido/);
    expect(() => validate(customerCreateSchema, { name: "P" })).toThrow(/nombre/);
    expect(() => validate(customerCreateSchema, { name: "x".repeat(81) })).toThrow(/muy largo/);
    expect(() => validate(customerCreateSchema, {})).toThrow(/nombre/);
  });

  it("ignora storeId/userId extra", () => {
    const r = validate(customerCreateSchema, { name: "Ana", storeId: "otra", userId: "x" }) as Record<string, unknown>;
    expect("storeId" in r).toBe(false);
    expect("userId" in r).toBe(false);
  });

  it("editar: al menos un campo; el celular puede borrarse con null o vacío", () => {
    expect(() => validate(customerPatchSchema, {})).toThrow(/nada que cambiar/);
    expect(validate(customerPatchSchema, { archived: true })).toEqual({ archived: true });
    expect(validate(customerPatchSchema, { phone: null }).phone).toBeNull();
    expect(validate(customerPatchSchema, { name: "Nuevo" }).name).toBe("Nuevo");
    expect(() => validate(customerPatchSchema, { archived: "si" })).toThrow(HttpError);
  });
});

describe("abono: medio de pago", () => {
  const base = { customerId: "c1", amount: "1000", clientId: UUID };
  it("sin medio es efectivo; acepta los canales de transferencia", () => {
    expect(validate(abonoSchema, base).method).toBe("CASH");
    for (const method of ["CASH", "NEQUI", "DAVIPLATA", "TRANSFER"]) expect(validate(abonoSchema, { ...base, method }).method).toBe(method);
  });
  it("rechaza OTHER y valores inventados con un mensaje en español", () => {
    for (const method of ["OTHER", "bitcoin", 5]) expect(() => validate(abonoSchema, { ...base, method })).toThrow(/Elige cómo te pagó/);
  });
});
