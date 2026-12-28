"use client";

// Une lib/envio.ts con la pantalla. localStorage: lo que no tiene respuesta debe sobrevivir también a cerrar la app.
import { useCallback, useEffect, useState } from "react";
import { apiSend } from "@/lib/api-client";
import { ESPERA_MS, enviarUnaVez, leerPendiente, type AlmacenSimple } from "@/lib/envio";

const memoria = new Map<string, string>();
/** Sin almacenamiento (modo privado estricto) se guarda en memoria: aguanta cerrar la hoja, no recargar. */
export const almacenDelNavegador: AlmacenSimple = {
  getItem(k) {
    try {
      return window.localStorage.getItem(k) ?? memoria.get(k) ?? null;
    } catch {
      return memoria.get(k) ?? null;
    }
  },
  setItem(k, v) {
    try {
      window.localStorage.setItem(k, v);
      memoria.delete(k);
    } catch {
      memoria.set(k, v);
    }
  },
  removeItem(k) {
    memoria.delete(k);
    try {
      window.localStorage.removeItem(k);
    } catch {
      // ídem
    }
  },
};

export function useEnvio<C extends { clientId: string }, T>(clave: string, path: string, guardado: (data: T) => boolean) {
  const [pendiente, setPendiente] = useState<C | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [sinSesion, setSinSesion] = useState(false);

  useEffect(() => setPendiente(leerPendiente<C>(almacenDelNavegador, clave)), [clave]);

  const enviar = useCallback(
    async (cuerpo: C, reintento: boolean) => {
      setEnviando(true);
      setSinSesion(false);
      const envio = await enviarUnaVez<C, T>({
        almacen: almacenDelNavegador,
        clave,
        cuerpo,
        reintento,
        guardado,
        enviar: (c) => {
          setPendiente(c);
          return apiSend<T>(path, "POST", c, ESPERA_MS);
        },
      });
      if (envio.que === "ocupado") return envio; // el primer toque sigue en curso
      setPendiente(leerPendiente<C>(almacenDelNavegador, clave));
      setSinSesion(envio.que === "sesion" && reintento);
      setEnviando(false);
      return envio;
    },
    [clave, path, guardado]
  );

  return { pendiente, enviando, sinSesion, enviar };
}
