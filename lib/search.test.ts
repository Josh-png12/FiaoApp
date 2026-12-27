import { describe, expect, it } from "vitest";
import { TILDES, contieneSql, patronContiene } from "./search";

describe("búsqueda sin tildes", () => {
  it("cada letra con tilde tiene su pareja sin tilde", () => {
    expect([...TILDES.CON]).toHaveLength([...TILDES.SIN].length);
    [...TILDES.CON].forEach((c, i) => {
      expect(c.normalize("NFD")[0].toLowerCase()).toBe(TILDES.SIN[i]);
    });
    expect(TILDES.CON).not.toMatch(/[ñÑ]/);
  });

  it("escapa los comodines y no arma patrón para una búsqueda vacía", () => {
    expect(patronContiene("100%_a\\")).toBe("%100\\%\\_a\\\\%");
    expect(patronContiene("")).toBeNull();
  });

  it("columna y parámetro pasan por la misma expresión", () => {
    const [izq, der] = contieneSql("x.name", "$3").split(" LIKE ");
    expect(der).toBe(izq.replace("x.name", "$3::text"));
  });
});
