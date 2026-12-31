// =====================================================================
// Los datos de la tienda de demostración. PURO: misma semilla y misma hora → mismos datos. Sin base de datos.
//
// Recorre 90 días en orden. Cada día arma sus momentos (ventas y abonos) y los procesa por hora, así el saldo de cada
// cliente se conoce en el instante del abono y NUNCA queda negativo. Las cuentas son las de la app (lib/venta-calculo,
// lib/money), así que los datos cumplen los CHECK de la base. Nada queda con hora posterior a `ahora`.
// =====================================================================
import Decimal from "decimal.js";
import { bogotaDateKey } from "@/lib/dates";
import { ZERO, money } from "@/lib/money";
import { diaDeLaSemana, inicioDe, sumarDias } from "@/lib/periodos";
import { liquidar, subtotalLinea, sumarSubtotales, tipoDePago, type PaymentTypeName, type TransferMethod } from "@/lib/venta-calculo";
import { CATALOGO, type ProductoDemo } from "./catalogo";
import { DEMO } from "./constantes";

export const DIAS_DE_HISTORIA = 90;

/** Azar con semilla (mulberry32). */
export function azar(semilla: number) {
  let a = semilla >>> 0;
  const n = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const entero = (min: number, max: number) => min + Math.floor(n() * (max - min + 1));
  const uno = <T>(lista: readonly T[]): T => lista[Math.floor(n() * lista.length)];
  const pesado = <T>(lista: readonly T[], peso: (x: T) => number): T => {
    let r = n() * lista.reduce((s, x) => s + peso(x), 0);
    for (const x of lista) if ((r -= peso(x)) < 0) return x;
    return lista[lista.length - 1];
  };
  return { n, entero, uno, pesado, pasa: (p: number) => n() < p };
}
type Azar = ReturnType<typeof azar>;

type Trato = "quincena" | "poquito" | "atrasado" | "alDia" | "nuevo";

const CLIENTES: Array<[string, Trato, string | null]> = [
  ["Doña Carmen (la de la esquina)", "quincena", "Paga cada quincena"],
  ["Don Álvaro", "quincena", null],
  ["Profe Marlene", "quincena", "Paga cada quincena"],
  ["Vecino del 202", "quincena", null],
  ["Doña Nury", "poquito", "Abona de a poquito"],
  ["El Mono", "poquito", null],
  ["Señora Yadira", "poquito", null],
  ["Don Chepe", "poquito", "Abona de a poquito"],
  ["Jairo el mototaxista", "atrasado", null],
  ["Familia de la casa azul", "atrasado", "Hace rato no abona"],
  ["Don Efraín", "atrasado", null],
  ["La costurera", "alDia", null],
  ["El panadero", "alDia", null],
  ["Doña Ludis", "alDia", null],
  ["El profe de la cancha", "alDia", null],
  ["La vecina de enfrente", "alDia", null],
  ["Muchacho nuevo del taller", "nuevo", null],
  ["Señora recién llegada", "nuevo", null],
];

export interface VentaDemo {
  id: string;
  at: Date;
  autor: string;
  customerId: string | null;
  paymentType: PaymentTypeName;
  total: Decimal;
  cash: Decimal;
  transfer: Decimal;
  credit: Decimal;
  transferMethod: TransferMethod | null;
  discount: Decimal;
  rounding: Decimal;
  totalCost: Decimal | null;
  voided: { at: Date; reason: string } | null;
  items: LineaDemo[];
}
export interface LineaDemo {
  id: string;
  productId: string;
  name: string;
  unit: ProductoDemo["unit"];
  quantity: Decimal;
  price: Decimal;
  subtotal: Decimal;
  unitCost: Decimal | null;
}
export interface AbonoDemo {
  id: string;
  customerId: string;
  autor: string;
  amount: Decimal;
  method: "CASH" | TransferMethod;
  at: Date;
}
export interface DatosDemo {
  productos: Array<ProductoDemo & { id: string; trackStockSince: Date | null; createdAt: Date }>;
  entradas: Array<{ id: string; productId: string; quantity: Decimal; totalCost: Decimal | null; unitCost: Decimal | null; at: Date }>;
  clientes: Array<{ id: string; name: string; note: string | null; trato: Trato; createdAt: Date }>;
  ventas: VentaDemo[];
  abonos: AbonoDemo[];
  creada: Date;
}

