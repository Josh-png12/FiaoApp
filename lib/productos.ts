// =====================================================================
// lib/productos.ts — Catálogo (Sprint 2, paso 2a). SOLO Node.
//
//   - TODA función recibe el storeId de la SESIÓN y lo pone en el WHERE de cada consulta.
//   - El stock NUNCA se guarda: se deriva con stockSql() (entradas no anuladas − vendido desde trackStockSince).
//     Puede quedar negativo. Con trackStock = false es null.
//   - Editar no toca ventas pasadas: cada línea guarda su foto. Nunca se borra un producto; se archiva.
//   - includeCost = false: el costo ni se consulta ni viaja (la clave se omite).
//
// VIAJES A LA BD (sin contar la sesión):
//   listar / frecuentes / estante ........ 1
//   crear sin / con existencias .......... 4 / 5   (BEGIN, clientId+nombre, INSERT, [INSERT entrada], COMMIT)
//   editar .............................. 5       (+1 si cambia la unidad, +1 si cambia el nombre)
// =====================================================================
import Decimal from "decimal.js";
import { Prisma } from "@prisma/client";
import { startOfBogotaDay } from "@/lib/dates";
import { TX_OPTIONS } from "@/lib/fiados";
import { HttpError } from "@/lib/http";
import { MAX_AMOUNT, money, moneyToString } from "@/lib/money";
import { leer } from "@/lib/conexion";
import { prisma } from "@/lib/prisma";
import { contieneSql, patronContiene, sinTildesSql } from "@/lib/search";
import type { ProductCreateInput, ProductPatchInput, ProductUnitName } from "@/lib/validators/product";

export const PRODUCTS_PAGE_SIZE = 30;
export const FREQUENT_LIMIT = 8;
const FREQUENT_DAYS = 30;

export interface ProductDTO {
  id: string;
  name: string;
  unit: ProductUnitName;
  salePrice: string;
  iconKey: string | null;
  isActive: boolean;
  /** null = este producto no lleva inventario. */
  stock: string | null;
  /** Solo para quien puede ver costos; null = sin costo. */
  unitCost?: string | null;
}

export interface Warning {
  code: "DUPLICATE_NAME";
  message: string;
}

/**
 * Stock derivado del producto cuya fila tiene el alias dado (constante del código). Sin trackStockSince no se descuenta
 * ninguna venta (la comparación con NULL no es verdadera), así que sirve también justo antes de activar el inventario.
 */
export const stockSql = (p: "p") =>
  `(COALESCE((SELECT SUM(e.quantity) FROM "StockEntry" e
      WHERE e."storeId" = ${p}."storeId" AND e."productId" = ${p}.id AND e."voidedAt" IS NULL), 0)
  - COALESCE((SELECT SUM(i.quantity) FROM "SaleItem" i JOIN "Sale" s ON s.id = i."saleId" AND s."storeId" = i."storeId"
      WHERE i."storeId" = ${p}."storeId" AND i."productId" = ${p}.id AND s."voidedAt" IS NULL
        AND s."soldAt" >= ${p}."trackStockSince"), 0))`;

export function assertQuantityForUnit(quantity: Decimal, unit: ProductUnitName): void {
  if (unit === "UNIDAD" && !quantity.isInteger()) {
    throw new HttpError(400, "INVALID_QUANTITY", "Este producto se cuenta por unidades: escribe un número entero");
  }
}

export const productNotFound = () => new HttpError(404, "NOT_FOUND", "No encontramos ese producto");

const DUPLICATE: Warning = { code: "DUPLICATE_NAME", message: "Ya tienes otro producto con ese nombre" };

interface ProductRow {
  id: string;
  name: string;
  unit: ProductUnitName;
  salePrice: Prisma.Decimal;
  unitCost?: Prisma.Decimal | null;
  iconKey: string | null;
  isActive: boolean;
  stock: Prisma.Decimal | null;
  sort_key: string;
}

const columns = (includeCost: boolean) =>
  `p.id, p.name, p.unit::text AS unit, p."salePrice", p."iconKey", p."isActive",${includeCost ? ` p."unitCost",` : ""}
   CASE WHEN p."trackStock" THEN ${stockSql("p")} END AS stock`;

