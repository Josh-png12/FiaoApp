// Un producto en la repisa. Tocarlo suma uno; el número (arriba a la izquierda) abre el teclado de cantidad y el
// botón de arriba a la derecha quita uno. Los tres son botones distintos, con área de 48 px.
import { formatCOP } from "@/lib/money";
import CartulinaPrecio from "./CartulinaPrecio";
import { DibujoProducto } from "./dibujos";

interface Props {
  id: string;
  nombre: string;
  precio: string;
  iconKey: string | null;
  cantidad: number;
  puesto: number;
  bloqueado?: boolean;
  onAgregar: () => void;
  onQuitar: () => void;
  onCantidad: () => void;
}

// El puesto mide ~106 px a 320 y el botón de quitar ocupa 48: con muchas cifras el número se achica.
const tamanoCantidad = (cifras: number) => (cifras <= 2 ? 26 : cifras === 3 ? 21 : cifras === 4 ? 18 : 14);

export default function Producto({ id, nombre, precio, iconKey, cantidad, puesto, bloqueado, onAgregar, onQuitar, onCantidad }: Props) {
  const texto = formatCOP(precio);
  return (
    <div className="relative min-w-0">
      <button
        type="button"
        onClick={onAgregar}
        disabled={bloqueado}
        aria-label={`Agregar ${nombre}, ${texto}${cantidad ? `, llevas ${cantidad}` : ""}`}
        className="flex w-full cursor-pointer flex-col items-center px-0.5 pt-[34px] pb-1 text-white"
      >
        <span className="mb-px block">
          <DibujoProducto id={id} iconKey={iconKey} nombre={nombre} />
        </span>
        <CartulinaPrecio texto={texto} puesto={puesto} />
        <span className="relative line-clamp-2 max-w-full text-[17px] leading-[21px] break-words">{nombre}</span>
      </button>
      {cantidad > 0 && (
        <>
          <button
            type="button"
            onClick={onCantidad}
            disabled={bloqueado}
            aria-label={`${nombre}: llevas ${cantidad}. Cambiar la cantidad`}
            className="absolute top-0 left-0.5 flex h-12 min-w-12 cursor-pointer items-center justify-center rounded-full"
          >
            <span
              className="flex h-[38px] min-w-[38px] items-center justify-center rounded-full bg-zocalo px-1 font-letrero font-normal text-white"
              style={{ fontSize: tamanoCantidad(String(cantidad).length) }}
            >
              {cantidad}
            </span>
          </button>
          <button
            type="button"
            onClick={onQuitar}
            disabled={bloqueado}
            aria-label={`Quitar uno de ${nombre}`}
            className="absolute top-0 right-0 flex size-12 cursor-pointer items-center justify-center"
          >
            <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
              <path d="M2 4L34 1L35 33L0 35Z" fill="#FFFFFF" />
              <path d="M9 18H27" stroke="#12182B" strokeWidth="5" strokeLinecap="round" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}
