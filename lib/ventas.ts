// =====================================================================
// lib/ventas.ts — Ventas (Sprint 2, paso 2b). SOLO Node. docs/SPRINT2-VENTAS.md §2a–§2l.
//
//   - La tienda, el autor y el rol salen de la SESIÓN. Toda consulta filtra por storeId.
//   - Append-only: una venta se crea o se anula; nunca se edita ni se borra. El stock se deriva (no se toca nada).
//   - IDEMPOTENCIA PRIMERO: si el clientId ya existe se devuelve esa venta sin revisar precio, total, producto ni cliente.
//   - BLOQUEOS, siempre en este orden (así no hay ciclos con lib/productos.ts ni lib/stock.ts, que bloquean UN producto
//     FOR UPDATE y nada más):
//       1. el cliente: FOR UPDATE si hay fiado (el saldo se lee DESPUÉS); FOR KEY SHARE si solo se anota su nombre.
//       2. los productos, por id, FOR SHARE: frena cambios de precio, unidad, archivo o primera entrada mientras se
//          vende, y dos ventas del mismo producto no se estorban.
//   - La hora ("ahora") se toma DESPUÉS de los bloqueos y del mismo reloj que trackStockSince (el del servidor): una
//     venta que esperó a que se activara el inventario queda con soldAt >= trackStockSince.
//   - La BD no puede exigir total = Σ líneas − descuento − redondeo: lo garantiza createSale().
//
// VIAJES A LA BD (sin contar la sesión):
//   listar / detalle .................... 1
//   crear venta libre ................... 4   (BEGIN, clientId, INSERT, COMMIT)     con fiado: 5 (+ bloqueo del cliente)
//   crear con productos ................. 5   (BEGIN, productos, lectura, INSERT venta+líneas, COMMIT)   con fiado: 6
//     (+1 si lleva customerId sin fiado)
//   reintento con productos ............. 5   (BEGIN, productos, lectura, venta, COMMIT)   con fiado por valor: 6
//   anular .............................. 4   (BEGIN, venta, UPDATE, COMMIT)        con fiado: 5 (+ saldo)
// =====================================================================
import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import type { VuelveAlEstante } from "@/lib/anulacion-venta";
import { Prisma } from "@prisma/client";
import { bogotaDayRange } from "@/lib/dates";
import { BALANCE_EXPR, TX_OPTIONS } from "@/lib/fiados";
import { HttpError, forbidden } from "@/lib/http";
import { criterioFiado } from "@/lib/ledger";
import { MAX_AMOUNT, money, moneyToString, ZERO } from "@/lib/money";
import { can, type Role } from "@/lib/permissions";
import { leer } from "@/lib/conexion";
import { prisma } from "@/lib/prisma";
import { assertQuantityForUnit, decodeCursor, stockSql } from "@/lib/productos";
import { fechaEfectiva, liquidar, subtotalLinea, sumarSubtotales, tipoDePago, type PaymentTypeName } from "@/lib/venta-calculo";
import type { ProductUnitName } from "@/lib/validators/product";
import type { SaleInput } from "@/lib/validators/venta";

export const SALES_PAGE_SIZE = 30;
const SUMMARY_NAMES = 3;
// Tope de Sale.totalCost (Decimal 12,2).
const MAX_TOTAL_COST = new Decimal("9999999999.99");

export interface Actor {
  storeId: string;
  userId: string;
  userName: string;
  role: Role;
}

type Ref = { id: string; name: string } | null;

export interface SaleItemDTO {
  productId: string;
  name: string;
  unit: ProductUnitName;
  quantity: string;
  listPrice: string;
  unitPrice: string;
  subtotal: string;
  /** Solo con stats.profit.read; null = sin costo. */
  unitCost?: string | null;
}

export interface SaleDTO {
  id: string;
  at: string;
  total: string;
  roundingAmount: string;
  discount: string;
  cash: string;
  transfer: string;
  transferMethod: string | null;
  credit: string;
  paymentType: PaymentTypeName;
  note: string | null;
  customer: Ref;
  createdBy: Ref;
  voided: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  voidedBy: string | null;
  dateNeedsReview: boolean;
  occurredAtDevice: string | null;
  totalCost?: string | null;
  items: SaleItemDTO[];
}