// Horas en que abre y qué tanto se mueve cada una: picos en la mañana y al final de la tarde.
const HORAS: Array<[number, number]> = [
  [6, 4], [7, 10], [8, 9], [9, 6], [10, 4], [11, 5], [12, 6], [13, 4], [14, 3], [15, 4], [16, 6], [17, 9], [18, 11], [19, 9], [20, 5], [21, 2],
];
const MOTIVOS = ["Me equivoqué de producto", "El cliente devolvió la compra", "Lo anoté dos veces", "No le alcanzó la plata"];

const id = (prefijo: string, n: number, ancho: number) => `demo_${prefijo}_${String(n).padStart(ancho, "0")}`;
const esQuincena = (dia: string) => dia.endsWith("-15") || sumarDias(dia, 1).endsWith("-01");

interface Momento {
  at: Date;
  cliente?: number;
  abono?: "todo" | "poco";
}

/** Un instante dentro del día, según las horas de la tienda; si el día va en curso, nunca después de `ahora`. */
function instante(r: Azar, dia: string, ahora: Date): Date {
  const inicio = inicioDe(dia).getTime();
  const tope = ahora.getTime() - inicio;
  const horas = HORAS.filter(([h]) => h * 3600_000 < tope);
  // Antes de abrir (de madrugada): lo poco del día cae entre medianoche y ahora.
  if (horas.length === 0) return new Date(inicio + Math.floor(r.n() * Math.max(tope, 1)));
  const [h] = r.pesado(horas, ([, peso]) => peso);
  const ancho = Math.min(3600_000, tope - h * 3600_000);
  return new Date(inicio + h * 3600_000 + Math.floor(r.n() * ancho));
}

/** Cuántas ventas tiene un día completo: más el fin de semana y en quincena. */
function ventasDelDia(r: Azar, dia: string): number {
  const extra = [0, 0, 0, 0, 4, 10, 8][diaDeLaSemana(dia)] + (esQuincena(dia) ? 7 : 0);
  return Math.min(45, Math.max(20, 25 + extra + r.entero(-5, 4)));
}

/** Qué parte del día ya pasó, según el peso de las horas. */
function avanceDelDia(dia: string, ahora: Date): number {
  const horas = (ahora.getTime() - inicioDe(dia).getTime()) / 3600_000;
  const total = HORAS.reduce((s, [, p]) => s + p, 0);
  return HORAS.reduce((s, [h, p]) => s + p * Math.min(1, Math.max(0, horas - h)), 0) / total;
}

function cantidad(r: Azar, p: ProductoDemo): Decimal {
  if (p.unit !== "UNIDAD") return new Decimal(r.pesado([0.25, 0.5, 1, 1.5, 2], (x) => (x === 1 ? 45 : x === 0.5 ? 30 : 10)));
  if (p.name === "Huevo") return new Decimal(r.pesado([1, 2, 3, 4, 6, 10], (x) => (x <= 3 ? 20 : 8)));
  if (p.price <= 800) return new Decimal(r.entero(1, 5));
  return new Decimal(r.pesado([1, 2, 3], (x) => (x === 1 ? 75 : x === 2 ? 20 : 5)));
}

