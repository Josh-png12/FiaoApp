// =====================================================================
// lib/stock.ts — Entradas de inventario (Sprint 2, paso 2a). SOLO Node.
//
//   - Append-only: una entrada se agrega o se anula (con motivo y autor); nunca se edita ni se borra.
//   - La PRIMERA entrada activa trackStock/trackStockSince en la misma transacción, con la fila del producto bloqueada:
//     dos primeras entradas a la vez dejan una sola fecha de corte. Anular NO desactiva el inventario.
//   - El autor sale de la sesión. Idempotente por clientId (único por tienda).
//
// VIAJES A LA BD (sin contar la sesión):
//   agregar ........... 5 (+1 si activa el inventario o trae costo): BEGIN, bloqueo, clientId+stock, INSERT, [UPDATE], COMMIT
//   ver entradas ...... 1
//   anular ............ 2 (UPDATE condicional + stock)
// =====================================================================
import Decimal from "decimal.js";
import { Prisma } from "@prisma/client";
import { TX_OPTIONS } from "@/lib/fiados";
import { HttpError } from "@/lib/http";
import { MAX_AMOUNT, money, moneyToString } from "@/lib/money";
import { leer } from "@/lib/conexion";
import { prisma } from "@/lib/prisma";
import { assertQuantityForUnit, decodeCursor, productNotFound, stockSql } from "@/lib/productos";
import type { ProductUnitName, StockEntryInput } from "@/lib/validators/product";

export const ENTRIES_PAGE_SIZE = 30;

export interface StockEntryDTO {
  id: string;
  productId: string;
  quantity: string;
  /** null = sin costo. */
  totalCost: string | null;
  unitCost: string | null;
  at: string;
  voided: boolean;
  voidReason: string | null;
}

interface EntryRow {
  id: string;
  productId: string;
  quantity: Prisma.Decimal;
  totalCost: Prisma.Decimal | null;
  unitCost: Prisma.Decimal | null;
  enteredAt: Date;
  voidedAt: Date | null;
  voidReason: string | null;
}

const text = (v: Prisma.Decimal | Decimal) => new Decimal(v.toString()).toFixed();

const toDTO = (e: EntryRow): StockEntryDTO => ({
  id: e.id,
  productId: e.productId,
  quantity: text(e.quantity),
  totalCost: e.totalCost === null ? null : moneyToString(money(e.totalCost.toString())),
  unitCost: e.unitCost === null ? null : new Decimal(e.unitCost.toString()).toFixed(4),
  at: e.enteredAt.toISOString(),
  voided: e.voidedAt !== null,
  voidReason: e.voidReason,
});

const ENTRY_COLUMNS = `e.id, e."productId", e.quantity, e."totalCost", e."unitCost", e."enteredAt", e."voidedAt", e."voidReason"`;

export interface AddEntryResult {
  created: boolean;
  entry: StockEntryDTO;
  stock: string | null;
}

/** Costo por unidad a 4 decimales a partir del costo del lote; rechaza lo que no cabe o se vuelve 0. */
export function unitCostOf(totalCost: Decimal, quantity: Decimal): Decimal {
  const unit = totalCost.dividedBy(quantity).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  if (unit.gt(MAX_AMOUNT)) throw new HttpError(400, "TOO_LARGE_AMOUNT", "El costo por unidad queda demasiado grande");
  if (unit.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).isZero()) {
    throw new HttpError(400, "INVALID_AMOUNT", "El costo por unidad queda en menos de un centavo");
  }
  return unit;
}

