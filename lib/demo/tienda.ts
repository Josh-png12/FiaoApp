// =====================================================================
// Crear, rehacer y borrar la tienda de demostración. SOLO Node. Es el ÚNICO código que borra filas.
//
// Guardas, en este orden:
//   1. revisarDestino(): nunca en producción ni contra una base que no sea la de desarrollo o la de pruebas.
//   2. revisarTienda(): si el id, el código o el celular reservados están en OTRA tienda, se aborta sin tocar nada.
//   3. Todo DELETE lleva el storeId de la demostración.
// Todo pasa en una transacción: o queda la tienda completa o queda como estaba.
// =====================================================================
import type { Prisma, PrismaClient } from "@prisma/client";
import { DEMO, revisarDestino } from "./constantes";
import type { DatosDemo } from "./generar";

export interface Destino {
  db: PrismaClient;
  /** La URL que de verdad usa `db`: es la que se revisa. */
  url: string | undefined;
  nodeEnv?: string;
}

const LOTE = 500;
const TX = { maxWait: 30_000, timeout: 600_000 };

type Tx = Prisma.TransactionClient;

/** Lanza si algo de lo reservado pertenece a otra tienda. Devuelve el tokenVersion más alto de sus usuarios, o null. */
async function revisarTienda(tx: Tx): Promise<number | null> {
  const tiendas = await tx.store.findMany({
    where: { OR: [{ id: DEMO.storeId }, { code: DEMO.code }, { phone: DEMO.phone }] },
    select: { id: true, code: true, phone: true },
  });
  if (tiendas.some((s) => s.id !== DEMO.storeId || s.code !== DEMO.code || s.phone !== DEMO.phone)) {
    throw new Error("El código o el celular reservados para la demostración son de otra tienda: no se toca nada.");
  }
  const usuarios = await tx.user.findMany({
    where: { OR: [{ phone: DEMO.phone }, { id: { in: [DEMO.owner.id, DEMO.employee.id] } }] },
    select: { storeId: true, tokenVersion: true },
  });
  if (usuarios.some((u) => u.storeId !== DEMO.storeId)) {
    throw new Error("El celular o un usuario de la demostración es de otra tienda: no se toca nada.");
  }
  return tiendas.length ? Math.max(0, ...usuarios.map((u) => u.tokenVersion)) : null;
}

async function borrar(tx: Tx): Promise<void> {
  const where = { storeId: DEMO.storeId };
  // El orden respeta las llaves foráneas.
  await tx.saleItem.deleteMany({ where });
  await tx.sale.deleteMany({ where });
  await tx.payment.deleteMany({ where });
  await tx.stockEntry.deleteMany({ where });
  await tx.supplierDebt.deleteMany({ where });
  await tx.cashClosing.deleteMany({ where });
  await tx.product.deleteMany({ where });
  await tx.category.deleteMany({ where });
  await tx.supplier.deleteMany({ where });
  await tx.customer.deleteMany({ where });
  await tx.authEvent.deleteMany({ where });
  await tx.user.deleteMany({ where });
  await tx.store.deleteMany({ where: { id: DEMO.storeId, code: DEMO.code, phone: DEMO.phone } });
}

/** Quita la tienda de demostración. false si no estaba. */
export async function borrarDemo({ db, url, nodeEnv }: Destino): Promise<boolean> {
  revisarDestino(url, nodeEnv);
  return db.$transaction(async (tx) => {
    const existe = (await revisarTienda(tx)) !== null;
    if (existe) await borrar(tx);
    return existe;
  }, TX);
}

async function enLotes<T>(filas: T[], insertar: (lote: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < filas.length; i += LOTE) await insertar(filas.slice(i, i + LOTE));
}

