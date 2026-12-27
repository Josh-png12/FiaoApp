"use client";

// La cuenta: qué lleva, cuánto y a cómo. En pantalla ancha es la columna de la derecha; en celular se abre aparte.
import { textoCantidad, type Linea, type ProductoVenta } from "@/lib/carrito";
import { formatCOP } from "@/lib/money";

interface Props {
  lineas: Linea[];
  bloqueado?: boolean;
  onCantidad: (p: ProductoVenta) => void;
  onQuitar: (p: ProductoVenta) => void;
  /** Solo el dueño. */
  onPrecio?: (l: Linea) => void;
  descuento?: number;
  onDescuento?: () => void;
}

export default function CuentaLineas({ lineas, bloqueado, onCantidad, onQuitar, onPrecio, descuento = 0, onDescuento }: Props) {
  if (lineas.length === 0) return null;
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
              {textoCantidad(l.producto, l.cantidad)} × {formatCOP(l.precio)}
              {!l.precio.equals(l.producto.salePrice) && (
                <>
                  {" "}
                  <span className="whitespace-nowrap">
                    (normal <s>{formatCOP(l.producto.salePrice)}</s>)
                  </span>
                </>
              )}
            </span>
          </button>
          {onPrecio ? (
            <button
              type="button"
              disabled={bloqueado}
              onClick={() => onPrecio(l)}
              aria-label={`${formatCOP(l.subtotal)}. Cambiar el precio de ${l.producto.name}`}
              className="flex min-h-12 min-w-12 shrink-0 cursor-pointer flex-col items-end justify-center"
            >
              <span className="text-xl leading-tight font-extrabold whitespace-nowrap tabular-nums">{formatCOP(l.subtotal)}</span>
              <span className="text-sm leading-tight underline underline-offset-2">precio</span>
            </button>
          ) : (
            <span className="text-xl font-extrabold whitespace-nowrap tabular-nums">{formatCOP(l.subtotal)}</span>
          )}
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
      {onDescuento && (
        <li className="py-1">
          <button
            type="button"
            disabled={bloqueado}
            onClick={onDescuento}
            className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-2 text-left"
          >
            <span className="underline underline-offset-4">{descuento > 0 ? "Descuento (cambiar)" : "Hacer descuento"}</span>
            {descuento > 0 && <span className="text-xl font-extrabold whitespace-nowrap">- {formatCOP(descuento)}</span>}
          </button>
        </li>
      )}
    </ul>
  );
}
