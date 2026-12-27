"use client";

// Escribir la cantidad: una cubeta son 30 huevos, no 30 toques.
import { useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import TecladoNumerico from "@/components/tienda/TecladoNumerico";
import { pulsar, type Tecla } from "@/lib/teclado";
import { MAX_QUANTITY } from "@/lib/validators/product";

interface Props {
  nombre: string;
  cantidad: number;
  onListo: (cantidad: number) => void;
  onCerrar: () => void;
}

export default function CantidadSheet({ nombre, cantidad, onListo, onCerrar }: Props) {
  // La primera tecla reemplaza la cantidad que había.
  const [escrita, setEscrita] = useState<number | null>(null);
  const valor = escrita ?? cantidad;
  const tocar = (t: Tecla) => setEscrita(pulsar(t === "Borrar" ? valor : (escrita ?? 0), t, MAX_QUANTITY));

  return (
    <BottomSheet tienda title={`¿Cuántos de ${nombre}?`} onClose={onCerrar}>
      <output className="mb-3 block text-center text-5xl font-extrabold tabular-nums">{valor}</output>
      <TecladoNumerico onTecla={tocar} />
      <BotonCartulina data-foco contorno onClick={() => onListo(valor)} className="mt-5 min-h-16 w-full font-letrero text-2xl font-normal">
        {valor === 0 ? "Quitar de la venta" : "Listo"}
      </BotonCartulina>
    </BottomSheet>
  );
}
