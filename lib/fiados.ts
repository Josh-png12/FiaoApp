// =====================================================================
// lib/fiados.ts — Capa de datos del cuaderno de fiados (Sprint 1). SOLO Node.
//
// Vive en lib/ porque usa Prisma crudo (transacciones y SQL agrupado que storeDb no ofrece). REGLAS:
//   - TODA función recibe el storeId de la SESIÓN verificada y lo pone en el WHERE de cada consulta (también en SQL crudo).
//   - Qué es fiado lo decide criterioFiado() de lib/ledger.ts (creditAmount). "Le fío" crea una Sale CREDIT sin items;
//     los abonos son Payment contra el saldo general.
//   - Saldo = SUM(fiados no anulados) − SUM(abonos no anulados): siempre derivado; las reglas puras viven en lib/ledger.ts.
//   - Validar saldo + escribir ocurre en UNA transacción que bloquea la fila del cliente (SELECT … FOR UPDATE):
//     dos abonos que juntos superan el saldo → solo uno pasa; igual para anular fiado vs abonos y archivar vs fiado.
//   - Transacciones con maxWait 10 s / timeout 15 s: el arranque en frío de Neon tarda ~2,2 s y el maxWait por defecto (2 s)
//     haría fallar la primera operación del día.
//   - Idempotencia: cada fiado/abono lleva clientId (UUID v4 del dispositivo). Si (storeId, clientId) ya existe → se devuelve
//     el movimiento existente (200), sin duplicar.
//
// VIAJES A LA BD (cada uno ~80 ms a Neon):
//   listar clientes ........... 1   (una agregación agrupada por cliente + resumen de cartera con ventana)
//   ficha (cliente) ........... 1
//   movimientos ............... 1   (+1 en paralelo para la ficha del cliente)
//   fiado / abono ............. 5   (BEGIN, bloqueo del cliente, saldo+clientId, INSERT, COMMIT)
//   anular fiado / abono ...... 5   (BEGIN, bloqueo, saldo, UPDATE, COMMIT)
// =====================================================================
import Decimal from "decimal.js";
import { Prisma } from "@prisma/client";
import { leer } from "@/lib/conexion";
import { prisma } from "@/lib/prisma";
import { contieneSql, patronContiene } from "@/lib/search";
import { buildStatement, canAbonar, canVoidFiado, criterioFiado, type LedgerMovement, type StatementRow } from "@/lib/ledger";
import { money, moneyToString, ZERO } from "@/lib/money";
import { can, type Role } from "@/lib/permissions";

export const TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 } as const;
export const MOVEMENTS_PAGE_SIZE = 50;

// ---------- DTO ----------
export interface CustomerDTO {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  isActive: boolean;
  /** Lo que te debe, como string exacto (Decimal). */
  balance: string;
}

export interface PortfolioSummary {
  /** Total que te deben (suma de saldos positivos de clientes activos). */
  totalOwed: string;
  /** Clientes activos con saldo > 0. */
  debtors: number;
}

export interface MovementDTO {
  id: string;
  kind: "FIADO" | "ABONO";
  amount: string;
  note: string | null;
  at: string;
  voided: boolean;
  voidReason: string | null;
  /** Saldo del cliente después de este movimiento. */
  balanceAfter: string;
  /** Fiado que NO se anula desde la ficha: viene de una venta (con productos o pagada en parte) y se anula desde ella. */
  voidFromSale: boolean;
}

// ---------- SQL de saldo (siempre con storeId) ----------
const FIADO = criterioFiado();
const FIADO_POR_CLIENTE = `SELECT v."customerId", SUM(${FIADO.monto}) AS credit FROM "Sale" v
  WHERE v."storeId" = $1 AND ${FIADO.condicion} AND v."voidedAt" IS NULL AND v."customerId" IS NOT NULL
  GROUP BY v."customerId"`;

export const BALANCE_EXPR = (store: string, customer: string) =>
  `(COALESCE((SELECT SUM(${FIADO.monto}) FROM "Sale" v WHERE v."storeId" = ${store} AND v."customerId" = ${customer} AND ${FIADO.condicion} AND v."voidedAt" IS NULL), 0)` +
  ` - COALESCE((SELECT SUM(amount) FROM "Payment" WHERE "storeId" = ${store} AND "customerId" = ${customer} AND "voidedAt" IS NULL), 0))`;