export interface StockWarning {
  productId: string;
  name: string;
  stock: string;
}

export interface CreateSaleResult {
  created: boolean;
  sale: SaleDTO;
  balance?: string;
  warnings: StockWarning[];
}

const FIADO = criterioFiado();
const text = (v: { toString(): string } | string) => new Decimal(v.toString()).toFixed();
const pesos = (v: { toString(): string } | string) => moneyToString(money(v.toString()));
const costo = (v: { toString(): string } | string | null) => (v === null ? null : new Decimal(v.toString()).toFixed(4));
const notFoundSale = () => new HttpError(404, "NOT_FOUND", "No encontramos esa venta");

// ---------- Leer una venta ----------
interface SaleRow {
  id: string;
  soldAt: Date;
  total: Prisma.Decimal;
  roundingAmount: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  cashAmount: Prisma.Decimal;
  transferAmount: Prisma.Decimal;
  transferMethod: string | null;
  creditAmount: Prisma.Decimal;
  paymentType: PaymentTypeName;
  note: string | null;
  customerId: string | null;
  customer_name: string | null;
  createdByUserId: string | null;
  by_name: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
  voided_by: string | null;
  dateNeedsReview: boolean;
  occurredAtDevice: Date | null;
  totalCost?: Prisma.Decimal | null;
  items: Array<Record<"productId" | "name" | "unit" | "quantity" | "listPrice" | "unitPrice" | "subtotal", string> & {
    unitCost?: string | null;
  }> | null;
}

const SALE_COLUMNS = `v.id, v."soldAt", v.total, v."roundingAmount", v."discountAmount", v."cashAmount", v."transferAmount",
  v."transferMethod"::text AS "transferMethod", v."creditAmount", v."paymentType"::text AS "paymentType", v.note,
  v."customerId", c.name AS customer_name, v."createdByUserId", u.name AS by_name, v."voidedAt", v."voidReason",
  v."dateNeedsReview", v."occurredAtDevice"`;

const SALE_JOINS = `LEFT JOIN "Customer" c ON c.id = v."customerId" AND c."storeId" = v."storeId"
  LEFT JOIN "User" u ON u.id = v."createdByUserId" AND u."storeId" = v."storeId"`;

type Db = Prisma.TransactionClient | typeof prisma;

/** Una venta de ESTA tienda (1 viaje). Con onlyUserId, solo si la registró esa persona. null si no. */
async function readSale(
  db: Db,
  storeId: string,
  saleId: string,
  opts: { includeCost: boolean; onlyUserId?: string }
): Promise<SaleDTO | null> {
  const params: unknown[] = [storeId, saleId];
  if (opts.onlyUserId) params.push(opts.onlyUserId);
  const rows = (await db.$queryRawUnsafe(
    `SELECT ${SALE_COLUMNS}, vu.name AS voided_by,${opts.includeCost ? ` v."totalCost",` : ""}
            (SELECT jsonb_agg(jsonb_build_object('productId', i."productId", 'name', i."productName", 'unit', i.unit::text,
                      'quantity', i.quantity::text, 'listPrice', i."listPrice"::text, 'unitPrice', i."unitPrice"::text,
                      'subtotal', i.subtotal::text${opts.includeCost ? `, 'unitCost', i."unitCost"::text` : ""}) ORDER BY i.id)
               FROM "SaleItem" i WHERE i."storeId" = v."storeId" AND i."saleId" = v.id) AS items
       FROM "Sale" v ${SALE_JOINS}
       LEFT JOIN "User" vu ON vu.id = v."voidedByUserId" AND vu."storeId" = v."storeId"
      WHERE v."storeId" = $1 AND v.id = $2${opts.onlyUserId ? ` AND v."createdByUserId" = $3` : ""}`,
    ...params
  )) as SaleRow[];
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    at: r.soldAt.toISOString(),
    total: pesos(r.total),
    roundingAmount: pesos(r.roundingAmount),
    discount: pesos(r.discountAmount),
    cash: pesos(r.cashAmount),
    transfer: pesos(r.transferAmount),
    transferMethod: r.transferMethod,
    credit: pesos(r.creditAmount),
    paymentType: r.paymentType,
    note: r.note,
    customer: r.customerId ? { id: r.customerId, name: r.customer_name ?? "" } : null,
    createdBy: r.createdByUserId ? { id: r.createdByUserId, name: r.by_name ?? "" } : null,
    voided: r.voidedAt !== null,
    voidedAt: r.voidedAt?.toISOString() ?? null,
    voidReason: r.voidReason,
    voidedBy: r.voided_by,
    dateNeedsReview: r.dateNeedsReview,
    occurredAtDevice: r.occurredAtDevice?.toISOString() ?? null,
    ...(opts.includeCost ? { totalCost: r.totalCost ? pesos(r.totalCost) : null } : {}),
    items: (r.items ?? []).map((i) => ({
      productId: i.productId,
      name: i.name,
      unit: i.unit as ProductUnitName,
      quantity: text(i.quantity),
      listPrice: pesos(i.listPrice),
      unitPrice: pesos(i.unitPrice),
      subtotal: pesos(i.subtotal),
      ...(opts.includeCost ? { unitCost: costo(i.unitCost ?? null) } : {}),
    })),
  };
}