export function generarDemo(semilla: number, ahora: Date): DatosDemo {
  const r = azar(semilla);
  const hoy = bogotaDateKey(ahora);
  const dias = Array.from({ length: DIAS_DE_HISTORIA }, (_, i) => sumarDias(hoy, i - (DIAS_DE_HISTORIA - 1)));
  const creada = inicioDe(sumarDias(dias[0], -1));

  const productos = CATALOGO.map((p, i) => ({
    ...p,
    id: id("p", i + 1, 3),
    trackStockSince: p.inv === "sin" ? null : creada,
    createdAt: creada,
  }));

  // Dos días cerrados: nunca hoy ni en las dos últimas semanas.
  const cerrados = new Set<string>();
  while (cerrados.size < 2) cerrados.add(dias[r.entero(5, DIAS_DE_HISTORIA - 16)]);

  const desdeNuevo = dias.length - 5;
  const clientes = CLIENTES.map(([name, trato, note], i) => ({
    id: id("c", i + 1, 2),
    name,
    note,
    trato,
    createdAt: trato === "nuevo" ? inicioDe(dias[desdeNuevo]) : creada,
  }));
  const saldo = clientes.map(() => ZERO);

  const ventas: VentaDemo[] = [];
  const abonos: AbonoDemo[] = [];

  dias.forEach((dia, d) => {
    if (cerrados.has(dia)) return;
    const esHoy = d === dias.length - 1;
    const completo = ventasDelDia(r, dia);
    const cuantas = esHoy ? Math.max(3, Math.round(completo * avanceDelDia(dia, ahora))) : completo;

    // Qué clientes piden fiado hoy y quiénes vienen a abonar.
    const fiadores: number[] = [];
    const momentos: Momento[] = [];
    clientes.forEach((c, i) => {
      const debe = saldo[i];
      let fia = 0;
      if (c.trato === "quincena") fia = 0.22;
      if (c.trato === "poquito") fia = 0.14;
      if (c.trato === "atrasado") fia = d < DIAS_DE_HISTORIA - 40 ? 0.2 : 0;
      if (c.trato === "alDia") fia = d < DIAS_DE_HISTORIA - 3 ? 0.09 : 0;
      if (c.trato === "nuevo") fia = d >= desdeNuevo ? 0.55 : 0;
      const tope = c.trato === "atrasado" ? 120_000 : 180_000;
      if (debe.lt(tope) && r.pasa(fia)) fiadores.push(i);

      let abono: Momento["abono"];
      if (c.trato === "quincena" && esQuincena(dia)) abono = "todo";
      if (c.trato === "poquito" && r.pasa(0.2)) abono = "poco";
      if (c.trato === "atrasado" && d < DIAS_DE_HISTORIA - 45 && r.pasa(0.05)) abono = "poco";
      // El que está al día paga a los pocos días; los tres últimos días no queda debiendo nada.
      if (c.trato === "alDia" && (d >= DIAS_DE_HISTORIA - 3 || r.pasa(0.4))) abono = "todo";
      if (abono && debe.gt(0) && (!esHoy || r.pasa(0.6))) momentos.push({ at: instante(r, dia, ahora), cliente: i, abono });
    });

    for (let n = 0; n < cuantas; n++) momentos.push({ at: instante(r, dia, ahora), cliente: fiadores[n] });
    momentos.sort((a, b) => a.at.getTime() - b.at.getTime());

    for (const m of momentos) {
      if (m.abono) {
        const i = m.cliente!;
        if (saldo[i].lte(0)) continue;
        const amount = m.abono === "todo" ? saldo[i] : Decimal.min(saldo[i], new Decimal(r.uno([1000, 2000, 2000, 5000, 5000, 10000])));
        saldo[i] = saldo[i].minus(amount);
        abonos.push({
          id: id("a", abonos.length + 1, 4),
          customerId: clientes[i].id,
          autor: r.pasa(0.7) ? DEMO.owner.id : DEMO.employee.id,
          amount,
          method: r.pesado(["CASH", "NEQUI", "DAVIPLATA"] as const, (x) => (x === "CASH" ? 75 : x === "NEQUI" ? 17 : 8)),
          at: m.at,
        });
        continue;
      }
      const venta = armarVenta(r, id("v", ventas.length + 1, 5), m, productos, clientes, ahora);
      if (m.cliente !== undefined) saldo[m.cliente] = saldo[m.cliente].plus(venta.credit);
      ventas.push(venta);
    }
  });

  return { productos, entradas: entradasDe(r, productos, ventas, dias, ahora), clientes, ventas, abonos, creada };
}