type Db = Prisma.TransactionClient | typeof prisma;

async function balanceOf(db: Db, storeId: string, customerId: string): Promise<Decimal> {
  const rows = (await db.$queryRawUnsafe(`SELECT ${BALANCE_EXPR("$1", "$2")} AS balance`, storeId, customerId)) as { balance: Prisma.Decimal }[];
  return money(rows[0].balance.toString());
}

const dec = (v: Prisma.Decimal | string | number | null | undefined): Decimal => money((v ?? 0).toString());

// ---------- Lista y ficha ----------
/**
 * Lista de clientes con saldo: UNA agregación agrupada por cliente (sin N+1). Con includeSummary, el resumen de cartera
 * sale en la misma consulta; sin él ni se calcula ni se devuelve la clave (por defecto, no).
 */
export async function listCustomers(
  storeId: string,
  opts: { q?: string; archived?: boolean; includeSummary?: boolean } = {}
): Promise<{ customers: CustomerDTO[]; summary?: PortfolioSummary }> {
  const q = (opts.q ?? "").trim().slice(0, 80);
  const digits = q.replace(/\D/g, "");
  const namePattern = patronContiene(q);
  const phonePattern = digits.length >= 3 ? `%${digits}%` : null;

  const columnasResumen = opts.includeSummary
    ? `,
              (SUM(CASE WHEN c."isActive" AND (COALESCE(s.credit, 0) - COALESCE(p.paid, 0)) > 0
                        THEN COALESCE(s.credit, 0) - COALESCE(p.paid, 0) ELSE 0 END) OVER ()) AS total_owed,
              (COUNT(*) FILTER (WHERE c."isActive" AND (COALESCE(s.credit, 0) - COALESCE(p.paid, 0)) > 0) OVER ())::int AS debtors`
    : "";

  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT * FROM (
       SELECT c.id, c.name, c.phone, c.note, c."isActive",
              (COALESCE(s.credit, 0) - COALESCE(p.paid, 0)) AS balance${columnasResumen}
         FROM "Customer" c
         LEFT JOIN (${FIADO_POR_CLIENTE}) s ON s."customerId" = c.id
         LEFT JOIN (SELECT "customerId", SUM(amount) AS paid FROM "Payment"
                     WHERE "storeId" = $1 AND "voidedAt" IS NULL
                     GROUP BY "customerId") p ON p."customerId" = c.id
        WHERE c."storeId" = $1
     ) t
      WHERE t."isActive" = $2
        AND ($3::text IS NULL OR ${contieneSql("t.name", "$3")} OR ($4::text IS NOT NULL AND t.phone LIKE $4))
      ORDER BY t.balance DESC, lower(t.name) ASC, t.id ASC`,
    storeId,
    !opts.archived,
    namePattern,
    phonePattern
  ))) as Array<{
    id: string;
    name: string;
    phone: string | null;
    note: string | null;
    isActive: boolean;
    balance: Prisma.Decimal;
    total_owed: Prisma.Decimal;
    debtors: number;
  }>;

  const customers = rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    note: r.note,
    isActive: r.isActive,
    balance: moneyToString(dec(r.balance)),
  }));
  if (!opts.includeSummary) return { customers };
  const summary = rows.length
    ? { totalOwed: moneyToString(dec(rows[0].total_owed)), debtors: rows[0].debtors }
    : await portfolioSummary(storeId); // sin filas (búsqueda sin resultados): el resumen se pide aparte
  return { customers, summary };
}

/** Cartera según el rol de la sesión: la usan /fiados y GET /api/clientes (P4). */
export function listarCartera(storeId: string, role: Role, opts: { q?: string; archived?: boolean } = {}) {
  return listCustomers(storeId, { ...opts, includeSummary: can(role, "debt.summary.read") });
}

export async function portfolioSummary(storeId: string): Promise<PortfolioSummary> {
  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT COALESCE(SUM(b), 0) AS total_owed, (COUNT(*) FILTER (WHERE b > 0))::int AS debtors FROM (
       SELECT COALESCE(s.credit, 0) - COALESCE(p.paid, 0) AS b
         FROM "Customer" c
         LEFT JOIN (${FIADO_POR_CLIENTE}) s ON s."customerId" = c.id
         LEFT JOIN (SELECT "customerId", SUM(amount) AS paid FROM "Payment" WHERE "storeId" = $1 AND "voidedAt" IS NULL GROUP BY "customerId") p ON p."customerId" = c.id
        WHERE c."storeId" = $1 AND c."isActive"
     ) x WHERE b > 0`,
    storeId
  ))) as Array<{ total_owed: Prisma.Decimal; debtors: number }>;
  return { totalOwed: moneyToString(dec(rows[0]?.total_owed)), debtors: rows[0]?.debtors ?? 0 };
}

