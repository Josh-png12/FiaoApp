"use client";

// Cuántos puestos caben en cada repisa según el ancho del estante: más productos, nunca dibujos estirados.
import { useCallback, useRef, useState } from "react";
import { puestosPorRepisa } from "@/lib/carrito";

export function useColumnas(): [(el: HTMLElement | null) => void, number] {
  const [columnas, setColumnas] = useState(3);
  const observador = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    observador.current?.disconnect();
    observador.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    observador.current = new ResizeObserver(([entrada]) => setColumnas(puestosPorRepisa(entrada.contentRect.width)));
    observador.current.observe(el);
  }, []);
  return [ref, columnas];
}
