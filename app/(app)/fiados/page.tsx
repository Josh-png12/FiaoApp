// Lista de clientes con lo que te deben. Se filtra en el SERVIDOR (?q= por nombre o celular; ?archivados=1).
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { listarCartera } from "@/lib/fiados";
import { formatCOP } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function FiadosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; archivados?: string }>;
}) {
  const session = (await getSession())!; // el layout ya validó la sesión
  const { q = "", archivados } = await searchParams;
  const showArchived = archivados === "1";
  const { customers, summary } = await listarCartera(session.store.id, session.user.role, { q, archived: showArchived });
  const searching = q.trim().length > 0;

  return (
    <main className="px-5 pt-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-black">Fiados</h1>
        <Link href="/fiados/nuevo" className="flex min-h-12 items-center rounded-2xl bg-brand px-4 font-bold text-white active:bg-brand-dark">
          + Nuevo cliente
        </Link>
      </div>

      {/* Resumen de cartera: solo con permiso */}
      {summary && (
        <section className="mb-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <p className="font-bold text-stone-500">Te deben en total</p>
          <p className="text-4xl font-black text-debt">{formatCOP(summary.totalOwed)}</p>
          <p className="mt-1 text-stone-600">
            {summary.debtors === 0
              ? "Nadie te debe por ahora"
              : summary.debtors === 1
                ? "1 cliente con deuda"
                : `${summary.debtors} clientes con deuda`}
          </p>
        </section>
      )}

      {/* Buscador (formulario normal: funciona hasta sin JavaScript) */}
      <form action="/fiados" method="get" role="search" className="mb-4 flex gap-2">
        <label htmlFor="q" className="sr-only">
          Buscar cliente por nombre o celular
        </label>
        <input id="q" name="q" defaultValue={q} className="input-big" placeholder="Buscar por nombre o celular" autoComplete="off" />
        {showArchived && <input type="hidden" name="archivados" value="1" />}
        <button className="min-h-14 shrink-0 rounded-2xl border-2 border-stone-300 bg-white px-4 text-lg font-bold">Buscar</button>
      </form>

      {customers.length === 0 ? (
        <div className="rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-stone-200">
          <p className="text-4xl">📒</p>
          {searching ? (
            <>
              <p className="mt-2 font-bold">No encontramos a nadie con “{q}”</p>
              <Link href="/fiados" className="mt-3 inline-block font-bold text-brand underline">
                Ver todos los clientes
              </Link>
            </>
          ) : showArchived ? (
            <p className="mt-2 font-bold">No tienes clientes archivados</p>
          ) : (
            <>
              <p className="mt-2 font-bold">Aún no tienes clientes</p>
              <p className="mt-1 text-stone-500">Crea el primero y empieza a anotar tus fiados.</p>
            </>
          )}
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {customers.map((c) => {
            const owes = Number(c.balance) > 0;
            return (
              <li key={c.id}>
                <Link
                  href={`/fiados/${c.id}`}
                  className="flex min-h-16 items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 active:bg-stone-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-lg font-bold">{c.name}</p>
                    {c.phone && <p className="text-sm text-stone-500">{c.phone}</p>}
                  </div>
                  <p className={`shrink-0 text-xl font-black ${owes ? "text-debt" : "text-stone-400"}`}>{owes ? formatCOP(c.balance) : "Al día"}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-6 text-center">
        {showArchived ? (
          <Link href="/fiados" className="font-bold text-brand underline">
            Ver clientes activos
          </Link>
        ) : (
          <Link href="/fiados?archivados=1" className="font-bold text-stone-500 underline">
            Ver archivados
          </Link>
        )}
      </p>
    </main>
  );
}
