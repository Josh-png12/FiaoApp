// =====================================================================
// lib/negocio.ts — Cómo va la tienda. SOLO Node (las pantallas importan de aquí solo TIPOS).
//
// Definiciones (las usan /hoy y Ventas → Resumen; docs/SPRINT2-VENTAS.md §2b):
//   Vendí    = Σ Sale.total (lo fiado incluido).
//   Me entró = efectivo + transferencia de las ventas + abonos.
//   Fié      = la parte fiada, según criterioFiado() de lib/ledger.ts.
//   Me deben = la cartera de HOY (lib/fiados.portfolioSummary), no la del período.
// Lo anulado no cuenta. Un abono NO es una venta. El día, la hora y la semana (desde el lunes) son de Bogotá.
//
// La base agrupa por día y hora; todo lo demás (serie, totales, mejor día y hora) sale de esos mismos grupos en
// armarResumen(), que es pura: así los días SIEMPRE suman el total.
//
// VIAJES A LA BD (sin contar la sesión): resumen 1 de espera (2 consultas en paralelo) · cifras de un rango 1.
// =====================================================================
import Decimal from "decimal.js";
import { leer } from "@/lib/conexion";
import { TIMEZONE } from "@/lib/dates";
import { portfolioSummary } from "@/lib/fiados";
import { criterioFiado } from "@/lib/ledger";
import { money, moneyToString, ZERO } from "@/lib/money";
import { diasEntre, rangoDePeriodo, type PeriodoNegocio, type Rango } from "@/lib/periodos";
import { prisma } from "@/lib/prisma";
import type { ProductUnitName } from "@/lib/validators/product";

export const TOP_PRODUCTOS = 10;

// ---------- SQL ----------
// Las columnas son "timestamp" sin zona con hora UTC: se convierte el parámetro para no depender de la sesión.
const instante = (n: string) => `(${n}::text::timestamptz AT TIME ZONE 'UTC')`;
const enBogota = (col: string) => `((${col} AT TIME ZONE 'UTC') AT TIME ZONE '${TIMEZONE}')`;
const FIADO = criterioFiado();

/** Ventas vigentes de la tienda ($1) entre dos instantes. `autor` es el número de parámetro del empleado. */
const ventasDe = (desde: string, hasta: string, autor?: string) =>
  `v."storeId" = $1 AND v."voidedAt" IS NULL AND v."soldAt" >= ${instante(desde)} AND v."soldAt" < ${instante(hasta)}` +
  (autor ? ` AND v."createdByUserId" = ${autor}` : "");
const abonosDe = (desde: string, hasta: string, autor?: string) =>
  `p."storeId" = $1 AND p."voidedAt" IS NULL AND p."paidAt" >= ${instante(desde)} AND p."paidAt" < ${instante(hasta)}` +
  (autor ? ` AND p."createdByUserId" = ${autor}` : "");

const SUMAS_VENTA = `COUNT(*)::int AS n, SUM(v.total)::text AS total, SUM(v."cashAmount")::text AS cash,
  SUM(v."transferAmount")::text AS transfer, COALESCE(SUM(${FIADO.monto}), 0)::text AS credit`;
const SUMAS_ABONO = `SUM(p.amount)::text AS total, COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'CASH'), 0)::text AS cash`;

/** Las ventas de un día (o de un día y una hora). */
export interface GrupoVentas {
  d: string;
  h: number;
  n: number;
  total: string;
  cash: string;
  transfer: string;
  credit: string;
  /** Lo vendido por valor (sin productos). */
  libre: string;
  nlibre: number;
}
export interface GrupoAbonos {
  d: string;
  h: number;
  total: string;
  cash: string;
}

export interface Cifras {
  vendido: string;
  entro: string;
  fiado: string;
}
export interface CifrasDelDia extends Cifras {
  dia: string;
  ventas: number;
}

const texto = (v: Decimal) => moneyToString(v);
const suma = <T>(filas: T[], campo: (f: T) => string): Decimal => filas.reduce<Decimal>((a, f) => a.plus(money(campo(f))), ZERO);
const cifras = (ventas: GrupoVentas[], abonos: GrupoAbonos[]): Cifras => ({
  vendido: texto(suma(ventas, (v) => v.total)),
  entro: texto(suma(ventas, (v) => v.cash).plus(suma(ventas, (v) => v.transfer)).plus(suma(abonos, (a) => a.total))),
  fiado: texto(suma(ventas, (v) => v.credit)),
});