export async function getSale(actor: Actor, saleId: string): Promise<SaleDTO> {
  const sale = await leer(() =>
    readSale(prisma, actor.storeId, saleId, {
      includeCost: can(actor.role, "stats.profit.read"),
      onlyUserId: actor.role === "OWNER" ? undefined : actor.userId,
    })
  );
  if (!sale) throw notFoundSale(); // ajena, de otra tienda o inexistente: el mismo cuerpo
  return sale;
}

/**
 * Lo que volvería al estante si se anula: las líneas de productos que llevan inventario desde antes de la venta
 * (el mismo corte que stockSql). Solo lectura.
 */
export async function vuelveAlEstante(storeId: string, saleId: string): Promise<VuelveAlEstante[]> {
  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT x.name, x.unit, x.quantity
       FROM "Sale" v
       LEFT JOIN LATERAL (
         SELECT MIN(i."productName") AS name, MIN(i.unit::text) AS unit, SUM(i.quantity)::text AS quantity
           FROM "SaleItem" i JOIN "Product" p ON p.id = i."productId" AND p."storeId" = i."storeId"
          WHERE i."storeId" = v."storeId" AND i."saleId" = v.id AND p."trackStock" AND v."soldAt" >= p."trackStockSince"
          GROUP BY i."productId") x ON true
      WHERE v."storeId" = $1 AND v.id = $2
      ORDER BY x.name`,
    storeId,
    saleId
  ))) as Array<{ name: string | null; unit: ProductUnitName; quantity: string }>;
  if (rows.length === 0) throw notFoundSale();
  return rows.filter((r) => r.name !== null).map((r) => ({ name: r.name!, unit: r.unit, quantity: text(r.quantity) }));
}

// ---------- Crear ----------
interface LockedProduct {
  id: string;
  name: string;
  unit: ProductUnitName;
  salePrice: Prisma.Decimal;
  unitCost: Prisma.Decimal | null;
  isActive: boolean;
  trackStockSince: Date | null;
}

interface Line {
  product: LockedProduct;
  quantity: Decimal;
  listPrice: Decimal;
  unitPrice: Decimal;
  subtotal: Decimal;
  unitCost: Decimal | null;
}

/** Valida las líneas contra los productos bloqueados. Se llama solo si el clientId es nuevo. */
function buildLines(actor: Actor, input: SaleInput, products: Map<string, LockedProduct>): Line[] {
  const items = input.items ?? [];
  for (const i of items) {
    const p = products.get(i.productId);
    if (!p || !p.isActive) {
      throw new HttpError(422, "RELATED_ENTITY_NOT_FOUND", "Uno de los productos ya no está disponible");
    }
    assertQuantityForUnit(i.quantity, p.unit);
  }

  const changed = new Map<string, LockedProduct>();
  for (const i of items) {
    const p = products.get(i.productId)!;
    if (!i.listPrice.equals(p.salePrice.toString())) changed.set(p.id, p);
  }
  if (changed.size > 0) {
    throw new HttpError(409, "PRICE_CHANGED", "Cambió el precio de un producto. Revisa el total.", {
      products: [...changed.values()].map((p) => ({ id: p.id, name: p.name, salePrice: pesos(p.salePrice) })),
    });
  }
  if (items.some((i) => !i.unitPrice.equals(i.listPrice)) && !can(actor.role, "sale.price.override")) {
    throw forbidden("Solo el dueño puede cambiar el precio");
  }
  if (input.discount.gt(0) && !can(actor.role, "sale.discount")) throw forbidden("Solo el dueño puede hacer descuentos");

  return items.map((i) => {
    const product = products.get(i.productId)!;
    const subtotal = subtotalLinea(i.quantity, i.unitPrice);
    if (subtotal.isZero()) throw new HttpError(400, "INVALID_QUANTITY", "Esa cantidad es demasiado pequeña");
    const unitCost = product.unitCost === null ? null : new Decimal(product.unitCost.toString());
    return { product, quantity: i.quantity, listPrice: i.listPrice, unitPrice: i.unitPrice, subtotal, unitCost };
  });
}

/** Valor de la venta antes del redondeo, revisado contra lo que envió la pantalla. */
function saleAmount(input: SaleInput, lines: Line[]): Decimal {
  if (!input.items) return input.amount;
  const amount = sumarSubtotales(lines.map((l) => l.subtotal)).minus(input.discount);
  if (amount.lte(0)) throw new HttpError(400, "INVALID_AMOUNT", "El descuento tiene que ser menor que la venta");
  if (amount.gt(MAX_AMOUNT)) throw new HttpError(400, "TOO_LARGE_AMOUNT", "La venta es demasiado grande");
  if (!amount.equals(input.amount)) {
    throw new HttpError(409, "TOTAL_MISMATCH", "El total cambió. Revisa la venta.");
  }
  return amount;
}

/** Cantidad por producto, sumando las líneas repetidas. */
function quantityByProduct(input: SaleInput): Map<string, Decimal> {
  const out = new Map<string, Decimal>();
  for (const i of input.items ?? []) out.set(i.productId, (out.get(i.productId) ?? ZERO).plus(i.quantity));
  return out;
}

const isClientIdConflict = (e: unknown): boolean => {
  if (!(e instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const meta = e.meta as { code?: string; message?: string; target?: unknown } | undefined;
  if (e.code === "P2010") return meta?.code === "23505" && String(meta?.message).includes("clientId");
  return e.code === "P2002" && String(meta?.target).includes("clientId");
};

export async function createSale(actor: Actor, input: SaleInput): Promise<CreateSaleResult> {
  const { storeId } = actor;
  const hasCredit = input.credit.gt(0);
  const customerId = input.customerId ?? null;
  const quantities = quantityByProduct(input);
  const productIds = [...quantities.keys()];
  const includeCost = can(actor.role, "stats.profit.read");

  const run = () =>
    prisma.$transaction(async (tx): Promise<CreateSaleResult> => {
      // 1) Cliente, 2) productos por id. No se rechaza nada todavía: primero hay que mirar el clientId.
      let customer: { id: string; name: string; isActive: boolean } | undefined;
      if (customerId) {
        [customer] = (await tx.$queryRawUnsafe(
          `SELECT id, name, "isActive" FROM "Customer" WHERE id = $1 AND "storeId" = $2 ${hasCredit ? "FOR UPDATE" : "FOR KEY SHARE"}`,
          customerId,
          storeId
        )) as Array<{ id: string; name: string; isActive: boolean }>;
      }
      const products = new Map<string, LockedProduct>();
      if (productIds.length > 0) {
        const rows = (await tx.$queryRawUnsafe(
          `SELECT id, name, unit::text AS unit, "salePrice", "unitCost", "isActive", "trackStockSince"
             FROM "Product" WHERE "storeId" = $1 AND id = ANY($2::text[]) ORDER BY id FOR SHARE`,
          storeId,
          productIds
        )) as LockedProduct[];
        for (const p of rows) products.set(p.id, p);
      }

      // Sentencia aparte, después de los bloqueos: ve lo que confirmó quien iba delante (clientId, saldo y stock).
      const params: unknown[] = [storeId, input.clientId];
      const param = (v: unknown) => `$${params.push(v)}`;
      const balanceSql = hasCredit ? BALANCE_EXPR("$1", `${param(customerId)}::text`) : "NULL::numeric";
      const stocksSql = productIds.length
        ? `(SELECT jsonb_object_agg(p.id, (${stockSql("p")})::text) FROM "Product" p
             WHERE p."storeId" = $1 AND p.id = ANY(${param(productIds)}::text[]) AND p."trackStock")`
        : "NULL::jsonb";
      const [seen] = (await tx.$queryRawUnsafe(
        `SELECT (SELECT id FROM "Sale" WHERE "storeId" = $1 AND "clientId" = $2) AS existing,
                ${balanceSql} AS balance, ${stocksSql} AS stocks`,
        ...params
      )) as Array<{ existing: string | null; balance: Prisma.Decimal | null; stocks: Record<string, string> | null }>;
      const stocks = seen.stocks ?? {};

      const warningsFor = (sold: (productId: string) => Decimal): StockWarning[] =>
        Object.entries(stocks)
          .map(([productId, stock]) => ({ productId, stock: new Decimal(stock).minus(sold(productId)) }))
          .filter((w) => w.stock.isNegative() && !w.stock.isZero())
          .map((w) => ({ productId: w.productId, name: products.get(w.productId)!.name, stock: w.stock.toFixed() }));

      if (seen.existing) {
        const sale = (await readSale(tx, storeId, seen.existing, { includeCost }))!;
        let balance: string | undefined;
        if (money(sale.credit).gt(0) && sale.customer) {
          const [b] = (await tx.$queryRawUnsafe(
            `SELECT ${BALANCE_EXPR("$1", "$2")} AS balance`,
            storeId,
            sale.customer.id
          )) as Array<{ balance: Prisma.Decimal }>;
          balance = pesos(b.balance);
        }
        // La venta ya está descontada: se avisa lo que hoy esté en negativo.
        return { created: false, sale, ...(balance ? { balance } : {}), warnings: warningsFor(() => ZERO) };
      }

      if (customerId && !customer) {
        throw new HttpError(422, "RELATED_ENTITY_NOT_FOUND", "No encontramos a ese cliente");
      }
      if (hasCredit) {
        if (!can(actor.role, "fiado.create")) throw forbidden();
        if (!customer!.isActive) {
          throw new HttpError(409, "CUSTOMER_ARCHIVED", "Este cliente está archivado. Reactívalo para fiarle.");
        }
      }
      const lines = buildLines(actor, input, products);
      const amount = saleAmount(input, lines);
      const paid = liquidar(amount, { cash: input.cash, transfer: input.transfer, credit: input.credit });
      if (!paid) throw new HttpError(400, "PAYMENT_MISMATCH", "Los pagos no suman el total");

      const now = new Date(); // después de los bloqueos
      const date = fechaEfectiva(input.occurredAt, now);
      const transferMethod = input.transferMethod ?? null;
      const paymentType = tipoDePago(paid, transferMethod);

      let totalCost: Decimal | null = null;
      if (lines.length > 0 && lines.every((l) => l.unitCost !== null)) {
        const sum = sumarSubtotalesCosto(lines);
        if (sum.lte(MAX_TOTAL_COST)) totalCost = sum;
      }

      const saleId = randomUUID();
      const insert: unknown[] = [
        saleId,
        input.clientId,
        storeId,
        actor.userId,
        customerId,
        paymentType,
        paid.total.toFixed(2),
        paid.cash.toFixed(2),
        paid.transfer.toFixed(2),
        paid.credit.toFixed(2),
        transferMethod,
        input.discount.toFixed(2),
        paid.rounding.toFixed(2),
        totalCost?.toFixed(2) ?? null,
        input.note,
        date.soldAt.toISOString(),
        date.occurredAtDevice?.toISOString() ?? null,
        date.dateNeedsReview,
      ];
      const saleSql = `INSERT INTO "Sale" (id, "clientId", "storeId", "createdByUserId", "customerId", "paymentType", total,
          "cashAmount", "transferAmount", "creditAmount", "transferMethod", "discountAmount", "roundingAmount", "totalCost",
          note, "soldAt", "occurredAtDevice", "dateNeedsReview")
        VALUES ($1, $2, $3, $4, $5::text, $6::text::"PaymentType", $7::text::numeric, $8::text::numeric, $9::text::numeric,
          $10::text::numeric, $11::text::"PayMethod", $12::text::numeric, $13::text::numeric, $14::text::numeric, $15::text,
          $16::text::timestamptz AT TIME ZONE 'UTC', $17::text::timestamptz AT TIME ZONE 'UTC', $18::boolean)`;

      if (lines.length === 0) {
        await tx.$executeRawUnsafe(saleSql, ...insert);
      } else {
        // Venta y líneas en UNA sentencia (un viaje). El id de línea conserva el orden en que se anotaron.
        const rows = lines.map((l, i) => ({
          id: `${saleId}_${String(i).padStart(3, "0")}`,
          productId: l.product.id,
          productName: l.product.name,
          unit: l.product.unit,
          quantity: l.quantity.toFixed(3),
          listPrice: l.listPrice.toFixed(2),
          unitPrice: l.unitPrice.toFixed(2),
          subtotal: l.subtotal.toFixed(2),
          unitCost: l.unitCost?.toFixed(4) ?? null,
        }));
        await tx.$executeRawUnsafe(
          `WITH s AS (${saleSql} RETURNING id, "storeId")
           INSERT INTO "SaleItem" (id, "storeId", "saleId", "productId", "productName", unit, quantity, "listPrice",
             "unitPrice", subtotal, "unitCost")
           SELECT x.id, s."storeId", s.id, x."productId", x."productName", x.unit::"ProductUnit", x.quantity::numeric,
                  x."listPrice"::numeric, x."unitPrice"::numeric, x.subtotal::numeric, x."unitCost"::numeric
             FROM s CROSS JOIN jsonb_to_recordset($19::text::jsonb) AS x(id text, "productId" text, "productName" text,
                  unit text, quantity text, "listPrice" text, "unitPrice" text, subtotal text, "unitCost" text)`,
          ...insert,
          JSON.stringify(rows)
        );
      }

      const sale: SaleDTO = {
        id: saleId,
        at: date.soldAt.toISOString(),
        total: moneyToString(paid.total),
        roundingAmount: moneyToString(paid.rounding),
        discount: moneyToString(input.discount),
        cash: moneyToString(paid.cash),
        transfer: moneyToString(paid.transfer),
        transferMethod,
        credit: moneyToString(paid.credit),
        paymentType,
        note: input.note,
        customer: customer ? { id: customer.id, name: customer.name } : null,
        createdBy: { id: actor.userId, name: actor.userName },
        voided: false,
        voidedAt: null,
        voidReason: null,
        voidedBy: null,
        dateNeedsReview: date.dateNeedsReview,
        occurredAtDevice: date.occurredAtDevice?.toISOString() ?? null,
        ...(includeCost ? { totalCost: totalCost ? moneyToString(totalCost) : null } : {}),
        items: lines.map((l) => ({
          productId: l.product.id,
          name: l.product.name,
          unit: l.product.unit,
          quantity: l.quantity.toFixed(),
          listPrice: moneyToString(l.listPrice),
          unitPrice: moneyToString(l.unitPrice),
          subtotal: moneyToString(l.subtotal),
          ...(includeCost ? { unitCost: costo(l.unitCost) } : {}),
        })),
      };

      // Una venta fechada antes de activar el inventario no descuenta (§2f).
      const sold = (id: string) => {
        const since = products.get(id)!.trackStockSince;
        return since && date.soldAt >= since ? quantities.get(id)! : ZERO;
      };
      return {
        created: true,
        sale,
        ...(hasCredit ? { balance: moneyToString(money(seen.balance!.toString()).plus(paid.credit)) } : {}),
        warnings: warningsFor(sold),
      };
    }, TX_OPTIONS);

  try {
    return await run();
  } catch (e) {
    // El mismo clientId entró en paralelo sin un bloqueo que los pusiera en fila: ahora sí lo encuentra.
    if (isClientIdConflict(e)) return run();
    throw e;
  }
}

const sumarSubtotalesCosto = (lines: Line[]): Decimal =>
  sumarSubtotales(lines.map((l) => l.unitCost!.times(l.quantity))).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

// ---------- Listar ----------
export const SALE_MEDIOS = ["efectivo", "transferencia", "fiado"] as const;
export type SaleMedio = (typeof SALE_MEDIOS)[number];

const MEDIO_SQL: Record<SaleMedio, string> = {
  efectivo: `v."cashAmount" > 0`,
  transferencia: `v."transferAmount" > 0`,
  fiado: FIADO.condicion,
};

export interface SaleSummaryDTO {
  id: string;
  at: string;
  total: string;
  cash: string;
  transfer: string;
  transferMethod: string | null;
  credit: string;
  paymentType: PaymentTypeName;
  customer: Ref;
  createdBy: Ref;
  voided: boolean;
  dateNeedsReview: boolean;
  occurredAtDevice: string | null;
  /** 0 = venta por valor. */
  itemCount: number;
  /** Los primeros nombres, para el resumen de la línea. */
  itemNames: string[];
}

const badFilter = () => new HttpError(400, "BAD_REQUEST", "Ese filtro no es válido");

/** "YYYY-MM-DD" → rango del día en Bogotá. */
function dayRange(key: string) {
  const noon = new Date(`${key}T12:00:00-05:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(noon.getTime()) || noon.toISOString().slice(0, 10) !== key) {
    throw badFilter();
  }
  return bogotaDayRange(noon);
}

