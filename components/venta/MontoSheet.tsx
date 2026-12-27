"use client";

// Escribir un valor en pesos (precio de una línea o descuento). Si baja mucho, pregunta antes.
import { useEffect, useRef, useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import TecladoNumerico from "@/components/tienda/TecladoNumerico";
import { MAX_AMOUNT, formatCOP } from "@/lib/money";
import { pulsar, type Tecla } from "@/lib/teclado";

interface Props {
  titulo: string;
  ayuda: string;
  inicial: number;
  /** Qué pasaría con ese valor; `sirve` false lo bloquea y `pregunta` pide confirmar. */
  revisar: (n: number) => { sirve: boolean; texto: string; pregunta?: string };
  onListo: (n: number) => void;
  onCerrar: () => void;
  /** Botón para deshacer lo que había. */
  deshacer?: { texto: string; hacer: () => void };
}

export default function MontoSheet({ titulo, ayuda, inicial, revisar, onListo, onCerrar, deshacer }: Props) {
  // La primera tecla reemplaza el valor que había.
  const [escrito, setEscrito] = useState<number | null>(null);
  const [preguntando, setPreguntando] = useState(false);
  const valor = escrito ?? inicial;
  const r = revisar(valor);
  const tocar = (t: Tecla) => {
    setPreguntando(false);
    setEscrito(pulsar(t === "Borrar" ? valor : (escrito ?? 0), t, MAX_AMOUNT.toNumber()));
  };
  const confirmacion = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Con llaves: scrollIntoView puede devolver una promesa, y React la tomaría como limpieza.
    if (preguntando) confirmacion.current?.scrollIntoView({ block: "end" });
  }, [preguntando]);
  const listo = () => (r.pregunta && !preguntando ? setPreguntando(true) : onListo(valor));

  return (
    <BottomSheet tienda title={titulo} onClose={onCerrar}>
      <p className="-mt-1 leading-tight">{ayuda}</p>
      <output className="block text-center text-5xl font-extrabold tabular-nums">{formatCOP(valor)}</output>
      <p role="status" className="mb-2 min-h-7 text-center leading-tight">
        {r.texto}
      </p>
      <TecladoNumerico onTecla={tocar} />
      <div ref={confirmacion}>
      {preguntando && r.pregunta && (
        <p role="alert" className="mt-3 text-xl leading-tight text-deuda">
          {r.pregunta}
        </p>
      )}
      <BotonCartulina data-foco contorno disabled={!r.sirve} onClick={listo} className="mt-4 min-h-16 w-full font-letrero text-2xl font-normal">
        {preguntando ? "Sí, está bien" : "Listo"}
      </BotonCartulina>
      </div>
      {deshacer && (
        <BotonCartulina color="blanco" contorno corte="chico" onClick={deshacer.hacer} className="mt-3 min-h-14 w-full text-xl">
          {deshacer.texto}
        </BotonCartulina>
      )}
    </BottomSheet>
  );
}
