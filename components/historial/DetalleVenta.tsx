// El detalle de una venta, tal como quedó guardada. Se usa en /ventas/[id] y al lado de la lista.
import Link from "next/link";
import { cuandoFue, lineaDe, mediosDe } from "@/lib/historial";
import { formatCOP, money } from "@/lib/money";
import type { SaleDTO } from "@/lib/ventas";
import { Etiqueta } from "./Medios";

const Renglon = ({ que, cuanto, children }: { que: React.ReactNode; cuanto?: string; children?: React.ReactNode }) => (
  <li className="border-b-2 border-[#9DBDE6] py-2">
    <div className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 break-words">{que}</span>
      {cuanto && <span className="whitespace-nowrap">{cuanto}</span>}
    </div>
    {children}
  </li>
);

export default function DetalleVenta({ venta, children }: { venta: SaleDTO; children?: React.ReactNode }) {
  const redondeo = money(venta.roundingAmount);
  const medios = mediosDe(venta);

  return (
    <article className="font-tienda text-lg font-bold text-texto [word-spacing:.12em]">
      <p className={`font-letrero text-[clamp(40px,13vw,56px)] leading-none font-normal ${venta.voided ? "line-through decoration-4" : ""}`}>
        {formatCOP(venta.total)}
      </p>
      <p className="mt-1">
        {cuandoFue(venta.at)}
        {venta.createdBy && ` · la anotó ${venta.createdBy.name}`}
      </p>

      {venta.voided && (
        <div role="status" className="mt-3 border-4 border-deuda bg-white p-3">
          <p className="font-letrero text-3xl leading-none font-normal text-deuda">ANULADA</p>
          <p className="mt-1 break-words">{venta.voidReason}</p>
          <p className="text-base">
            {venta.voidedBy ?? "El dueño"}
            {venta.voidedAt && `, ${cuandoFue(venta.voidedAt)}`}
          </p>
        </div>
      )}
      {venta.dateNeedsReview && (
        <p className="mt-3 border-2 border-texto bg-accion p-3">
          ⚠ Fecha por revisar{venta.occurredAtDevice ? `: el celular decía ${cuandoFue(venta.occurredAtDevice)}` : ""}
        </p>
      )}

      <ul className="mt-3">
        {venta.items.length === 0 && <Renglon que="Venta por valor" cuanto={formatCOP(money(venta.total).minus(redondeo))} />}
        {venta.items.map((i, n) => (
          <Renglon key={n} que={lineaDe(i)} cuanto={formatCOP(i.subtotal)}>
            {i.listPrice !== i.unitPrice && (
              <p className="text-base">
                Precio normal <s>{formatCOP(i.listPrice)}</s>
              </p>
            )}
          </Renglon>
        ))}
        {money(venta.discount).gt(0) && <Renglon que="Descuento" cuanto={`− ${formatCOP(venta.discount)}`} />}
        {!redondeo.isZero() && (
          <Renglon que="Redondeo del efectivo" cuanto={`${redondeo.isNegative() ? "−" : "+"} ${formatCOP(redondeo.abs())}`} />
        )}
      </ul>

      <h2 className="mt-4 font-letrero text-2xl font-normal">Cómo pagó</h2>
      <ul>
        {medios.map((m) => (
          <Renglon key={m.tipo} que={<Etiqueta medio={m} />} cuanto={formatCOP(m.monto)} />
        ))}
      </ul>
      {venta.customer && (
        <Link href={`/fiados/${venta.customer.id}`} className="mt-1 flex min-h-12 items-center underline underline-offset-4">
          {venta.customer.name} ›
        </Link>
      )}
      {venta.note && <p className="mt-2 break-words">Nota: {venta.note}</p>}
      {children}
    </article>
  );
}