export async function listSales(
  actor: Actor,
  opts: { cursor?: string | null; desde?: string | null; hasta?: string | null; medio?: string | null; cliente?: string | null }
): Promise<{ sales: SaleSummaryDTO[]; nextCursor: string | null }> {
  const params: unknown[] = [actor.storeId];
  const param = (v: unknown) => `$${params.push(v)}`;
  const where = [`v."storeId" = $1`];
  if (actor.role !== "OWNER") where.push(`v."createdByUserId" = ${param(actor.userId)}`);
  const instant = (d: Date) => `(${param(d.toISOString())}::text::timestamptz AT TIME ZONE 'UTC')`;
  if (opts.desde) where.push(`v."soldAt" >= ${instant(dayRange(opts.desde).gte)}`);
  if (opts.hasta) where.push(`v."soldAt" < ${instant(dayRange(opts.hasta).lt)}`);
  if (opts.medio) {
    if (!(SALE_MEDIOS as readonly string[]).includes(opts.medio)) throw badFilter();
    where.push(MEDIO_SQL[opts.medio as SaleMedio]);
  }
  if (opts.cliente) where.push(`v."customerId" = ${param(opts.cliente.replace(/\u0000/g, "").slice(0, 64))}`);
  if (opts.cursor) {
    const [at, id] = decodeCursor(opts.cursor);
    if (Number.isNaN(Date.parse(at))) throw new HttpError(400, "INVALID_CURSOR", "No pudimos seguir la lista. Vuelve a empezar.");
    where.push(`(v."soldAt", v.id) < (${instant(new Date(at))}, ${param(id)}::text)`);
  }

  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT ${SALE_COLUMNS}, li.names, li.n
       FROM "Sale" v ${SALE_JOINS}
       LEFT JOIN LATERAL (
         SELECT (array_agg(i."productName" ORDER BY i.id))[1:${SUMMARY_NAMES}] AS names, COUNT(*)::int AS n
           FROM "SaleItem" i WHERE i."storeId" = v."storeId" AND i."saleId" = v.id) li ON true
      WHERE ${where.join(" AND ")}
      ORDER BY v."soldAt" DESC, v.id DESC
      LIMIT ${SALES_PAGE_SIZE + 1}`,
    ...params
  ))) as Array<Omit<SaleRow, "items" | "voided_by"> & { names: string[] | null; n: number }>;

  const page = rows.slice(0, SALES_PAGE_SIZE);
  const last = page.at(-1);
  return {
    sales: page.map((r) => ({
      id: r.id,
      at: r.soldAt.toISOString(),
      total: pesos(r.total),
      cash: pesos(r.cashAmount),
      transfer: pesos(r.transferAmount),
      transferMethod: r.transferMethod,
      credit: pesos(r.creditAmount),
      paymentType: r.paymentType,
      customer: r.customerId ? { id: r.customerId, name: r.customer_name ?? "" } : null,
      createdBy: r.createdByUserId ? { id: r.createdByUserId, name: r.by_name ?? "" } : null,
      voided: r.voidedAt !== null,
      dateNeedsReview: r.dateNeedsReview,
      occurredAtDevice: r.occurredAtDevice?.toISOString() ?? null,
      itemCount: r.n,
      itemNames: r.names ?? [],
    })),
    nextCursor:
      rows.length > SALES_PAGE_SIZE && last
        ? Buffer.from(JSON.stringify([last.soldAt.toISOString(), last.id])).toString("base64url")
        : null,
  };
}

// ---------- Anular ----------
/**
 * Anula cualquier venta de la tienda (D11, sin límite de antigüedad). El stock y el dinero salen solos de las cuentas.
 * Con parte fiada bloquea al cliente y no deja el saldo en negativo. Devuelve el saldo que queda (solo si había fiado).
 */
export async function voidSale(storeId: string, userId: string, saleId: string, reason: string): Promise<{ balance?: string }> {
  return prisma.$transaction(async (tx) => {
    const [sale] = (await tx.$queryRawUnsafe(
      `WITH s AS (SELECT v.id, v."customerId", ${FIADO.monto} AS credit, v."voidedAt" FROM "Sale" v WHERE v.id = $1 AND v."storeId" = $2),
            l AS (SELECT c.id FROM "Customer" c, s WHERE s.credit > 0 AND c.id = s."customerId" AND c."storeId" = $2 FOR UPDATE OF c)
       SELECT s.*, (SELECT id FROM l) AS locked FROM s`,
      saleId,
      storeId
    )) as Array<{ customerId: string | null; credit: Prisma.Decimal; voidedAt: Date | null }>;
    if (!sale) throw notFoundSale();
    const alreadyVoided = () => new HttpError(409, "ALREADY_VOIDED", "Esta venta ya está anulada.");
    if (sale.voidedAt) throw alreadyVoided();

    const credit = money(sale.credit.toString());
    let balance: Decimal | null = null;
    if (credit.gt(0)) {
      // Con el cliente bloqueado se relee el saldo y el estado (otra anulación o un abono pudieron ganar la carrera).
      const [cur] = (await tx.$queryRawUnsafe(
        `SELECT ${BALANCE_EXPR("$1", "$2")} AS balance, (SELECT "voidedAt" FROM "Sale" WHERE id = $3 AND "storeId" = $1) AS "voidedAt"`,
        storeId,
        sale.customerId,
        saleId
      )) as Array<{ balance: Prisma.Decimal; voidedAt: Date | null }>;
      if (cur.voidedAt) throw alreadyVoided();
      balance = money(cur.balance.toString()).minus(credit);
      if (balance.isNegative() && !balance.isZero()) {
        throw new HttpError(
          409,
          "WOULD_GO_NEGATIVE",
          "Este cliente ya abonó más de lo que quedaría debiendo. Anula primero los abonos que correspondan."
        );
      }
    }

    const r = await tx.sale.updateMany({
      where: { id: saleId, storeId, voidedAt: null },
      data: { voidedAt: new Date(), voidedByUserId: userId, voidReason: reason },
    });
    if (r.count === 0) throw alreadyVoided();
    return balance ? { balance: moneyToString(balance) } : {};
  }, TX_OPTIONS);
}
