import { describe, expect, it } from "vitest";
import { ACTIONS, PERMISSIONS, can, isAction, type Action, type Role } from "./permissions";

// Tabla de verdad ESCRITA A MANO e independiente de la matriz (decisión D5). Si se agrega una acción
// nueva a PERMISSIONS, este test falla hasta que se decida aquí su política.
const EXPECTED: Record<Action, { OWNER: boolean; EMPLOYEE: boolean }> = {
  "sale.create": { OWNER: true, EMPLOYEE: true },
  "payment.create": { OWNER: true, EMPLOYEE: true },
  "customer.read": { OWNER: true, EMPLOYEE: true },
  "customer.create": { OWNER: true, EMPLOYEE: true },
  "product.read": { OWNER: true, EMPLOYEE: true },
  "today.read": { OWNER: true, EMPLOYEE: true },
  "customer.update": { OWNER: true, EMPLOYEE: false },
  "customer.archive": { OWNER: true, EMPLOYEE: false },
  "sale.void": { OWNER: true, EMPLOYEE: false },
  "payment.void": { OWNER: true, EMPLOYEE: false },
  "product.write": { OWNER: true, EMPLOYEE: false },
  "stock.write": { OWNER: true, EMPLOYEE: false },
  "stats.profit.read": { OWNER: true, EMPLOYEE: false },
  "cash.close": { OWNER: true, EMPLOYEE: false },
  "employee.manage": { OWNER: true, EMPLOYEE: false },
  "store.settings": { OWNER: true, EMPLOYEE: false },
  "pin.change": { OWNER: true, EMPLOYEE: true },
  "session.revoke": { OWNER: true, EMPLOYEE: true },
  "session.logout": { OWNER: true, EMPLOYEE: true },
};

describe("matriz acción × rol (D5)", () => {
  it("la tabla de verdad cubre exactamente las acciones de la matriz", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...ACTIONS].sort());
  });

  const cases = ACTIONS.flatMap((a) => (["OWNER", "EMPLOYEE"] as Role[]).map((r) => [a, r] as const));
  it.each(cases)("can(%s, %s) coincide con la tabla", (action, role) => {
    expect(can(role, action)).toBe(EXPECTED[action][role]);
  });

  it("el OWNER puede TODO lo que existe", () => {
    for (const a of ACTIONS) expect(can("OWNER", a)).toBe(true);
  });

  it("lo que el empleado NO puede (decisión de producto): anular, precios, archivar clientes, ganancias, empleados y ajustes", () => {
    const prohibidas: Action[] = [
      "sale.void",
      "payment.void",
      "product.write",
      "customer.archive",
      "stats.profit.read",
      "employee.manage",
      "store.settings",
    ];
    for (const a of prohibidas) expect(can("EMPLOYEE", a)).toBe(false);
  });

  it("lo que el empleado SÍ puede: registrar ventas, fiados y abonos, y ver clientes y saldos", () => {
    for (const a of ["sale.create", "payment.create", "customer.read"] as Action[]) {
      expect(can("EMPLOYEE", a)).toBe(true);
    }
  });

  it("una acción desconocida se niega, para cualquier rol (nunca se permite por omisión)", () => {
    expect(can("OWNER", "no.existe" as Action)).toBe(false);
    expect(can("EMPLOYEE", "no.existe" as Action)).toBe(false);
    expect(can("OWNER", "toString" as Action)).toBe(false); // no hereda de Object.prototype
    expect(can("OWNER", "__proto__" as Action)).toBe(false);
  });

  it("un rol desconocido se niega", () => {
    expect(can("ADMIN" as Role, "sale.create")).toBe(false);
  });

  it("isAction reconoce solo las acciones de la matriz", () => {
    expect(isAction("sale.void")).toBe(true);
    expect(isAction("constructor")).toBe(false);
    expect(Object.keys(PERMISSIONS).every(isAction)).toBe(true);
  });
});
