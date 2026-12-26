// Utilidades compartidas de las pruebas de integración (dos tiendas A y B).
// Usan el cliente Prisma crudo a propósito: hay que intentar escrituras que
// storeDb no permitiría y comprobar que la BD las rechaza por sí sola.
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { generateStoreCode } from "@/lib/store-code";
import { insertWithColdRetry, withColdRetry, type ColdRetryOptions } from "./cold";

export { prisma };

let counter = 0;
const next = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;

/** Vacía todas las tablas de negocio (solo existe la BD de pruebas aquí). */
export async function resetDb() {
  await withColdRetry(() => truncateAll());
}

async function truncateAll() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuthEvent","RateLimit","SaleItem","Sale","Payment","StockEntry","SupplierDebt","CashClosing",' +
      '"Product","Category","Supplier","Customer","User","Store" RESTART IDENTITY CASCADE'
  );
}

export interface Seed {
  storeId: string;
  userId: string;
  customerId: string;
  categoryId: string;
  supplierId: string;
  productId: string;
  saleId: string;
}

/** Crea una tienda completa con una fila de cada entidad referenciable. */
export async function seedStore(tag: string, retry?: ColdRetryOptions): Promise<Seed> {
  const n = next();
  const code = generateStoreCode();
  // ids fijados aquí para que cada inserción se pueda reintentar sin duplicar (ver insertWithColdRetry).
  const seed: Seed = {
    storeId: randomUUID(),
    userId: randomUUID(),
    customerId: randomUUID(),
    categoryId: randomUUID(),
    supplierId: randomUUID(),
    productId: randomUUID(),
    saleId: randomUUID(),
  };
  const { storeId, userId, customerId, categoryId, supplierId, productId, saleId } = seed;
  const insert = (op: () => PromiseLike<unknown>) => insertWithColdRetry(op, retry);

  await insert(() => prisma.store.create({ data: { id: storeId, name: `Tienda ${tag}`, phone: `S${n}`, code } }));
  await Promise.all([
    insert(() => prisma.user.create({ data: { id: userId, storeId, name: `Dueño ${tag}`, phone: `U${n}`, pinHash: "x" } })),
    insert(() => prisma.customer.create({ data: { id: customerId, storeId, name: `Cliente ${tag}` } })),
    insert(() => prisma.category.create({ data: { id: categoryId, storeId, name: `Cat ${tag}` } })),
    insert(() => prisma.supplier.create({ data: { id: supplierId, storeId, name: `Prov ${tag}` } })),
  ]);
  await insert(() =>
    prisma.product.create({ data: { id: productId, storeId, name: `Producto ${tag}`, salePrice: "1000", categoryId } })
  );
  await insert(() =>
    prisma.sale.create({ data: { id: saleId, storeId, paymentType: "CASH", total: "1000", createdByUserId: userId } })
  );
  return seed;
}

export async function seedTwoStores() {
  const [A, B] = await Promise.all([seedStore("A"), seedStore("B")]);
  return { A, B };
}

export interface DbRejection {
  name: string;
  code?: string;
  message: string;
}

/** Ejecuta la operación y devuelve el error; falla si la BD la dejó pasar. */
export async function rejection(op: PromiseLike<unknown>): Promise<DbRejection> {
  try {
    await op;
  } catch (e) {
    const err = e as { name?: string; code?: string; message?: string };
    return { name: err.name ?? "Error", code: err.code, message: err.message ?? String(e) };
  }
  throw new Error("Se esperaba que la BD rechazara la operación, pero fue aceptada.");
}
