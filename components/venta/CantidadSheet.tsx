"use client";

// Escribir la cantidad: una cubeta son 30 huevos, no 30 toques.
import { useState } from "react";
import BottomSheet from "@/components/BottomSheet";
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
    <BottomSheet title={`¿Cuántos de ${nombre}?`} onClose={onCerrar}>
      <output className="mb-3 block text-center text-5xl font-extrabold tabular-nums">{valor}</output>
      <TecladoNumerico onTecla={tocar} />
      <button type="button" onClick={() => onListo(valor)} className="btn mt-5 border-2 border-texto bg-accion text-texto">
        {valor === 0 ? "Quitar de la venta" : "Listo"}
      </button>
    </BottomSheet>
  );
}