const decimalText = (v: Prisma.Decimal | Decimal) => new Decimal(v.toString()).toFixed();
const moneyText = (v: Prisma.Decimal | Decimal) => moneyToString(money(v.toString()));

function toDTO(r: ProductRow, includeCost: boolean): ProductDTO {
  return {
    id: r.id,
    name: r.name,
    unit: r.unit,
    salePrice: moneyText(r.salePrice),
    iconKey: r.iconKey,
    isActive: r.isActive,
    stock: r.stock === null ? null : decimalText(r.stock),
    ...(includeCost ? { unitCost: r.unitCost ? moneyText(r.unitCost) : null } : {}),
  };
}

// ---------- Lista ----------
const encodeCursor = (parts: [string, string]) => Buffer.from(JSON.stringify(parts)).toString("base64url");

/** El cursor es opaco y no concede nada: la tienda se filtra aparte. */
export function decodeCursor(cursor: string): [string, string] {
  try {
    const v = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "string" && x.length <= 200 && !x.includes("\u0000"))) {
      return v as [string, string];
    }
  } catch {
    // cae al error de abajo
  }
  throw new HttpError(400, "INVALID_CURSOR", "No pudimos seguir la lista. Vuelve a empezar.");
}

/** Productos por nombre, con su stock, en UNA consulta. */
export async function listProducts(
  storeId: string,
  opts: { q?: string; cursor?: string | null; archived?: boolean; includeCost: boolean }
): Promise<{ products: ProductDTO[]; nextCursor: string | null }> {
  const q = (opts.q ?? "").replace(/\u0000/g, "").trim().slice(0, 80);
  const [afterKey, afterId] = opts.cursor ? decodeCursor(opts.cursor) : [null, null];
  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT ${columns(opts.includeCost)}, p.sort_key
       FROM (SELECT x.*, lower(x.name) AS sort_key FROM "Product" x
              WHERE x."storeId" = $1 AND x."isActive" = $2
                AND ($3::text IS NULL OR ${contieneSql("x.name", "$3")})
                AND ($4::text IS NULL OR (lower(x.name), x.id) > ($4::text, $5::text))
              ORDER BY lower(x.name), x.id
              LIMIT ${PRODUCTS_PAGE_SIZE + 1}) p
      ORDER BY p.sort_key, p.id`,
    storeId,
    !opts.archived,
    patronContiene(q),
    afterKey,
    afterId
  ))) as ProductRow[];

  const page = rows.slice(0, PRODUCTS_PAGE_SIZE);
  const last = page.at(-1);
  return {
    products: page.map((r) => toDTO(r, opts.includeCost)),
    nextCursor: rows.length > PRODUCTS_PAGE_SIZE && last ? encodeCursor([last.sort_key, last.id]) : null,
  };
}

/** Los activos con más líneas vendidas (no anuladas) en 30 días, completando por orden alfabético. */
export async function frequentProducts(storeId: string, includeCost: boolean, now = new Date()): Promise<ProductDTO[]> {
  const since = new Date(now.getTime() - FREQUENT_DAYS * 24 * 3600_000);
  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT ${columns(includeCost)}
       FROM (SELECT x.*, COALESCE(f.n, 0) AS times, lower(x.name) AS sort_key FROM "Product" x
               LEFT JOIN (SELECT i."productId", COUNT(*) AS n FROM "SaleItem" i
                            JOIN "Sale" s ON s.id = i."saleId" AND s."storeId" = i."storeId"
                           WHERE i."storeId" = $1 AND s."voidedAt" IS NULL AND s."soldAt" >= ($2::timestamptz AT TIME ZONE 'UTC')
                           GROUP BY i."productId") f ON f."productId" = x.id
              WHERE x."storeId" = $1 AND x."isActive"
              ORDER BY times DESC, sort_key, x.id
              LIMIT ${FREQUENT_LIMIT}) p
      ORDER BY p.times DESC, p.sort_key, p.id`,
    storeId,
    since.toISOString()
  ))) as ProductRow[];
  return rows.map((r) => toDTO(r, includeCost));
}

