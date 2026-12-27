"use client";

// Cuánto lleva por libra o kilo. Cada opción dice lo que vale antes de agregarla.
import Decimal from "decimal.js";
import { useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import { ATAJOS_PESO, cantidadDesdeGramos, leerCantidad, numeroTienda, porUnidad, textoCantidadDe } from "@/lib/cantidad";
import type { ProductoVenta } from "@/lib/carrito";
import { formatCOP } from "@/lib/money";
import { subtotalLinea } from "@/lib/venta-calculo";

interface Props {
  producto: ProductoVenta & { unit: "LIBRA" | "KILO" };
  /** Lo que ya lleva (0 = nada). Elegir otra cantidad la reemplaza. */
  cantidad: number;
  onListo: (cantidad: number) => void;
  onCerrar: () => void;
}

export default function PesoSheet({ producto, cantidad, onListo, onCerrar }: Props) {
  const { unit } = producto;
  const nombreUnidad = unit === "LIBRA" ? "Libras" : "Kilos";
  const [enGramos, setEnGramos] = useState(false);
  const [texto, setTexto] = useState("");
  const vale = (n: number) => subtotalLinea(new Decimal(n), new Decimal(producto.salePrice));
  const escrita = enGramos ? (/^\d{1,8}$/.test(texto) ? cantidadDesdeGramos(Number(texto), unit) : null) : leerCantidad(texto);
  const sirve = escrita !== null && vale(escrita).gt(0);

  return (
    <BottomSheet tienda title={`¿Cuánto de ${producto.name}?`} onClose={onCerrar}>
      <p className="-mt-1 mb-3">
        {formatCOP(producto.salePrice)} {porUnidad(unit)}
        {cantidad > 0 && ` · llevas ${textoCantidadDe(unit, cantidad)}`}
      </p>
      <div className="grid grid-cols-3 gap-2.5">
        {ATAJOS_PESO.map((n, i) => (
          <button
            key={n}
            type="button"
            data-foco={i === 0 ? true : undefined}
            onClick={() => onListo(n)}
            aria-label={`${textoCantidadDe(unit, n)}: ${formatCOP(vale(n))}`}
            className="flex min-h-[72px] min-w-0 cursor-pointer flex-col items-center justify-center rounded-[4px] border-2 border-texto bg-accion"
          >
            <span className="font-letrero text-3xl leading-none font-normal">{numeroTienda(n)}</span>
            <span className="text-base leading-tight">{formatCOP(vale(n))}</span>
          </button>
        ))}
      </div>

      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (sirve) onListo(escrita);
        }}
      >
        <p className="mb-1">Otra cantidad</p>
        <div role="group" aria-label="Escribir en" className="mb-2 grid grid-cols-2 gap-2.5">
          {[false, true].map((g) => (
            <button
              key={String(g)}
              type="button"
              aria-pressed={enGramos === g}
              onClick={() => {
                setEnGramos(g);
                setTexto("");
              }}
              className={`min-h-12 cursor-pointer rounded-[4px] border-2 border-texto bg-white ${enGramos === g ? "outline-4 outline-texto outline-solid" : ""}`}
            >
              {enGramos === g && "✓ "}
              {g ? "Gramos" : nombreUnidad}
            </button>
          ))}
        </div>
        <input
          aria-label={`Cuántos ${enGramos ? "gramos" : nombreUnidad.toLowerCase()}`}
          inputMode={enGramos ? "numeric" : "decimal"}
          autoComplete="off"
          maxLength={10}
          placeholder={enGramos ? "Ej. 300" : "Ej. 1,5"}
          value={texto}
          onChange={(e) => setTexto(e.target.value.replace(enGramos ? /\D/g : /[^\d.,]/g, ""))}
          className="w-full rounded-[4px] border-2 border-texto bg-white p-3 text-2xl font-extrabold"
        />
        <p role="status" className="mt-2 min-h-7 leading-tight">
          {sirve
            ? `${textoCantidadDe(unit, escrita)}: ${formatCOP(vale(escrita))}`
            : texto
              ? "Escribe una cantidad válida"
              : ""}
        </p>
        <BotonCartulina type="submit" contorno disabled={!sirve} className="mt-2 min-h-16 w-full font-letrero text-2xl font-normal">
          {sirve ? `Agregar ${formatCOP(vale(escrita))}` : "Agregar"}
        </BotonCartulina>
      </form>

      {cantidad > 0 && (
        <BotonCartulina color="blanco" contorno corte="chico" onClick={() => onListo(0)} className="mt-3 min-h-14 w-full text-xl">
          Quitar de la venta
        </BotonCartulina>
      )}
    </BottomSheet>
  );
}
