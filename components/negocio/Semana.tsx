// Los últimos 7 días en /hoy (solo dueño). Cada barra abre ese día en el Resumen.
import Link from "next/link";
import { altoBarra, diaLargo, rotuloBarra } from "@/lib/frase";
import { formatCOP } from "@/lib/money";
import type { CifrasDelDia } from "@/lib/negocio";

export default function Semana({ dias }: { dias: CifrasDelDia[] }) {
  const maximo = Math.max(...dias.map((d) => Number(d.vendido)), 1);
  return (
    <section className="mt-5">
      <h2 className="mb-2 font-letrero text-2xl font-normal">Tus últimos 7 días</h2>
      <ul className="flex items-end gap-1">
        {dias.map((d, i) => {
          const atras = dias.length - 1 - i;
          return (
            <li key={d.dia} className="min-w-0 flex-1">
              <Link
                href={`/ventas?periodo=dia${atras ? `&atras=${atras}` : ""}`}
                aria-label={`${diaLargo(d.dia)}: vendiste ${formatCOP(d.vendido)}. Ver ese día`}
                className="flex flex-col items-center gap-1 px-px"
              >
                <span className="flex h-24 w-full items-end border-b-4 border-repisa-borde bajo:h-20">
                  <span className="block w-full rounded-t-[3px] bg-repisa" style={{ height: `${altoBarra(d.vendido, maximo)}%` }} />
                </span>
                <span className={`text-sm leading-none ${atras === 0 ? "border-b-[3px] border-zocalo font-extrabold" : ""}`}>
                  {rotuloBarra("semana", d.dia)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link href="/ventas" className="flex min-h-12 items-center underline underline-offset-4">
        Ver cómo va tu negocio ›
      </Link>
    </section>
  );
}