/**
 * Las tres cifras de cada día entre `desde` y `hasta` (incluidos), con los días sin ventas en cero. Con `autorId` solo
 * cuenta lo que registró esa persona (así ve /hoy el empleado). 1 consulta.
 */
export async function cifrasPorDia(
  storeId: string,
  rango: { desde: string; hasta: string; gte: Date; lt: Date },
  autorId?: string
): Promise<CifrasDelDia[]> {
  const autor = autorId ? "$4" : undefined;
  const [fila] = (await leer(() => prisma.$queryRawUnsafe(
    `SELECT
       (SELECT jsonb_agg(x) FROM (SELECT to_char(${enBogota(`v."soldAt"`)}, 'YYYY-MM-DD') AS d, ${SUMAS_VENTA}
          FROM "Sale" v WHERE ${ventasDe("$2", "$3", autor)} GROUP BY 1) x) AS ventas,
       (SELECT jsonb_agg(x) FROM (SELECT to_char(${enBogota(`p."paidAt"`)}, 'YYYY-MM-DD') AS d, ${SUMAS_ABONO}
          FROM "Payment" p WHERE ${abonosDe("$2", "$3", autor)} GROUP BY 1) x) AS abonos`,
    storeId,
    rango.gte.toISOString(),
    rango.lt.toISOString(),
    ...(autorId ? [autorId] : [])
  ))) as Array<{ ventas: GrupoVentas[] | null; abonos: GrupoAbonos[] | null }>;

  return diasEntre(rango.desde, rango.hasta).map((dia) => {
    const v = (fila.ventas ?? []).filter((g) => g.d === dia);
    const a = (fila.abonos ?? []).filter((g) => g.d === dia);
    return { dia, ventas: v.reduce((n, g) => n + g.n, 0), ...cifras(v, a) };
  });
}

// ---------- Resumen ----------
export interface Punto extends Cifras {
  /** "YYYY-MM-DD" (semana y mes) o la hora "0"…"23" (día). */
  clave: string;
  ventas: number;
  /** Todavía no llega: no es un cero. */
  futuro: boolean;
}

export interface ProductoTop {
  productId: string;
  name: string;
  unit: ProductUnitName;
  iconKey: string | null;
  quantity: string;
  total: string;
}

export interface ResumenNegocio extends Cifras {
  periodo: PeriodoNegocio;
  atras: number;
  actual: boolean;
  desde: string;
  hasta: string;
  meDeben: string;
  ventas: number;
  /** En pesos enteros; null sin ventas. */
  ventaPromedio: string | null;
  porValor: { total: string; ventas: number };
  /** Cómo pagaron las ventas; las tres suman "vendido". */
  pagos: { efectivo: string; transferencia: string; fiado: string };
  /** De qué está hecho "me entró"; efectivo + transferencia = entro, y abonos es la parte que vino de deudas. */
  entroPor: { efectivo: string; transferencia: string; abonos: string };
  serie: Punto[];
  /** null si no hay ventas o si dos empatan: no se inventa un ganador. */
  mejorDia: { clave: string; vendido: string } | null;
  mejorHora: { hora: number; vendido: string } | null;
  productos: ProductoTop[];
  /** null = no hay con qué comparar. */
  anterior: { desde: string; vendido: string; ventas: number } | null;
  /** Hay ventas antes de este período (se puede retroceder). */
  hayAnteriores: boolean;
  /** La tienda ha anotado al menos una venta alguna vez. */
  tieneDatos: boolean;
}

export interface DatosDelPeriodo {
  ventas: GrupoVentas[];
  abonos: GrupoAbonos[];
  productos: ProductoTop[];
  anterior: { vendido: string; ventas: number };
  /** Hay ventas de antes de la ventana con que se compara (o sea, esa ventana está completa). */
  anteriorCompleto: boolean;
  hayAnteriores: boolean;
  tieneDatos: boolean;
  meDeben: string;
}