/** Ficha del cliente con su saldo (1 viaje). null si no existe EN ESTA tienda (no revela si es de otra). */
export async function getCustomer(storeId: string, customerId: string): Promise<CustomerDTO | null> {
  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT c.id, c.name, c.phone, c.note, c."isActive", ${BALANCE_EXPR("c.\"storeId\"", "c.id")} AS balance
       FROM "Customer" c WHERE c."storeId" = $1 AND c.id = $2`,
    storeId,
    customerId
  ))) as Array<{ id: string; name: string; phone: string | null; note: string | null; isActive: boolean; balance: Prisma.Decimal }>;
  const r = rows[0];
  if (!r) return null;
  return { id: r.id, name: r.name, phone: r.phone, note: r.note, isActive: r.isActive, balance: moneyToString(dec(r.balance)) };
}

// ---------- Movimientos ----------
interface RawMovement extends LedgerMovement {
  note: string | null;
  voidReason: string | null;
  voidFromSale: boolean;
}

/** Todos los movimientos del cliente (fiados + abonos) en UNA consulta. */
async function loadMovements(storeId: string, customerId: string): Promise<RawMovement[]> {
  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT 'FIADO' AS kind, v.id, ${FIADO.monto} AS amount, v."soldAt" AS at, v."createdAt", v.note, v."voidedAt", v."voidReason",
            (${FIADO.monto} <> v.total OR EXISTS (SELECT 1 FROM "SaleItem" i WHERE i."saleId" = v.id AND i."storeId" = v."storeId")) AS "voidFromSale"
       FROM "Sale" v WHERE v."storeId" = $1 AND v."customerId" = $2 AND ${FIADO.condicion}
     UNION ALL
     SELECT 'ABONO', p.id, p.amount, p."paidAt", p."createdAt", p.note, p."voidedAt", p."voidReason", false
       FROM "Payment" p WHERE p."storeId" = $1 AND p."customerId" = $2`,
    storeId,
    customerId
  ))) as Array<{
    kind: "FIADO" | "ABONO";
    id: string;
    amount: Prisma.Decimal;
    at: Date;
    createdAt: Date;
    note: string | null;
    voidedAt: Date | null;
    voidReason: string | null;
    voidFromSale: boolean;
  }>;
  return rows.map((r) => ({ ...r, amount: r.amount.toString() }));
}

const toMovementDTO = (r: StatementRow<RawMovement>): MovementDTO => ({
  id: r.id,
  kind: r.kind,
  amount: moneyToString(r.amount),
  note: r.note,
  at: r.at.toISOString(),
  voided: r.voided,
  voidReason: r.voidReason,
  balanceAfter: moneyToString(r.balanceAfter),
  voidFromSale: r.voidFromSale,
});

export interface MovementsPage {
  customer: CustomerDTO;
  /** Del más reciente al más viejo. */
  items: MovementDTO[];
  /** Pasa este valor como ?cursor= para la página siguiente; null si no hay más. */
  nextCursor: string | null;
}

export class InvalidCursorError extends Error {}

/**
 * Historial del cliente, paginado por cursor (50 por página, del más reciente al más viejo). null si el cliente no
 * existe en esta tienda. El saldo corriente se calcula con lib/ledger.ts sobre TODOS los movimientos, así que
 * cada línea muestra el saldo correcto aunque esté en la segunda página. 2 consultas en paralelo (= 1 viaje de espera).
 */