/** "Agregar stock". Sin costo se conserva el costo que tenía el producto. */
export async function addStockEntry(
  storeId: string,
  userId: string,
  productId: string,
  input: StockEntryInput
): Promise<AddEntryResult> {
  const run = () =>
    prisma.$transaction(async (tx): Promise<AddEntryResult> => {
      // Con READ COMMITTED, quien espera el bloqueo recibe la versión más reciente de la fila.
      const [product] = (await tx.$queryRawUnsafe(
        `SELECT unit::text AS unit, "isActive", "trackStock" FROM "Product" WHERE "storeId" = $1 AND id = $2 FOR UPDATE`,
        storeId,
        productId
      )) as Array<{ unit: ProductUnitName; isActive: boolean; trackStock: boolean }>;
      if (!product) throw productNotFound();

      // Sentencia aparte (después del bloqueo): ve lo que confirmó quien iba delante. Si el clientId ya existe, se
      // devuelve esa entrada con el stock de SU producto.
      const [seen] = (await tx.$queryRawUnsafe(
        `SELECT ${ENTRY_COLUMNS}, p."trackStock", ${stockSql("p")} AS stock
           FROM "Product" p
           LEFT JOIN "StockEntry" e ON e."storeId" = p."storeId" AND e."clientId" = $3
          WHERE p."storeId" = $1
            AND p.id = COALESCE((SELECT "productId" FROM "StockEntry" WHERE "storeId" = $1 AND "clientId" = $3), $2)`,
        storeId,
        productId,
        input.clientId
      )) as Array<EntryRow & { id: string | null; trackStock: boolean; stock: Prisma.Decimal }>;
      if (seen.id) {
        return { created: false, entry: toDTO(seen as EntryRow), stock: seen.trackStock ? text(seen.stock) : null };
      }

      if (!product.isActive) {
        throw new HttpError(422, "RELATED_ENTITY_NOT_FOUND", "Este producto está archivado. Restáuralo para agregarle stock.");
      }
      assertQuantityForUnit(input.quantity, product.unit);
      const totalCost = input.totalCost ?? null;
      const unitCost = totalCost ? unitCostOf(totalCost, input.quantity) : null;

      const entry = await tx.stockEntry.create({
        data: {
          storeId,
          productId,
          clientId: input.clientId,
          createdByUserId: userId,
          quantity: input.quantity.toFixed(3),
          totalCost: totalCost?.toFixed(2) ?? null,
          unitCost: unitCost?.toFixed(4) ?? null,
        },
      });
      if (!product.trackStock || unitCost) {
        await tx.product.updateMany({
          where: { id: productId, storeId },
          data: {
            ...(product.trackStock ? {} : { trackStock: true, trackStockSince: new Date() }),
            ...(unitCost ? { unitCost: unitCost.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2) } : {}),
          },
        });
      }
      // Stock después = lo que había + esta entrada. Si se acaba de activar, las ventas anteriores no descuentan
      // (stockSql con trackStockSince NULL no resta ninguna).
      return { created: true, entry: toDTO(entry), stock: text(new Decimal(seen.stock.toString()).plus(input.quantity)) };
    }, TX_OPTIONS);

  try {
    return await run();
  } catch (e) {
    // Mismo clientId a la vez sobre dos productos distintos (no comparten bloqueo): releer.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return run();
    throw e;
  }
}

// ---------- Ver ----------
const encodeCursor = (e: EntryRow) => Buffer.from(JSON.stringify([e.enteredAt.toISOString(), e.id])).toString("base64url");

/** Entradas del producto, de la más reciente a la más vieja, anuladas incluidas. */
export async function listStockEntries(
  storeId: string,
  productId: string,
  cursor?: string | null
): Promise<{ entries: StockEntryDTO[]; nextCursor: string | null }> {
  const [at, id] = cursor ? decodeCursor(cursor) : [null, null];
  if (at !== null && Number.isNaN(Date.parse(at))) {
    throw new HttpError(400, "INVALID_CURSOR", "No pudimos seguir la lista. Vuelve a empezar.");
  }
  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT ${ENTRY_COLUMNS}
       FROM "Product" p
       LEFT JOIN LATERAL (
         SELECT * FROM "StockEntry" x
          WHERE x."storeId" = p."storeId" AND x."productId" = p.id
            AND ($3::text IS NULL OR (x."enteredAt", x.id) < (($3::timestamptz AT TIME ZONE 'UTC'), $4::text))
          ORDER BY x."enteredAt" DESC, x.id DESC
          LIMIT ${ENTRIES_PAGE_SIZE + 1}) e ON true
      WHERE p."storeId" = $1 AND p.id = $2
      ORDER BY e."enteredAt" DESC, e.id DESC`,
    storeId,
    productId,
    at === null ? null : new Date(at).toISOString(),
    id
  ))) as Array<EntryRow & { id: string | null }>;
  if (rows.length === 0) throw productNotFound(); // el producto sin entradas trae una fila vacía

  const found = rows.filter((r) => r.id !== null) as EntryRow[];
  const page = found.slice(0, ENTRIES_PAGE_SIZE);
  return {
    entries: page.map(toDTO),
    nextCursor: found.length > ENTRIES_PAGE_SIZE ? encodeCursor(page[page.length - 1]) : null,
  };
}

// ---------- Anular ----------
/** Devuelve el stock que queda (puede ser negativo). No toca ventas, trackStockSince ni el costo del producto. */
export async function voidStockEntry(storeId: string, userId: string, entryId: string, reason: string): Promise<{ stock: string | null }> {
  // Condicional y en una sola sentencia: de dos anulaciones a la vez, solo una encuentra la fila sin anular.
  const [voided] = (await prisma.$queryRawUnsafe(
    `UPDATE "StockEntry" SET "voidedAt" = (now() AT TIME ZONE 'UTC'), "voidedByUserId" = $3, "voidReason" = $4
      WHERE "storeId" = $1 AND id = $2 AND "voidedAt" IS NULL
      RETURNING "productId"`,
    storeId,
    entryId,
    userId,
    reason
  )) as Array<{ productId: string }>;
  if (!voided) {
    const exists = await prisma.stockEntry.findFirst({ where: { id: entryId, storeId }, select: { id: true } });
    if (exists) throw new HttpError(409, "ALREADY_VOIDED", "Esta entrada ya está anulada.");
    throw new HttpError(404, "NOT_FOUND", "No encontramos esa entrada");
  }
  const [p] = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT CASE WHEN p."trackStock" THEN ${stockSql("p")} END AS stock FROM "Product" p WHERE p."storeId" = $1 AND p.id = $2`,
    storeId,
    voided.productId
  ))) as Array<{ stock: Prisma.Decimal | null }>;
  return { stock: p.stock === null ? null : text(p.stock) };
}