/** El único mayor que cero; null si no hay o si hay empate. */
function elMejor<T>(opciones: T[], valor: (o: T) => Decimal): T | null {
  let mejor: T | null = null;
  let tope = ZERO;
  let empate = false;
  for (const o of opciones) {
    const v = valor(o);
    if (v.gt(tope)) {
      mejor = o;
      tope = v;
      empate = false;
    } else if (mejor !== null && v.equals(tope)) {
      empate = true;
    }
  }
  return empate ? null : mejor;
}

/** De los grupos por día y hora a lo que muestra la pantalla. PURA. */
export function armarResumen(rango: Rango, datos: DatosDelPeriodo, ahora: Date): ResumenNegocio {
  const { ventas, abonos } = datos;
  const porDia = rango.periodo !== "dia";
  const ahoraMs = ahora.getTime();
  const claves = porDia ? diasEntre(rango.desde, rango.hasta) : Array.from({ length: 24 }, (_, h) => String(h));
  const serie: Punto[] = claves.map((clave) => {
    const es = (g: { d: string; h: number }) => (porDia ? g.d === clave : String(g.h) === clave);
    const v = ventas.filter(es);
    const inicio = porDia ? `${clave}T00:00:00-05:00` : `${rango.desde}T${clave.padStart(2, "0")}:00:00-05:00`;
    const punto = { clave, ventas: v.reduce((n, g) => n + g.n, 0), ...cifras(v, abonos.filter(es)) };
    return { ...punto, futuro: punto.ventas === 0 && new Date(inicio).getTime() > ahoraMs };
  });

  const total = cifras(ventas, abonos);
  const n = ventas.reduce((s, g) => s + g.n, 0);
  const efectivoVentas = suma(ventas, (v) => v.cash);
  const transferVentas = suma(ventas, (v) => v.transfer);
  const abonosTotal = suma(abonos, (a) => a.total);
  const abonosEfectivo = suma(abonos, (a) => a.cash);

  const horas = Array.from({ length: 24 }, (_, hora) => ({ hora, vendido: suma(ventas.filter((g) => g.h === hora), (g) => g.total) }));
  const mejorHora = elMejor(horas, (h) => h.vendido);
  const mejorDia = porDia ? elMejor(serie, (p) => money(p.vendido)) : null;

  return {
    periodo: rango.periodo,
    atras: rango.atras,
    actual: rango.actual,
    desde: rango.desde,
    hasta: rango.hasta,
    ...total,
    meDeben: datos.meDeben,
    ventas: n,
    ventaPromedio: n ? texto(money(total.vendido).dividedBy(n).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)) : null,
    porValor: { total: texto(suma(ventas, (v) => v.libre)), ventas: ventas.reduce((s, g) => s + g.nlibre, 0) },
    pagos: { efectivo: texto(efectivoVentas), transferencia: texto(transferVentas), fiado: total.fiado },
    entroPor: {
      efectivo: texto(efectivoVentas.plus(abonosEfectivo)),
      transferencia: texto(transferVentas.plus(abonosTotal.minus(abonosEfectivo))),
      abonos: texto(abonosTotal),
    },
    serie,
    mejorDia: mejorDia && { clave: mejorDia.clave, vendido: mejorDia.vendido },
    mejorHora: mejorHora && { hora: mejorHora.hora, vendido: texto(mejorHora.vendido) },
    productos: datos.productos,
    anterior:
      datos.anterior.ventas > 0 && datos.anteriorCompleto
        ? { desde: rango.anterior.desde, vendido: texto(money(datos.anterior.vendido)), ventas: datos.anterior.ventas }
        : null,
    hayAnteriores: datos.hayAnteriores,
    tieneDatos: datos.tieneDatos,
  };
}

interface FilaResumen {
  ventas: GrupoVentas[] | null;
  abonos: GrupoAbonos[] | null;
  productos: Array<Omit<ProductoTop, "quantity" | "total"> & { quantity: string; total: string }> | null;
  anterior: { vendido: string; ventas: number };
  anterior_completo: boolean;
  hay_anteriores: boolean;
  tiene_datos: boolean;
}