/** Tope de productos que se cargan en la pantalla de vender. */
export const SHELF_LIMIT = 500;

/**
 * El estante de la pantalla de vender, en UNA consulta. El orden NO cambia durante el día: primero los 8 más vendidos
 * ANTES de hoy (día de Bogotá), luego los demás por nombre y al final los creados hoy, en el orden en que se crearon.
 * Solo activos (unidad, libra y kilo). NUNCA consulta el costo: son datos de la página.
 */
export async function shelfProducts(storeId: string, now = new Date()): Promise<ProductDTO[]> {
  const since = new Date(now.getTime() - FREQUENT_DAYS * 24 * 3600_000);
  const today = startOfBogotaDay(now);
  const rows = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT ${columns(false)}
       FROM (SELECT x.*, lower(x.name) AS sort_key, COALESCE(f.n, 0) AS times,
                    ROW_NUMBER() OVER (ORDER BY COALESCE(f.n, 0) DESC, lower(x.name), x.id) AS puesto,
                    x."createdAt" >= ($3::timestamptz AT TIME ZONE 'UTC') AS nuevo
               FROM "Product" x
               LEFT JOIN (SELECT i."productId", COUNT(*) AS n FROM "SaleItem" i
                            JOIN "Sale" s ON s.id = i."saleId" AND s."storeId" = i."storeId"
                           WHERE i."storeId" = $1 AND s."voidedAt" IS NULL AND s."soldAt" >= ($2::timestamptz AT TIME ZONE 'UTC')
                             AND s."soldAt" < ($3::timestamptz AT TIME ZONE 'UTC')
                           GROUP BY i."productId") f ON f."productId" = x.id
              WHERE x."storeId" = $1 AND x."isActive") p
      ORDER BY CASE WHEN p.times > 0 AND p.puesto <= ${FREQUENT_LIMIT} THEN p.puesto END,
               p.nuevo, CASE WHEN p.nuevo THEN p."createdAt" END, p.sort_key, p.id
      LIMIT ${SHELF_LIMIT}`,
    storeId,
    since.toISOString(),
    today.toISOString()
  ))) as ProductRow[];
  return rows.map((r) => toDTO(r, false));
}

type Db = Prisma.TransactionClient | typeof prisma;

/** Un producto de ESTA tienda, con su stock (1 viaje). Solo para respuestas al dueño: incluye el costo. */
async function readProduct(db: Db, storeId: string, id: string): Promise<ProductDTO> {
  const rows = (await db.$queryRawUnsafe(
    `SELECT ${columns(true)} FROM "Product" p WHERE p."storeId" = $1 AND p.id = $2`,
    storeId,
    id
  )) as ProductRow[];
  if (!rows[0]) throw productNotFound();
  return toDTO(rows[0], true);
}

// "Pina" y "Piña", "Cafe" y "Café" cuentan como el mismo nombre (lib/search.ts).
const sameName = (param: "$2") => `${sinTildesSql("x.name")} = ${sinTildesSql(`${param}::text`)}`;

// ---------- Crear ----------
export interface ProductResult {
  created: boolean;
  product: ProductDTO;
  warnings: Warning[];
}

export async function createProduct(storeId: string, userId: string, input: ProductCreateInput): Promise<ProductResult> {
  const initial = input.initialStock ?? null;
  const unitCost = input.unitCost ?? null;
  if (initial) assertQuantityForUnit(initial, input.unit);

  // Costo del lote inicial: solo si hay existencias y costo.
  const totalCost = initial?.gt(0) && unitCost ? unitCost.times(initial).toDecimalPlaces(2, Decimal.ROUND_HALF_UP) : null;
  if (totalCost?.gt(MAX_AMOUNT)) throw new HttpError(400, "TOO_LARGE_AMOUNT", "El costo de todas las existencias es demasiado grande");
  if (totalCost?.isZero()) throw new HttpError(400, "INVALID_QUANTITY", "Esa cantidad es demasiado pequeña");

  const run = () =>
    prisma.$transaction(async (tx): Promise<ProductResult> => {
      const [seen] = (await tx.$queryRawUnsafe(
        `SELECT (SELECT id FROM "Product" WHERE "storeId" = $1 AND "clientId" = $3) AS existing,
                EXISTS (SELECT 1 FROM "Product" x WHERE x."storeId" = $1 AND ${sameName("$2")}) AS duplicate`,
        storeId,
        input.name,
        input.clientId
      )) as Array<{ existing: string | null; duplicate: boolean }>;
      if (seen.existing) return { created: false, product: await readProduct(tx, storeId, seen.existing), warnings: [] };

      const now = new Date();
      const product = await tx.product.create({
        data: {
          storeId,
          clientId: input.clientId,
          name: input.name,
          unit: input.unit,
          iconKey: input.iconKey ?? null,
          salePrice: input.salePrice.toFixed(2),
          unitCost: unitCost?.toFixed(2) ?? null,
          trackStock: initial !== null,
          trackStockSince: initial !== null ? now : null,
        },
      });
      if (initial?.gt(0)) {
        await tx.stockEntry.create({
          data: {
            storeId,
            productId: product.id,
            createdByUserId: userId,
            quantity: initial.toFixed(3),
            totalCost: totalCost?.toFixed(2) ?? null,
            unitCost: totalCost ? unitCost!.toFixed(4) : null,
          },
        });
      }
      return {
        created: true,
        product: {
          id: product.id,
          name: product.name,
          unit: product.unit,
          salePrice: moneyText(input.salePrice),
          iconKey: product.iconKey,
          isActive: true,
          stock: initial === null ? null : initial.toFixed(),
          unitCost: unitCost ? moneyText(unitCost) : null,
        },
        warnings: seen.duplicate ? [DUPLICATE] : [],
      };
    }, TX_OPTIONS);

  try {
    return await run();
  } catch (e) {
    // Dos envíos del mismo clientId a la vez: el segundo choca con el índice único y ahora sí lo encuentra.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return run();
    throw e;
  }
}

// ---------- Editar / archivar / restaurar ----------
export async function updateProduct(
  storeId: string,
  id: string,
  patch: ProductPatchInput
): Promise<{ product: ProductDTO; warnings: Warning[] }> {
  return prisma.$transaction(async (tx) => {
    // El bloqueo serializa con "Agregar stock": la unidad no puede cambiar mientras entra la primera existencia.
    const [current] = (await tx.$queryRawUnsafe(
      `SELECT unit::text AS unit FROM "Product" WHERE "storeId" = $1 AND id = $2 FOR UPDATE`,
      storeId,
      id
    )) as Array<{ unit: ProductUnitName }>;
    if (!current) throw productNotFound();

    if (patch.unit !== undefined && patch.unit !== current.unit) {
      const [used] = (await tx.$queryRawUnsafe(
        `SELECT EXISTS (SELECT 1 FROM "SaleItem" WHERE "storeId" = $1 AND "productId" = $2)
             OR EXISTS (SELECT 1 FROM "StockEntry" WHERE "storeId" = $1 AND "productId" = $2) AS used`,
        storeId,
        id
      )) as Array<{ used: boolean }>;
      if (used.used) {
        throw new HttpError(409, "UNIT_LOCKED", "No puedes cambiar la unidad: este producto ya tiene ventas o entradas.");
      }
    }

    await tx.product.updateMany({
      where: { id, storeId },
      data: {
        name: patch.name,
        unit: patch.unit,
        iconKey: patch.iconKey,
        salePrice: patch.salePrice?.toFixed(2),
        unitCost: patch.unitCost === undefined ? undefined : (patch.unitCost?.toFixed(2) ?? null),
        isActive: patch.archived === undefined ? undefined : !patch.archived,
      },
    });

    let warnings: Warning[] = [];
    if (patch.name !== undefined) {
      const [r] = (await tx.$queryRawUnsafe(
        `SELECT EXISTS (SELECT 1 FROM "Product" x WHERE x."storeId" = $1 AND ${sameName("$2")} AND x.id <> $3) AS duplicate`,
        storeId,
        patch.name,
        id
      )) as Array<{ duplicate: boolean }>;
      if (r.duplicate) warnings = [DUPLICATE];
    }
    return { product: await readProduct(tx, storeId, id), warnings };
  }, TX_OPTIONS);
}
