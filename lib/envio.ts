// =====================================================================
// lib/envio.ts — Lo que se envió y no tiene respuesta: abono, fiado, cliente y producto. PURO (recibe el almacén).
// Misma regla que las ventas (desenlace, lib/cobro.ts): mientras no se sepa si quedó guardado, los datos se
// bloquean y SOLO se puede reintentar lo mismo, con el mismo clientId. Una clave por tienda, usuario, tipo y cliente.
// =====================================================================
import type { ApiResult } from "@/lib/api-client";
import { desenlace, type Desenlace } from "@/lib/cobro";

/** Pasado este tiempo, no se sabe si quedó guardado. */
export const ESPERA_MS = 20_000;

export type TipoEnvio = "abono" | "fiado" | "cliente" | "producto" | "existencias";
export const claveDeEnvio = (storeId: string, userId: string, tipo: TipoEnvio, clienteId = "") =>
  `fiaoapp:envio:${storeId}:${userId}:${tipo}:${clienteId}`;

export type AlmacenSimple = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function leerPendiente<C extends { clientId: string }>(almacen: AlmacenSimple, clave: string): C | null {
  try {
    const v = JSON.parse(almacen.getItem(clave) ?? "null");
    return v && typeof v === "object" && typeof v.clientId === "string" ? (v as C) : null;
  } catch {
    return null;
  }
}

/** Envíos en el aire en esta página: un doble toque no sale dos veces. */
const enVuelo = new Set<string>();

export interface Envio<C, T> {
  /** "ocupado" = ya hay uno saliendo; no se hizo nada. */
  que: Desenlace | "ocupado";
  /** Lo que de verdad se envió (o lo que sigue pendiente). */
  cuerpo: C;
  r?: ApiResult<T>;
}

export async function enviarUnaVez<C extends { clientId: string }, T>(o: {
  almacen: AlmacenSimple;
  clave: string;
  cuerpo: C;
  reintento: boolean;
  enviar: (cuerpo: C) => Promise<ApiResult<T>>;
  guardado: (data: T) => boolean;
}): Promise<Envio<C, T>> {
  const { almacen, clave, reintento } = o;
  if (enVuelo.has(clave)) return { que: "ocupado", cuerpo: o.cuerpo };
  const anterior = leerPendiente<C>(almacen, clave);
  // Con algo sin respuesta no sale nada distinto.
  if (!reintento && anterior) return { que: "desconocida", cuerpo: anterior };
  const cuerpo = (reintento && anterior) || o.cuerpo;

  enVuelo.add(clave);
  try {
    // Se anota ANTES de enviar: si se recarga a mitad de camino, queda como pendiente.
    almacen.setItem(clave, JSON.stringify(cuerpo));
    const r = await o.enviar(cuerpo);
    const que = desenlace(r, reintento, o.guardado);
    const resuelto = que === "guardada" || que === "rechazada" || (que === "sesion" && !reintento);
    if (resuelto && leerPendiente(almacen, clave)?.clientId === cuerpo.clientId) almacen.removeItem(clave);
    return { que, cuerpo, r };
  } finally {
    enVuelo.delete(clave);
  }
}
