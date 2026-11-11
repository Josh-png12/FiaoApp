import bcrypt from "bcryptjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PIN_VERSION_CURRENT, dummyVerify, hashPin, pepperedPin, verifyPin } from "./pin";

const PEPPER = "pepper-de-prueba-de-32-caracteres-o-mas!!";
const OTHER = "otro-pepper-de-prueba-de-32-caracteres!!!";

afterEach(() => vi.restoreAllMocks());

describe("hash v2: bcrypt(HMAC-SHA256(pepper, pin))", () => {
  it("el HMAC en base64 mide 44 caracteres (cabe en los 72 bytes de bcrypt) y depende del pepper", () => {
    expect(pepperedPin("482915", PEPPER)).toHaveLength(44);
    expect(pepperedPin("482915", PEPPER)).toBe(pepperedPin("482915", PEPPER));
    expect(pepperedPin("482915", PEPPER)).not.toBe(pepperedPin("482915", OTHER));
  });

  it("hashPin genera un bcrypt de costo 10 que NO es el bcrypt del PIN a secas", async () => {
    const h = await hashPin("482915", PEPPER);
    expect(h).toMatch(/^\$2[aby]\$10\$/);
    expect(await bcrypt.compare("482915", h)).toBe(false); // sin pepper no sirve
    expect(await bcrypt.compare(pepperedPin("482915", PEPPER), h)).toBe(true);
  });

  it("verifyPin v2: acepta el PIN correcto, rechaza el incorrecto y un pepper distinto; no pide re-hash", async () => {
    const h = await hashPin("482915", PEPPER);
    expect(await verifyPin("482915", h, 2, PEPPER)).toEqual({ ok: true, needsRehash: false });
    expect((await verifyPin("482916", h, 2, PEPPER)).ok).toBe(false);
    expect((await verifyPin("482915", h, 2, OTHER)).ok).toBe(false);
  });
});

describe("hash v1 (sin pepper) y re-hash", () => {
  it("un hash v1 se verifica como v1 y pide re-hash a la versión vigente SOLO si el PIN es correcto", async () => {
    const v1 = await bcrypt.hash("482915", 10);
    expect(await verifyPin("482915", v1, 1, PEPPER)).toEqual({ ok: true, needsRehash: true });
    expect(await verifyPin("000099", v1, 1, PEPPER)).toEqual({ ok: false, needsRehash: false });
    expect(PIN_VERSION_CURRENT).toBe(2);
  });

  it("tras re-hashear, el nuevo hash es v2 y ya no pide re-hash", async () => {
    const v1 = await bcrypt.hash("482915", 10);
    const r = await verifyPin("482915", v1, 1, PEPPER);
    expect(r.needsRehash).toBe(true);
    const v2 = await hashPin("482915", PEPPER);
    expect(await verifyPin("482915", v2, PIN_VERSION_CURRENT, PEPPER)).toEqual({ ok: true, needsRehash: false });
  });

  it("una versión sin pepper configurado falla en vez de aceptar", async () => {
    await expect(verifyPin("482915", "x", 3, PEPPER)).rejects.toThrow(/sin pepper/);
  });
});

describe("comparación simulada (celular inexistente)", () => {
  it("hace UN bcrypt.compare con la entrada del HMAC, igual que un login v2 real", async () => {
    const spy = vi.spyOn(bcrypt, "compare");
    await dummyVerify("482915", PEPPER);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toBe(pepperedPin("482915", PEPPER));
    const h = await hashPin("482915", PEPPER);
    spy.mockClear();
    await verifyPin("000099", h, 2, PEPPER);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