/** El resumen de un día, una semana o un mes. Quien llama ya comprobó stats.read (solo dueño). */
export async function resumenDelNegocio(
  storeId: string,
  periodo: PeriodoNegocio,
  atras: number,
  ahora: Date = new Date()
): Promise<ResumenNegocio> {
  const rango = rangoDePeriodo(periodo, atras, ahora);
  const vigente = `x."storeId" = $1 AND x."voidedAt" IS NULL`;
  const local = enBogota(`v."soldAt"`);
  const localAbono = enBogota(`p."paidAt"`);
  const [[fila], cartera] = await Promise.all([
    leer(() => prisma.$queryRawUnsafe(
      `SELECT
         (SELECT jsonb_agg(x) FROM (
            SELECT to_char(${local}, 'YYYY-MM-DD') AS d, EXTRACT(HOUR FROM ${local})::int AS h, ${SUMAS_VENTA},
                   COALESCE(SUM(v.total) FILTER (WHERE l.libre), 0)::text AS libre, (COUNT(*) FILTER (WHERE l.libre))::int AS nlibre
              FROM "Sale" v
              CROSS JOIN LATERAL (SELECT NOT EXISTS (SELECT 1 FROM "SaleItem" i WHERE i."storeId" = v."storeId" AND i."saleId" = v.id) AS libre) l
             WHERE ${ventasDe("$2", "$3")} GROUP BY 1, 2) x) AS ventas,
         (SELECT jsonb_agg(x) FROM (
            SELECT to_char(${localAbono}, 'YYYY-MM-DD') AS d, EXTRACT(HOUR FROM ${localAbono})::int AS h, ${SUMAS_ABONO}
              FROM "Payment" p WHERE ${abonosDe("$2", "$3")} GROUP BY 1, 2) x) AS abonos,
         (SELECT jsonb_agg(x ORDER BY x.total::numeric DESC, x.name, x."productId") FROM (
            SELECT i."productId", MIN(pr.name) AS name, MIN(i.unit::text) AS unit, MIN(pr."iconKey") AS "iconKey",
                   SUM(i.quantity)::text AS quantity, SUM(i.subtotal)::text AS total
              FROM "Sale" v
              JOIN "SaleItem" i ON i."storeId" = v."storeId" AND i."saleId" = v.id
              JOIN "Product" pr ON pr."storeId" = i."storeId" AND pr.id = i."productId"
             WHERE ${ventasDe("$2", "$3")}
             GROUP BY i."productId"
             ORDER BY SUM(i.subtotal) DESC, MIN(pr.name), i."productId"
             LIMIT ${TOP_PRODUCTOS}) x) AS productos,
         (SELECT jsonb_build_object('vendido', COALESCE(SUM(v.total), 0)::text, 'ventas', COUNT(*)::int)
            FROM "Sale" v WHERE ${ventasDe("$4", "$5")}) AS anterior,
         EXISTS (SELECT 1 FROM "Sale" x WHERE ${vigente} AND x."soldAt" < ${instante("$4")}) AS anterior_completo,
         EXISTS (SELECT 1 FROM "Sale" x WHERE ${vigente} AND x."soldAt" < ${instante("$2")}) AS hay_anteriores,
         EXISTS (SELECT 1 FROM "Sale" x WHERE ${vigente}) AS tiene_datos`,
      storeId,
      rango.gte.toISOString(),
      rango.lt.toISOString(),
      rango.anterior.gte.toISOString(),
      rango.anterior.lt.toISOString()
    )) as Promise<FilaResumen[]>,
    portfolioSummary(storeId),
  ]);

  return armarResumen(
    rango,
    {
      ventas: fila.ventas ?? [],
      abonos: fila.abonos ?? [],
      productos: (fila.productos ?? []).map((p) => ({ ...p, quantity: new Decimal(p.quantity).toFixed(), total: texto(money(p.total)) })),
      anterior: fila.anterior,
      anteriorCompleto: fila.anterior_completo,
      hayAnteriores: fila.hay_anteriores,
      tieneDatos: fila.tiene_datos,
      meDeben: cartera.totalOwed,
    },
    ahora
  );
}