function armarVenta(
  r: Azar,
  saleId: string,
  m: Momento,
  productos: DatosDemo["productos"],
  clientes: DatosDemo["clientes"],
  ahora: Date
): VentaDemo {
  const fiado = m.cliente !== undefined;
  const porValor = r.pasa(fiado ? 0.08 : 0.04);
  const items: LineaDemo[] = [];
  if (!porValor) {
    const cuantas = r.pesado([1, 2, 3, 4, 5], (x) => [38, 30, 18, 9, 5][x - 1]);
    const usados = new Set<string>();
    while (items.length < cuantas) {
      const p = r.pesado(productos, (x) => x.pop);
      if (usados.has(p.id)) continue;
      usados.add(p.id);
      const quantity = cantidad(r, p);
      const price = money(p.price);
      items.push({
        id: `${saleId}_${String(items.length).padStart(3, "0")}`,
        productId: p.id,
        name: p.name,
        unit: p.unit,
        quantity,
        price,
        subtotal: subtotalLinea(quantity, price),
        unitCost: p.cost === null ? null : money(p.cost),
      });
    }
  }
  let amount = porValor ? money(r.entero(2, 30) * 500) : sumarSubtotales(items.map((i) => i.subtotal));

  // Descuento: solo lo hace el dueño, y solo en cuentas que lo aguantan.
  let discount = ZERO;
  if (!porValor && amount.gte(8000) && r.pasa(0.06)) {
    discount = amount.times(0.05).dividedBy(100).ceil().times(100);
    amount = amount.minus(discount);
  }
  const autor = discount.gt(0) || r.pasa(0.62) ? DEMO.owner.id : DEMO.employee.id;

  let cash = ZERO;
  let transfer = ZERO;
  let credit = ZERO;
  let transferMethod: TransferMethod | null = null;
  const canal = () => r.pesado(["NEQUI", "DAVIPLATA", "TRANSFER"] as const, (x) => (x === "NEQUI" ? 6 : x === "DAVIPLATA" ? 3 : 1));
  if (fiado) {
    // A veces paga una parte y queda debiendo el resto.
    cash = amount.gte(4000) && r.pasa(0.15) ? amount.dividedBy(2000).floor().times(1000) : ZERO;
    credit = amount.minus(cash);
  } else {
    const como = r.pesado(["efectivo", "transferencia", "mixta"] as const, (x) => (x === "efectivo" ? 80 : x === "transferencia" ? 16 : 4));
    if (como === "mixta" && amount.gte(4000)) {
      transfer = amount.dividedBy(2000).floor().times(1000);
      cash = amount.minus(transfer);
      transferMethod = canal();
    } else if (como === "transferencia") {
      transfer = amount;
      transferMethod = canal();
    } else {
      cash = amount;
    }
  }
  const pagada = liquidar(amount, { cash, transfer, credit })!;

  // Se anulan algunas ventas sin fiado (así ningún saldo depende de una venta anulada).
  const voided =
    !fiado && r.pasa(0.016)
      ? { at: new Date(Math.min(m.at.getTime() + r.entero(1, 20) * 60_000, ahora.getTime())), reason: r.uno(MOTIVOS) }
      : null;
  const conCosto = items.length > 0 && items.every((i) => i.unitCost !== null);

  return {
    id: saleId,
    at: m.at,
    autor,
    customerId: fiado ? clientes[m.cliente!].id : null,
    paymentType: tipoDePago(pagada, transferMethod),
    total: pagada.total,
    cash: pagada.cash,
    transfer: pagada.transfer,
    credit: pagada.credit,
    transferMethod,
    discount,
    rounding: pagada.rounding,
    totalCost: conCosto ? sumarSubtotales(items.map((i) => i.unitCost!.times(i.quantity))).toDecimalPlaces(2, Decimal.ROUND_HALF_UP) : null,
    voided,
    items,
  };
}

/** Las compras que dejan cada producto con las existencias que se quieren hoy (lo vendido + lo que queda). */
function entradasDe(r: Azar, productos: DatosDemo["productos"], ventas: VentaDemo[], dias: string[], ahora: Date): DatosDemo["entradas"] {
  const entradas: DatosDemo["entradas"] = [];
  // Lo vendido (sin anuladas) por producto en cada quincena de la historia, en una sola pasada.
  const porQuincena = new Map(productos.map((p) => [p.id, Array.from({ length: Math.ceil(dias.length / 15) }, () => ZERO)]));
  const posicion = new Map(dias.map((d, i) => [d, i]));
  for (const v of ventas) {
    if (v.voided) continue;
    const tramo = Math.floor(posicion.get(bogotaDateKey(v.at))! / 15);
    for (const i of v.items) {
      const t = porQuincena.get(i.productId)!;
      t[tramo] = t[tramo].plus(i.quantity);
    }
  }
  for (const p of productos) {
    if (p.inv === "sin") continue;
    const tramos = porQuincena.get(p.id)!;
    const queda = p.inv === "poco" ? r.entero(1, 3) : p.inv === "negativo" ? -3 : r.entero(8, 40);
    let falta = tramos.reduce((s, t) => s.plus(t), ZERO).plus(queda);
    // Cada quincena se compra lo que se vendió en ella; la primera compra cubre además lo que queda.
    tramos.forEach((vendido, t) => {
      const q = Decimal.min(falta, t === 0 ? vendido.plus(Math.max(queda, 0)) : vendido);
      if (q.lte(0)) return;
      falta = falta.minus(q);
      const unitCost = p.cost === null ? null : money(p.cost);
      entradas.push({
        id: id("e", entradas.length + 1, 4),
        productId: p.id,
        quantity: q,
        totalCost: unitCost ? unitCost.times(q).toDecimalPlaces(2, Decimal.ROUND_HALF_UP) : null,
        unitCost,
        at: new Date(Math.min(inicioDe(dias[t * 15]).getTime() + 5 * 3600_000, ahora.getTime())),
      });
    });
    if (falta.gt(0)) {
      const ultima = entradas[entradas.length - 1];
      if (ultima?.productId === p.id) {
        ultima.quantity = ultima.quantity.plus(falta);
        ultima.totalCost = ultima.unitCost ? ultima.unitCost.times(ultima.quantity).toDecimalPlaces(2, Decimal.ROUND_HALF_UP) : null;
      }
    }
  }
  return entradas;
}
