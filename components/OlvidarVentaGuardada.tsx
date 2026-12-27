"use client";

// Al llegar a entrar o registrarse ya no hay sesión: la venta a medio hacer se borra de este navegador.
import { useEffect } from "react";
import { olvidarVentas } from "@/lib/venta-guardada";

export default function OlvidarVentaGuardada() {
  useEffect(() => {
    try {
      olvidarVentas(window.sessionStorage);
    } catch {
      // Sin almacenamiento (modo privado estricto) no hay nada que borrar.
    }
  }, []);
  return null;
}