/** Borra la tienda de demostración (si está) y la vuelve a crear con `datos`. */
export async function reiniciarDemo(
  { db, url, nodeEnv }: Destino,
  datos: DatosDemo,
  pin: { owner: string; employee: string; version: number }
): Promise<void> {
  revisarDestino(url, nodeEnv);
  const storeId = DEMO.storeId;
  const d = (v: { toFixed(n: number): string } | null, n = 2) => (v === null ? null : v.toFixed(n));

  await db.$transaction(async (tx) => {
    const anterior = await revisarTienda(tx);
    if (anterior !== null) await borrar(tx);
    // Subir el tokenVersion cierra las sesiones que hubieran quedado abiertas con el PIN anterior.
    const tokenVersion = anterior === null ? 0 : anterior + 1;

    await tx.store.create({
      data: { id: storeId, name: DEMO.name, ownerName: DEMO.owner.name, code: DEMO.code, phone: DEMO.phone, createdAt: datos.creada },
    });
    const usuario = { storeId, tokenVersion, pinHashVersion: pin.version, createdAt: datos.creada };
    await tx.user.createMany({
      data: [
        { ...usuario, id: DEMO.owner.id, name: DEMO.owner.name, role: "OWNER", phone: DEMO.phone, pinHash: pin.owner },
        { ...usuario, id: DEMO.employee.id, name: DEMO.employee.name, role: "EMPLOYEE", username: DEMO.employee.username, pinHash: pin.employee },
      ],
    });
    await tx.customer.createMany({
      data: datos.clientes.map((c) => ({ id: c.id, storeId, name: c.name, note: c.note, createdAt: c.createdAt })),
    });
    await tx.product.createMany({
      data: datos.productos.map((p) => ({
        id: p.id,
        storeId,
        name: p.name,
        unit: p.unit,
        iconKey: p.icon,
        salePrice: String(p.price),
        unitCost: p.cost === null ? null : String(p.cost),
        trackStock: p.trackStockSince !== null,
        trackStockSince: p.trackStockSince,
        createdAt: p.createdAt,
      })),
    });
    await enLotes(datos.entradas, (lote) =>
      tx.stockEntry.createMany({
        data: lote.map((e) => ({
          id: e.id,
          storeId,
          productId: e.productId,
          createdByUserId: DEMO.owner.id,
          quantity: e.quantity.toFixed(3),
          totalCost: d(e.totalCost),
          unitCost: d(e.unitCost, 4),
          enteredAt: e.at,
          createdAt: e.at,
        })),
      })
    );
    await enLotes(datos.ventas, (lote) =>
      tx.sale.createMany({
        data: lote.map((v) => ({
          id: v.id,
          storeId,
          createdByUserId: v.autor,
          customerId: v.customerId,
          paymentType: v.paymentType,
          total: v.total.toFixed(2),
          cashAmount: v.cash.toFixed(2),
          transferAmount: v.transfer.toFixed(2),
          creditAmount: v.credit.toFixed(2),
          transferMethod: v.transferMethod,
          discountAmount: v.discount.toFixed(2),
          roundingAmount: v.rounding.toFixed(2),
          totalCost: d(v.totalCost),
          soldAt: v.at,
          createdAt: v.at,
          voidedAt: v.voided?.at ?? null,
          voidedByUserId: v.voided ? DEMO.owner.id : null,
          voidReason: v.voided?.reason ?? null,
        })),
      })
    );
    await enLotes(
      datos.ventas.flatMap((v) => v.items.map((i) => ({ ...i, saleId: v.id }))),
      (lote) =>
        tx.saleItem.createMany({
          data: lote.map((i) => ({
            id: i.id,
            storeId,
            saleId: i.saleId,
            productId: i.productId,
            productName: i.name,
            unit: i.unit,
            quantity: i.quantity.toFixed(3),
            listPrice: i.price.toFixed(2),
            unitPrice: i.price.toFixed(2),
            subtotal: i.subtotal.toFixed(2),
            unitCost: d(i.unitCost, 4),
          })),
        })
    );
    await enLotes(datos.abonos, (lote) =>
      tx.payment.createMany({
        data: lote.map((a) => ({
          id: a.id,
          storeId,
          customerId: a.customerId,
          createdByUserId: a.autor,
          amount: a.amount.toFixed(2),
          method: a.method,
          paidAt: a.at,
          createdAt: a.at,
        })),
      })
    );
  }, TX);
}
