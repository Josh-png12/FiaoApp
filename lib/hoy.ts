// =====================================================================
// lib/hoy.ts — Cifras de la pantalla "Hoy". SOLO Node (SQL con bloqueo de tienda en cada WHERE).
//   "Vendí hoy" = efectivo + transferencia de las ventas de hoy (lo no fiado).
//   "Fié hoy"   = criterioFiado() de lib/ledger.ts.
//   "Me deben"  = cartera (lib/fiados.portfolioSummary).
// Las anuladas no cuentan. "Hoy" es el día en America/Bogota.
// El EMPLOYEE ve solo lo que registró él (D13) y no recibe "Me deben": sin debt.summary.read ni se calcula (P4).
// =====================================================================
import { Prisma } from "@prisma/client";
import { leer } from "@/lib/conexion";
import { prisma } from "@/lib/prisma";
import { bogotaDayRange } from "@/lib/dates";
import { portfolioSummary } from "@/lib/fiados";
import { criterioFiado } from "@/lib/ledger";
import { money, moneyToString } from "@/lib/money";
import { can, type Role } from "@/lib/permissions";

export interface ResumenDeHoy {
  vendido: string;
  fiado: string;
  abonado: string;
  /** Solo con debt.summary.read. */
  meDeben?: string;
}

export async function resumenDeHoy(
  storeId: string,
  quien: { userId: string; role: Role },
  ahora: Date = new Date()
): Promise<ResumenDeHoy> {
  const soloSuyo = quien.role !== "OWNER";
  const autor = (alias: "v" | "p") => (soloSuyo ? ` AND ${alias}."createdByUserId" = $4` : "");
  const { gte, lt } = bogotaDayRange(ahora);
  const fiado = criterioFiado();
  // Las columnas son "timestamp" sin zona con hora UTC: se convierte el parámetro para no depender de la sesión.
  const instante = (n: string) => `(${n}::timestamptz AT TIME ZONE 'UTC')`;
  const [filas, cartera] = await Promise.all([
    leer(() => prisma.$queryRawUnsafe(
      `SELECT
         (SELECT COALESCE(SUM(v."cashAmount" + v."transferAmount"), 0) FROM "Sale" v
           WHERE v."storeId" = $1 AND v."voidedAt" IS NULL AND v."soldAt" >= ${instante("$2")} AND v."soldAt" < ${instante("$3")}${autor("v")}) AS vendido,
         (SELECT COALESCE(SUM(${fiado.monto}), 0) FROM "Sale" v
           WHERE v."storeId" = $1 AND v."voidedAt" IS NULL AND ${fiado.condicion}
             AND v."soldAt" >= ${instante("$2")} AND v."soldAt" < ${instante("$3")}${autor("v")}) AS fiado,
         (SELECT COALESCE(SUM(p.amount), 0) FROM "Payment" p
           WHERE p."storeId" = $1 AND p."voidedAt" IS NULL AND p."paidAt" >= ${instante("$2")} AND p."paidAt" < ${instante("$3")}${autor("p")}) AS abonado`,
      storeId,
      gte.toISOString(),
      lt.toISOString(),
      ...(soloSuyo ? [quien.userId] : [])
    )) as Promise<Array<{ vendido: Prisma.Decimal; fiado: Prisma.Decimal; abonado: Prisma.Decimal }>>,
    can(quien.role, "debt.summary.read") ? portfolioSummary(storeId) : null,
  ]);
  const texto = (v: Prisma.Decimal) => moneyToString(money(v.toString()));
  return {
    vendido: texto(filas[0].vendido),
    fiado: texto(filas[0].fiado),
    abonado: texto(filas[0].abonado),
    ...(cartera ? { meDeben: cartera.totalOwed } : {}),
  };
}
