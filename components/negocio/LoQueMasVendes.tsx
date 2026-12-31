"use client";

// Lo que más plata trae, en repisas con su dibujo, del primero al último.
import CartulinaPrecio from "@/components/tienda/CartulinaPrecio";
import { DibujoProducto } from "@/components/tienda/dibujos";
import Repisa from "@/components/tienda/Repisa";
import { useColumnas } from "@/components/venta/useColumnas";
import { textoCantidadDe } from "@/lib/cantidad";
import { repisas } from "@/lib/carrito";
import { formatCOP } from "@/lib/money";
import type { ProductoTop } from "@/lib/negocio";

const cuanto = (p: ProductoTop) => {
  const n = Number(p.quantity);
  return p.unit === "UNIDAD" ? `${textoCantidadDe(p.unit, n)} ${n === 1 ? "unidad" : "unidades"}` : textoCantidadDe(p.unit, n);
};

export default function LoQueMasVendes({ productos }: { productos: ProductoTop[] }) {
  const [ref, puestos] = useColumnas();
  return (
    <div ref={ref} className="-mx-1 overflow-hidden rounded-[4px] bg-pared">
      {repisas(productos, puestos).map((fila, f) => (
        <Repisa key={fila[0].productId} puestos={puestos}>
          {fila.map((p, i) => (
            <div key={p.productId} className="relative flex min-w-0 flex-col items-center px-0.5 pt-[34px] pb-2 text-center text-white">
              <span className="absolute top-1 left-1 flex size-7 items-center justify-center rounded-full bg-zocalo font-letrero font-normal">
                {f * puestos + i + 1}
              </span>
              <span className="mb-px block">
                <DibujoProducto id={p.productId} iconKey={p.iconKey} nombre={p.name} />
              </span>
              <CartulinaPrecio texto={formatCOP(p.total)} puesto={f * puestos + i} />
              <span className="relative line-clamp-2 max-w-full text-[17px] leading-[21px] break-words">{p.name}</span>
              <span className="relative text-[15px] leading-[18px]">{cuanto(p)}</span>
            </div>
          ))}
        </Repisa>
      ))}
    </div>
  );
}
