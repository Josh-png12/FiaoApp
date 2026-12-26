// Pura: el reintento solo cubre errores de conexión, nunca fallos reales.
import { describe, expect, it } from "vitest";
import { isColdStartError, withColdRetry } from "./cold";

const noSleep = async () => {};

describe("isColdStartError", () => {
  it("reconoce errores de conexión en frío", () => {
    expect(isColdStartError({ code: "P1001", message: "x" })).toBe(true);
    expect(isColdStartError(new Error("Can't reach database server at host"))).toBe(true);
    expect(isColdStartError({ code: "P2024" })).toBe(true);
  });
  it("NO reconoce fallos de SQL, restricciones ni aserciones", () => {
    expect(isColdStartError({ code: "P2002" })).toBe(false);
    expect(isColdStartError(new Error("expected 1 to be 2"))).toBe(false);
    expect(isColdStartError(new Error('violates check constraint "x"'))).toBe(false);
    expect(isColdStartError(null)).toBe(false);
  });
  it("un código de Prisma ajeno a la conexión manda sobre el texto del mensaje", () => {
    expect(isColdStartError({ code: "P2002", message: "→ // si ETIMEDOUT\n Unique constraint failed" })).toBe(false);
    expect(isColdStartError({ code: "P2028", message: "connection terminated" })).toBe(false);
    expect(isColdStartError({ code: "P2010", message: "terminating connection due to administrator command" })).toBe(true);
    expect(isColdStartError({ code: "ECONNRESET", message: "read ECONNRESET" })).toBe(true);
  });
});

describe("withColdRetry", () => {
  it("reintenta el error de conexión y luego tiene éxito", async () => {
    let n = 0;
    const r = await withColdRetry(async () => { if (++n < 3) throw { code: "P1001" }; return "ok"; }, { sleep: noSleep });
    expect(r).toBe("ok");
    expect(n).toBe(3);
  });
  it("se rinde tras los intentos acotados", async () => {
    let n = 0;
    await expect(withColdRetry(async () => { n++; throw { code: "P1001" }; }, { attempts: 3, sleep: noSleep })).rejects.toBeTruthy();
    expect(n).toBe(3);
  });
  it("NO reintenta fallos que no son de conexión", async () => {
    let n = 0;
    await expect(withColdRetry(async () => { n++; throw new Error("expected a to equal b"); }, { sleep: noSleep })).rejects.toThrow(/expected/);
    expect(n).toBe(1);
  });
});