export async function listMovements(
  storeId: string,
  customerId: string,
  opts: { cursor?: string | null; limit?: number } = {}
): Promise<MovementsPage | null> {
  const limit = Math.min(Math.max(opts.limit ?? MOVEMENTS_PAGE_SIZE, 1), 200);
  const [customer, movements] = await Promise.all([getCustomer(storeId, customerId), loadMovements(storeId, customerId)]);
  if (!customer) return null;

  const desc = buildStatement(movements).reverse();
  let start = 0;
  if (opts.cursor) {
    const idx = desc.findIndex((m) => m.id === opts.cursor);
    if (idx === -1) throw new InvalidCursorError();
    start = idx + 1;
  }
  const page = desc.slice(start, start + limit);
  const hasMore = start + limit < desc.length;
  return { customer, items: page.map(toMovementDTO), nextCursor: hasMore ? page[page.length - 1].id : null };
}

// ---------- Fiado y abono ----------
export interface CreatedMovement {
  id: string;
  kind: "FIADO" | "ABONO";
  amount: string;
  note: string | null;
  at: string;
}

export type RegisterResult =
  | { kind: "ok"; created: boolean; movement: CreatedMovement; balance: string }
  | { kind: "not_found" }
  | { kind: "archived" }
  | { kind: "exceeds"; balance: string };

interface MovementInput {
  customerId: string;
  amount: Decimal;
  note: string | null;
  clientId: string;
}

/** Cómo entró la plata de un abono. Sin dato = efectivo. */
export type AbonoMethod = "CASH" | "NEQUI" | "DAVIPLATA" | "TRANSFER";

const isClientIdConflict = (e: unknown): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError &&
  e.code === "P2002" &&
  String(e.meta?.target ?? "").includes("clientId");

async function lockCustomer(tx: Prisma.TransactionClient, storeId: string, customerId: string) {
  const rows = (await tx.$queryRawUnsafe(
    `SELECT id, "isActive" FROM "Customer" WHERE id = $1 AND "storeId" = $2 FOR UPDATE`,
    customerId,
    storeId
  )) as { id: string; isActive: boolean }[];
  return rows[0] ?? null;
}

/** "Le fío": venta CREDIT libre. Idempotente por clientId. */
export async function registerFiado(storeId: string, userId: string, input: MovementInput): Promise<RegisterResult> {
  const run = () =>
    prisma.$transaction(async (tx): Promise<RegisterResult> => {
      const customer = await lockCustomer(tx, storeId, input.customerId);
      if (!customer) return { kind: "not_found" };

      const [s] = (await tx.$queryRawUnsafe(
        `SELECT ${BALANCE_EXPR("$1", "$2")} AS balance, (SELECT id FROM "Sale" WHERE "storeId" = $1 AND "clientId" = $3) AS existing_id`,
        storeId,
        input.customerId,
        input.clientId
      )) as { balance: Prisma.Decimal; existing_id: string | null }[];
      const balance = dec(s.balance);

      if (s.existing_id) {
        const e = await tx.sale.findFirstOrThrow({ where: { id: s.existing_id, storeId } });
        return { kind: "ok", created: false, movement: fiadoDTO(e), balance: moneyToString(balance) };
      }
      if (!customer.isActive) return { kind: "archived" };

      const sale = await tx.sale.create({
        data: {
          storeId,
          clientId: input.clientId,
          createdByUserId: userId,
          customerId: input.customerId,
          paymentType: "CREDIT",
          total: input.amount.toFixed(2),
          creditAmount: input.amount.toFixed(2),
          note: input.note,
        },
      });
      return { kind: "ok", created: true, movement: fiadoDTO(sale), balance: moneyToString(balance.plus(input.amount)) };
    }, TX_OPTIONS);

  try {
    return await run();
  } catch (e) {
    if (!isClientIdConflict(e)) throw e;
    // Carrera: el mismo clientId entró en paralelo por otra vía. Se devuelve el existente.
    const existing = await prisma.sale.findFirst({ where: { storeId, clientId: input.clientId, customerId: input.customerId } });
    if (!existing) throw e;
    return { kind: "ok", created: false, movement: fiadoDTO(existing), balance: moneyToString(await balanceOf(prisma, storeId, input.customerId)) };
  }
}

