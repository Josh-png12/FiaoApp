"use client";

// El segundo toque de un doble toque no debe caer en un botón que apenas apareció.
import { useCallback, useRef } from "react";

export function useSinDobleToque(ms = 500): (accion: () => void) => void {
  const desde = useRef(Date.now());
  return useCallback(
    (accion) => {
      if (Date.now() - desde.current > ms) accion();
    },
    [ms]
  );
}
