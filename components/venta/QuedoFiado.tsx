"use client";

// "Quedó fiado": como queda en el cuaderno. Las líneas y el total que debe son los que dice el servidor.
import { useEffect, useRef } from "react";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import Zocalo from "@/components/tienda/Zocalo";
import { textoCantidadDe } from "@/lib/cantidad";
import { nombreCanal } from "@/lib/cobro";
import { formatCOP, money } from "@/lib/money";
import Cuaderno from "./Cuaderno";
import Equivocado from "./Equivocado";
import type { VentaHecha } from "./Listo";
import { useSinDobleToque } from "./useSinDobleToque";

const Renglon = ({ que, cuanto }: { que: string; cuanto: string }) => (
  <li className="flex min-h-12 items-center justify-between gap-2 border-b-2 border-[#9DBDE6]">
    <span className="min-w-0 break-words">{que}</span>
    <span className="whitespace-nowrap">{cuanto}</span>
  </li>
);

export default function QuedoFiado({ venta, onOtra, puedeAnular }: { venta: VentaHecha; onOtra: () => void; puedeAnular: boolean }) {
  const { sale, balance } = venta;
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  const protegido = useSinDobleToque();
  const desde = useRef(Date.now());
  const pagoEfectivo = money(sale.cash);
  const pagoTransferencia = money(sale.transfer);

  return (
    <div className="flex h-pantalla flex-col overflow-hidden bg-papel font-tienda text-lg font-bold [word-spacing:.12em]">
      <Cuaderno>
        <div className="pt-5 text-cuaderno">
          <h1 ref={titulo} tabIndex={-1} className="mb-2 origin-bottom-left -rotate-3 font-letrero text-[clamp(40px,13vw,52px)] leading-none font-normal text-deuda outline-none">
            Quedó fiado
          </h1>
          {sale.customer && <p className="border-b-2 border-[#9DBDE6] py-2 text-3xl font-extrabold break-words">{sale.customer.name}</p>}
          <ul className="text-xl font-extrabold">
            {sale.items.length === 0 && <Renglon que="Venta por valor" cuanto={formatCOP(sale.total)} />}
            {sale.items.map((i, n) => (
              <Renglon key={n} que={i.unit === "UNIDAD" ? `${i.name} x${Number(i.quantity)}` : `${i.name}, ${textoCantidadDe(i.unit, Number(i.quantity))}`} cuanto={formatCOP(i.subtotal)} />
            ))}
            {money(sale.discount).gt(0) && <Renglon que="Descuento" cuanto={`- ${formatCOP(sale.discount)}`} />}
            {pagoEfectivo.gt(0) && <Renglon que="Pagó en efectivo" cuanto={`- ${formatCOP(pagoEfectivo)}`} />}
            {pagoTransferencia.gt(0) && <Renglon que={`Pagó por ${nombreCanal(sale.transferMethod)}`} cuanto={`- ${formatCOP(pagoTransferencia)}`} />}
            <li className="flex min-h-12 items-center justify-between gap-2 border-b-[5px] border-double border-cuaderno">
              <span>Queda fiado</span>
              <span>{formatCOP(sale.credit)}</span>
            </li>
          </ul>
          {balance !== undefined && (
            <div className="mx-auto mt-5 max-w-xs rounded-[50%] border-4 border-zocalo px-2 py-4 text-center text-deuda">
              <p className="text-xl font-extrabold">En total debe</p>
              <p className="font-letrero text-[clamp(36px,13vw,52px)] leading-none font-normal">{formatCOP(balance)}</p>
            </div>
          )}
          {venta.warnings.length > 0 && (
            <ul className="mt-3 text-texto">
              {venta.warnings.map((w) => (
                <li key={w.productId}>⚠ {w.name}: según tu cuenta vendiste {w.stock.replace("-", "")} más de lo que tenías</li>
              ))}
            </ul>
          )}
        </div>
      </Cuaderno>
      <Zocalo className="ancho:items-center bajo:pt-2 bajo:pb-2 [&>button]:ancho:w-full [&>button]:ancho:max-w-md">
        {puedeAnular && <Equivocado id={sale.id} desde={desde} />}
        <BotonCartulina onClick={() => protegido(onOtra)} className="min-h-[66px] font-letrero text-3xl font-normal bajo:min-h-12">
          Otra venta
        </BotonCartulina>
      </Zocalo>
    </div>
  );
}