/** "Abonó": pago contra el saldo general. No puede superar el saldo actual. Idempotente por clientId. */
export async function registerAbono(
  storeId: string,
  userId: string,
  input: MovementInput & { method?: AbonoMethod }
): Promise<RegisterResult> {
  const run = () =>
    prisma.$transaction(async (tx): Promise<RegisterResult> => {
      const customer = await lockCustomer(tx, storeId, input.customerId);
      if (!customer) return { kind: "not_found" };

      const [s] = (await tx.$queryRawUnsafe(
        `SELECT ${BALANCE_EXPR("$1", "$2")} AS balance, (SELECT id FROM "Payment" WHERE "storeId" = $1 AND "clientId" = $3) AS existing_id`,
        storeId,
        input.customerId,
        input.clientId
      )) as { balance: Prisma.Decimal; existing_id: string | null }[];
      const balance = dec(s.balance);

      if (s.existing_id) {
        const e = await tx.payment.findFirstOrThrow({ where: { id: s.existing_id, storeId } });
        return { kind: "ok", created: false, movement: abonoDTO(e), balance: moneyToString(balance) };
      }
      if (!customer.isActive) return { kind: "archived" };
      if (!canAbonar(balance, input.amount)) return { kind: "exceeds", balance: moneyToString(balance) };

      const payment = await tx.payment.create({
        data: {
          storeId,
          clientId: input.clientId,
          createdByUserId: userId,
          customerId: input.customerId,
          amount: input.amount.toFixed(2),
          method: input.method ?? "CASH",
          note: input.note,
        },
      });
      return { kind: "ok", created: true, movement: abonoDTO(payment), balance: moneyToString(balance.minus(input.amount)) };
    }, TX_OPTIONS);

  try {
    return await run();
  } catch (e) {
    if (!isClientIdConflict(e)) throw e;
    const existing = await prisma.payment.findFirst({ where: { storeId, clientId: input.clientId, customerId: input.customerId } });
    if (!existing) throw e;
    return { kind: "ok", created: false, movement: abonoDTO(existing), balance: moneyToString(await balanceOf(prisma, storeId, input.customerId)) };
  }
}

const fiadoDTO = (s: { id: string; total: Prisma.Decimal; note: string | null; soldAt: Date }): CreatedMovement => ({
  id: s.id,
  kind: "FIADO",
  amount: moneyToString(dec(s.total)),
  note: s.note,
  at: s.soldAt.toISOString(),
});
const abonoDTO = (p: { id: string; amount: Prisma.Decimal; note: string | null; paidAt: Date }): CreatedMovement => ({
  id: p.id,
  kind: "ABONO",
  amount: moneyToString(dec(p.amount)),
  note: p.note,
  at: p.paidAt.toISOString(),
});

// ---------- Anular ----------
export type VoidResult =
  | { kind: "ok"; balance: string }
  | { kind: "not_found" }
  | { kind: "already_voided" }
  | { kind: "would_go_negative"; balance: string };

/**
 * Anular un FIADO. Se BLOQUEA si el saldo resultante quedaría negativo. Bloquea la fila del cliente: serializa contra
 * abonos y otras anulaciones concurrentes.
 */
export async function voidFiado(storeId: string, userId: string, saleId: string, reason: string): Promise<VoidResult> {
  return prisma.$transaction(async (tx): Promise<VoidResult> => {
    const rows = (await tx.$queryRawUnsafe(
      // Solo fiados libres puros (todo fiado y sin productos). Las demás ventas se anulan desde la venta, que
      // también revierte dinero y stock.
      `SELECT v."customerId" AS customer_id, v.total, v."voidedAt" AS voided_at
         FROM "Sale" v JOIN "Customer" c ON c.id = v."customerId" AND c."storeId" = v."storeId"
        WHERE v.id = $1 AND v."storeId" = $2 AND ${FIADO.condicion} AND ${FIADO.monto} = v.total
          AND NOT EXISTS (SELECT 1 FROM "SaleItem" i WHERE i."saleId" = v.id AND i."storeId" = v."storeId")
        FOR UPDATE OF c`,
      saleId,
      storeId
    )) as { customer_id: string; total: Prisma.Decimal; voided_at: Date | null }[];
    const sale = rows[0];
    if (!sale) return { kind: "not_found" };

    // Con el cliente bloqueado se relee el saldo y el estado del fiado (otro anulado pudo haber ganado la carrera).
    const [cur] = (await tx.$queryRawUnsafe(
      `SELECT ${BALANCE_EXPR("$1", "$2")} AS balance, (SELECT "voidedAt" FROM "Sale" WHERE id = $3 AND "storeId" = $1) AS voided_at`,
      storeId,
      sale.customer_id,
      saleId
    )) as { balance: Prisma.Decimal; voided_at: Date | null }[];
    if (cur.voided_at) return { kind: "already_voided" };

    const balance = dec(cur.balance);
    const total = dec(sale.total);
    if (!canVoidFiado(balance, total)) return { kind: "would_go_negative", balance: moneyToString(balance) };

    const r = await tx.sale.updateMany({
      where: { id: saleId, storeId, voidedAt: null },
      data: { voidedAt: new Date(), voidedByUserId: userId, voidReason: reason },
    });
    if (r.count === 0) return { kind: "already_voided" };
    return { kind: "ok", balance: moneyToString(balance.minus(total)) };
  }, TX_OPTIONS);
}

