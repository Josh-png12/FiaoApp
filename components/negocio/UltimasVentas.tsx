// Las últimas ventas en /hoy. El empleado recibe solo las suyas (listSales).
import Link from "next/link";
import { Etiqueta } from "@/components/historial/Medios";
import { cuandoFue, mediosDe, resumenDe } from "@/lib/historial";
import { formatCOP } from "@/lib/money";
import type { SaleSummaryDTO } from "@/lib/ventas";

export default function UltimasVentas({ ventas }: { ventas: SaleSummaryDTO[] }) {
  return (
    <section className="mt-5">
      <h2 className="font-letrero text-2xl font-normal">Últimas ventas</h2>
      {ventas.length === 0 ? (
        <p className="py-3">Todavía no has anotado ventas. Toca Vender.</p>
      ) : (
        <>
          <ul>
            {ventas.map((v) => (
              <li key={v.id}>
                <Link href={`/ventas/${v.id}`} className="block border-b-2 border-[#9DBDE6] py-2">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="first-letter:uppercase">{cuandoFue(v.at)}</span>
                    <span className={`font-letrero text-2xl leading-none font-normal whitespace-nowrap ${v.voided ? "line-through decoration-4" : ""}`}>
                      {formatCOP(v.total)}
                    </span>
                  </span>
                  <span className="mt-1 block text-base break-words">{resumenDe(v.itemNames, v.itemCount)}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5">
                    {mediosDe(v).map((m) => (
                      <Etiqueta key={m.tipo} medio={m} />
                    ))}
                    {v.voided && <span className="border-2 border-deuda bg-white px-2 text-sm text-deuda">ANULADA</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/ventas?ver=historial" className="flex min-h-12 items-center underline underline-offset-4">
            Ver todas ›
          </Link>
        </>
      )}
    </section>
  );
}
