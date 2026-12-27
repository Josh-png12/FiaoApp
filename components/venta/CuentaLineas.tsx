"use client";

// La cuenta: qué lleva, cuánto y a cómo. En pantalla ancha es la columna de la derecha; en celular se abre aparte.
import { textoCantidad, type Linea, type ProductoVenta } from "@/lib/carrito";
import { formatCOP } from "@/lib/money";

interface Props {
  lineas: Linea[];
  bloqueado?: boolean;
  onCantidad: (p: ProductoVenta) => void;
  onQuitar: (p: ProductoVenta) => void;
}

export default function CuentaLineas({ lineas, bloqueado, onCantidad, onQuitar }: Props) {
  return (
    <ul className="bg-papel px-3 text-texto">
      {lineas.map((l) => (
        <li key={l.producto.id} className="flex items-center gap-2 border-b-2 border-[#9DBDE6] py-1.5 last:border-b-0">
          <button
            type="button"
            disabled={bloqueado}
            onClick={() => onCantidad(l.producto)}
            aria-label={`${l.producto.name}: ${textoCantidad(l.producto, l.cantidad)}. Cambiar la cantidad`}
            className="flex min-h-12 min-w-0 flex-1 cursor-pointer flex-col justify-center text-left"
          >
            <span className="leading-tight break-words">{l.producto.name}</span>
            <span className="text-base leading-tight">
              {textoCantidad(l.producto, l.cantidad)} × {formatCOP(l.producto.salePrice)}
            </span>
          </button>
          <span className="text-xl font-extrabold whitespace-nowrap tabular-nums">{formatCOP(l.subtotal)}</span>
          <button
            type="button"
            disabled={bloqueado}
            onClick={() => onQuitar(l.producto)}
            aria-label={`Quitar ${l.producto.name} de la cuenta`}
            className="flex size-12 shrink-0 cursor-pointer items-center justify-center text-3xl leading-none text-deuda"
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