/** Anular un ABONO: siempre permitido (el saldo sube). Bloquea al cliente para no cruzarse con archivar/anular fiado. */
export async function voidAbono(storeId: string, userId: string, paymentId: string, reason: string): Promise<VoidResult> {
  return prisma.$transaction(async (tx): Promise<VoidResult> => {
    const rows = (await tx.$queryRawUnsafe(
      `SELECT p."customerId" AS customer_id, p."voidedAt" AS voided_at
         FROM "Payment" p JOIN "Customer" c ON c.id = p."customerId" AND c."storeId" = p."storeId"
        WHERE p.id = $1 AND p."storeId" = $2
        FOR UPDATE OF c`,
      paymentId,
      storeId
    )) as { customer_id: string; voided_at: Date | null }[];
    const pay = rows[0];
    if (!pay) return { kind: "not_found" };

    const r = await tx.payment.updateMany({
      where: { id: paymentId, storeId, voidedAt: null },
      data: { voidedAt: new Date(), voidedByUserId: userId, voidReason: reason },
    });
    if (r.count === 0) return { kind: "already_voided" };
    return { kind: "ok", balance: moneyToString(await balanceOf(tx, storeId, pay.customer_id)) };
  }, TX_OPTIONS);
}

// ---------- Editar / archivar ----------
export type UpdateResult =
  | { kind: "ok"; customer: CustomerDTO }
  | { kind: "not_found" }
  | { kind: "has_balance"; balance: string };

/**
 * Editar datos y/o archivar/reactivar. Archivar exige saldo 0 y bloquea la fila del cliente: un fiado concurrente
 * o gana (y el archivo se rechaza) o llega después (y recibe 409 por archivado). Sin archivar no hace falta bloqueo.
 */
export async function updateCustomer(
  storeId: string,
  customerId: string,
  patch: { name?: string; phone?: string | null; note?: string | null; archived?: boolean }
): Promise<UpdateResult> {
  const data: Prisma.CustomerUpdateManyMutationInput = {};
  if (patch.name !== undefined) data.name = patch.name;
  if (patch.phone !== undefined) data.phone = patch.phone;
  if (patch.note !== undefined) data.note = patch.note;

  if (patch.archived === undefined) {
    const r = await prisma.customer.updateMany({ where: { id: customerId, storeId }, data });
    if (r.count === 0) return { kind: "not_found" };
  } else {
    data.isActive = !patch.archived;
    const res = await prisma.$transaction(async (tx): Promise<UpdateResult | null> => {
      const c = await lockCustomer(tx, storeId, customerId);
      if (!c) return { kind: "not_found" };
      if (patch.archived && c.isActive) {
        const balance = await balanceOf(tx, storeId, customerId);
        if (!balance.equals(ZERO)) return { kind: "has_balance", balance: moneyToString(balance) };
      }
      await tx.customer.updateMany({ where: { id: customerId, storeId }, data });
      return null;
    }, TX_OPTIONS);
    if (res) return res;
  }
  const customer = await getCustomer(storeId, customerId);
  return customer ? { kind: "ok", customer } : { kind: "not_found" };
}
