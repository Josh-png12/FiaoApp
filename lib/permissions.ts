// =====================================================================
// lib/permissions.ts — Matriz acción × rol (R2 paso 2, docs/R2-AUTENTICACION.md §4.3, decisión D5).
// UNA sola fuente de verdad. Sin base de datos ni dependencias de runtime: se importa igual desde
// rutas, páginas, tests y middleware.
//
// Toda ruta de /api se declara con route({ action }) (lib/route.ts) y esa acción DEBE existir aquí:
// el test de cobertura (lib/route-coverage.test.ts) falla si no.
// =====================================================================

export type Role = "OWNER" | "EMPLOYEE";

const OWNER_ONLY = ["OWNER"] as const;
const EVERYONE = ["OWNER", "EMPLOYEE"] as const;

export const PERMISSIONS = {
  // Movimientos del día a día: el empleado puede registrarlos.
  "sale.create": EVERYONE, // venta; con parte fiada exige además fiado.create
  "sale.read": EVERYONE, // el empleado ve solo las suyas (se aplica en lib/ventas)
  "fiado.create": EVERYONE, // fiado: venta CREDIT libre a un cliente (Sprint 1)
  "payment.create": EVERYONE, // abono contra el saldo general del cliente
  "customer.read": EVERYONE, // ver clientes y saldos
  "customer.create": EVERYONE, // sin esto no puede fiar a alguien nuevo (D5)
  "product.read": EVERYONE,
  "today.read": EVERYONE, // resumen de "Hoy": el empleado ve solo lo que registró él y sin ganancia (se aplica en el handler)

  // Solo el dueño.
  "customer.update": OWNER_ONLY,
  "customer.archive": OWNER_ONLY,
  "sale.void": OWNER_ONLY,
  "sale.price.override": OWNER_ONLY, // cobrar distinto al precio del producto
  "sale.discount": OWNER_ONLY,
  "fiado.void": OWNER_ONLY, // anular un fiado (Sprint 1)
  "payment.void": OWNER_ONLY, // anular un abono
  "product.write": OWNER_ONLY, // crear/editar productos y precios
  "stock.write": OWNER_ONLY, // entradas de inventario y proveedores
  "stock.void": OWNER_ONLY, // anular una entrada de inventario
  "stats.read": OWNER_ONLY, // cómo va la tienda: ventas por día, semana y mes (Ventas → Resumen)
  "stats.profit.read": OWNER_ONLY,
  "debt.summary.read": OWNER_ONLY, // total de deudas y número de deudores (el saldo de cada cliente lo ven todos)
  "cash.close": OWNER_ONLY,
  "employee.manage": OWNER_ONLY,
  "store.settings": OWNER_ONLY,

  // Sobre la propia cuenta: cualquiera.
  "pin.change": EVERYONE, // única acción permitida mientras mustChangePin esté activo
  "session.revoke": EVERYONE, // "cerrar sesión en todos los dispositivos"
  "session.logout": EVERYONE,
} as const satisfies Record<string, readonly Role[]>;

export type Action = keyof typeof PERMISSIONS;

export const ACTIONS = Object.keys(PERMISSIONS) as Action[];

export function isAction(value: string): value is Action {
  return Object.prototype.hasOwnProperty.call(PERMISSIONS, value);
}

/** ¿Puede este rol hacer esta acción? Una acción desconocida se niega (nunca se permite por omisión). */
export function can(role: Role, action: Action): boolean {
  if (!isAction(action)) return false;
  return (PERMISSIONS[action] as readonly Role[]).includes(role);
}
