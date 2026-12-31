// Pantalla "Hoy" — lo primero que ve el tendero al abrir la app: vender, cuánto vendió, cuánto le entró y cuánto fió.
// El empleado ve solo lo suyo, sin "Me deben" ni las barras de la tienda (lo deciden lib/hoy y listSales).
import Link from "next/link";
import Cifra from "@/components/negocio/Cifra";
import UltimasVentas from "@/components/negocio/UltimasVentas";
import Semana from "@/components/negocio/Semana";
import Letrero from "@/components/tienda/Letrero";
import { getSession } from "@/lib/auth";
import { formatBogotaDate } from "@/lib/dates";
import { resumenDeHoy, ultimosSieteDias } from "@/lib/hoy";
import { formatCOP, money } from "@/lib/money";
import { can } from "@/lib/permissions";
import { listSales } from "@/lib/ventas";

export const dynamic = "force-dynamic";

export default async function HoyPage() {
  const { store, user } = (await getSession())!; // layout ya validó
  const actor = { storeId: store.id, userId: user.id, userName: user.name, role: user.role };
  const [resumen, dias, ventas] = await Promise.all([
    resumenDeHoy(store.id, { userId: user.id, role: user.role }),
    can(user.role, "stats.read") ? ultimosSieteDias(store.id) : null,
    listSales(actor, {}),
  ]);
  // Sin permiso no hay dato y no se dibuja la tarjeta (P4).
  const meDeben = resumen.meDeben === undefined ? null : money(resumen.meDeben);

  return (
    <main className="px-4 pt-4 pb-4 font-tienda text-lg font-bold text-texto [word-spacing:.12em]">
      <div className="flex">
        <Letrero nombre={store.name} />
      </div>
      <p className="mt-1 first-letter:uppercase">
        {formatBogotaDate()} · Hola, {user.name}
      </p>

      <Link href="/ventas/nueva" className="mt-4 flex min-h-20 items-center justify-center rounded-[4px] border-2 border-texto bg-accion font-letrero text-4xl font-normal">
        Vender
      </Link>

      <section aria-label="Lo de hoy" className="mt-4 grid grid-cols-2 gap-2">
        <div className="col-span-2">
          <Cifra titulo="Vendí hoy" valor={formatCOP(resumen.vendido)}>
            Todo lo que vendiste, con lo fiado
          </Cifra>
        </div>
        <Cifra titulo="Me entró" valor={formatCOP(resumen.entro)} color="text-cobrado">
          Ventas y abonos
        </Cifra>
        <Cifra titulo="Fié" valor={formatCOP(resumen.fiado)}>
          Quedaron debiendo
        </Cifra>
      </section>

      {meDeben && (
        <Link href="/fiados" className="mt-2 block">
          {meDeben.gt(0) ? (
            <Cifra titulo="Me deben en total" valor={formatCOP(meDeben)} color="text-deuda">
              Ver los fiados ›
            </Cifra>
          ) : (
            <span className="block rounded-[4px] border-2 border-texto bg-papel p-3 text-center text-xl">Nadie te debe</span>
          )}
        </Link>
      )}

      {dias && <Semana dias={dias} />}

      <UltimasVentas ventas={ventas.sales.slice(0, 3)} />

      <Link href="/fiados" className="mt-5 flex min-h-14 items-center justify-center rounded-[4px] border-2 border-texto bg-white">
        Anotar fiado
      </Link>
    </main>
  );
}
