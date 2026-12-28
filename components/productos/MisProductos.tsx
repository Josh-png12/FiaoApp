"use client";

// Catálogo del dueño: buscar, editar, archivar y agregar lo que llega. Nunca se borra un producto.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { almacenDelNavegador } from "@/components/useEnvio";
import { DibujoProducto } from "@/components/tienda/dibujos";
import NuevoProductoSheet from "@/components/venta/NuevoProductoSheet";
import { apiSend, goToLogin } from "@/lib/api-client";
import { ESPERA_MS, claveDeEnvio, leerPendiente } from "@/lib/envio";
import { formatCOP } from "@/lib/money";
import { precioConUnidad, textoExistencias } from "@/lib/productos-texto";
import type { ProductDTO } from "@/lib/productos";
import FichaProducto from "./FichaProducto";
import StockSheet from "./StockSheet";

type Pagina = { products: ProductDTO[]; nextCursor: string | null };

export default function MisProductos({ storeId, userId }: { storeId: string; userId: string }) {
  const [busqueda, setBusqueda] = useState("");
  const [archivados, setArchivados] = useState(false);
  const [productos, setProductos] = useState<ProductDTO[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [editando, setEditando] = useState<ProductDTO | null>(null);
  const [surtiendo, setSurtiendo] = useState<ProductDTO | null>(null);
  const [creando, setCreando] = useState(false);
  const turno = useRef(0); // una respuesta vieja no pisa a la búsqueda nueva
  const claveStock = (id: string) => claveDeEnvio(storeId, userId, "existencias", id);

  const pedir = useCallback(
    async (despuesDe: string | null) => {
      const mio = despuesDe ? turno.current : ++turno.current;
      setError("");
      const q = new URLSearchParams({
        ...(busqueda.trim() ? { q: busqueda.trim() } : {}),
        ...(archivados ? { archivados: "1" } : {}),
        ...(despuesDe ? { cursor: despuesDe } : {}),
      });
      const r = await apiSend<Pagina>(`/api/productos${q.size ? `?${q}` : ""}`, "GET", undefined, ESPERA_MS);
      if (mio !== turno.current) return;
      if (!r.ok) {
        if (r.sessionEnded) return goToLogin();
        return setError(r.message);
      }
      setProductos((antes) => (despuesDe ? [...(antes ?? []), ...r.data.products] : r.data.products));
      setCursor(r.data.nextCursor);
    },
    [busqueda, archivados]
  );

  useEffect(() => {
    const t = setTimeout(() => void pedir(null), busqueda ? 300 : 0);
    return () => clearTimeout(t);
  }, [pedir, busqueda]);

  const recargar = (texto: string) => {
    setAviso(texto);
    void pedir(null);
  };

  return (
    <main className="px-4 pt-3 pb-4 font-tienda text-lg font-bold text-texto [word-spacing:.12em]">
      <Link href="/ventas/nueva" className="inline-flex min-h-12 items-center underline underline-offset-4">
        ← Vender
      </Link>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h1 className="font-letrero text-[clamp(30px,9vw,38px)] leading-none font-normal">{archivados ? "Archivados" : "Mis productos"}</h1>
        {!archivados && (
          <button type="button" onClick={() => setCreando(true)} className="min-h-12 shrink-0 cursor-pointer rounded-[4px] border-2 border-texto bg-accion px-3">
            + Producto
          </button>
        )}
      </div>
      <input
        type="search"
        aria-label="Buscar producto"
        placeholder="Buscar producto"
        value={busqueda}
        maxLength={80}
        autoComplete="off"
        onChange={(e) => setBusqueda(e.target.value)}
        className="min-h-12 w-full rounded-md border-2 border-texto bg-white px-3"
      />
      <p role="status" className={aviso ? "mt-3 border-2 border-texto bg-white p-3" : "sr-only"}>
        {aviso}
      </p>

      {error && (
        <div role="alert" className="py-6 text-center">
          <p className="mb-1 text-xl">No pudimos cargar tus productos</p>
          <p className="mb-3 text-base">{error}</p>
          <button type="button" onClick={() => pedir(null)} className="min-h-12 rounded-md border-2 border-texto bg-white px-6">
            Reintentar
          </button>
        </div>
      )}
      {!productos && !error && (
        <div role="status" aria-label="Cargando los productos" className="mt-3">
          {[0, 1, 2].map((n) => (
            <div key={n} className="mb-2 h-24 animate-pulse bg-stone-200" />
          ))}
        </div>
      )}
      {productos?.length === 0 && !error && (
        <p className="py-8 text-center text-xl break-words">
          {busqueda.trim() ? `No hay “${busqueda.trim()}”` : archivados ? "No tienes productos archivados" : "Todavía no tienes productos"}
        </p>
      )}

      {productos && productos.length > 0 && (
        <ul className="mt-2 md:grid md:grid-cols-2 md:gap-x-6">
          {productos.map((p) => {
            const faltaConfirmar = !!leerPendiente(almacenDelNavegador, claveStock(p.id));
            return (
              <li key={p.id} className="border-b-2 border-[#9DBDE6] py-2">
                <button type="button" onClick={() => setEditando(p)} aria-label={`Editar ${p.name}`} className="flex w-full cursor-pointer items-center gap-3 text-left">
                  <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center bg-repisa">
                    <DibujoProducto id={p.id} iconKey={p.iconKey} nombre={p.name} size={44} sinEtiqueta />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words">{p.name}</span>
                    <span className="block text-base">
                      {precioConUnidad(formatCOP(p.salePrice), p.unit)} · {textoExistencias(p.stock, p.unit)}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-2xl">
                    ›
                  </span>
                </button>
                {!archivados && (
                  <button
                    type="button"
                    onClick={() => setSurtiendo(p)}
                    className={`mt-2 min-h-12 w-full cursor-pointer rounded-[4px] border-2 border-texto ${faltaConfirmar ? "bg-accion" : "bg-white"}`}
                  >
                    {faltaConfirmar ? "⚠ Falta confirmar lo que llegó" : "Agregar stock"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {productos && cursor && !error && (
        <button type="button" onClick={() => pedir(cursor)} className="mt-4 min-h-12 w-full rounded-[4px] border-2 border-texto bg-white">
          Ver más
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setArchivados((a) => !a);
          setProductos(null);
          setAviso("");
        }}
        className="mt-4 min-h-12 w-full underline underline-offset-4"
      >
        {archivados ? "Volver a mis productos" : "Ver archivados"}
      </button>

      {creando && (
        <NuevoProductoSheet
          clave={claveDeEnvio(storeId, userId, "producto")}
          onCerrar={() => setCreando(false)}
          onCreado={({ product, warnings }) => {
            setCreando(false);
            recargar(warnings[0]?.message ?? `Guardado: ${product.name}`);
          }}
        />
      )}
      {editando && (
        <FichaProducto
          producto={editando}
          onCerrar={(cambio) => {
            setEditando(null);
            if (cambio !== undefined) recargar(cambio);
          }}
        />
      )}
      {surtiendo && (
        <StockSheet
          producto={surtiendo}
          clave={claveStock(surtiendo.id)}
          onCerrar={() => setSurtiendo(null)}
          onGuardado={(texto) => {
            setSurtiendo(null);
            recargar(texto);
          }}
        />
      )}
    </main>
  );
}
