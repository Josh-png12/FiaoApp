"use client";

// Vender: el estante o la calculadora arriba, y abajo (siempre a mano) el total.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import Calculadora from "@/components/tienda/Calculadora";
import Letrero from "@/components/tienda/Letrero";
import Producto from "@/components/tienda/Producto";
import Repisa from "@/components/tienda/Repisa";
import Zocalo from "@/components/tienda/Zocalo";
import {
  agregar,
  avisosDeStock,
  cobroEnEfectivo,
  filtrar,
  fijar,
  lineas,
  quitar,
  reconciliar,
  repisas,
  valorDeLineas,
  type ProductoVenta,
} from "@/lib/carrito";
import { MAX_AMOUNT, formatCOP, money } from "@/lib/money";
import { pulsar, type Tecla } from "@/lib/teclado";
import { VENTA_VACIA, claveDeVenta, leerVenta, type VentaGuardada } from "@/lib/venta-guardada";
import CantidadSheet from "./CantidadSheet";
import NuevoProductoSheet from "./NuevoProductoSheet";

interface Props {
  tienda: string;
  storeId: string;
  userId: string;
  productos: ProductoVenta[];
  falloAlCargar: boolean;
  puedeCrear: boolean;
}

export default function PantallaVender({ tienda, storeId, userId, productos: delServidor, falloAlCargar, puedeCrear }: Props) {
  const router = useRouter();
  const clave = claveDeVenta(storeId, userId);
  const [productos, setProductos] = useState(delServidor);
  const [venta, setVenta] = useState<VentaGuardada>(VENTA_VACIA);
  const [cargada, setCargada] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [cambiando, setCambiando] = useState<ProductoVenta | null>(null);
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState("");

  useEffect(() => setProductos(delServidor), [delServidor]);

  // Lo que quedó a medio hacer sobrevive a recargar la página.
  useEffect(() => {
    try {
      setVenta(leerVenta(window.sessionStorage.getItem(clave)));
    } catch {
      // Sin almacenamiento se vende igual; solo no sobrevive a recargar.
    }
    setCargada(true);
  }, [clave]);

  useEffect(() => {
    if (!cargada) return;
    try {
      window.sessionStorage.setItem(clave, JSON.stringify(venta));
    } catch {
      // ídem
    }
  }, [cargada, clave, venta]);

  // Si un producto del carrito ya no está en el estante, se saca y se avisa.
  useEffect(() => {
    if (!cargada || falloAlCargar) return;
    const r = reconciliar(venta.carrito, productos);
    if (r.quitados === 0) return;
    setVenta((v) => ({ ...v, carrito: r.carrito }));
    setAviso("Quitamos de la venta un producto que ya no está en tu estante.");
  }, [cargada, falloAlCargar, productos, venta.carrito]);

  const porValor = venta.modo === "valor";
  const ls = lineas(productos, venta.carrito);
  const valor = porValor ? money(venta.valor) : valorDeLineas(ls);
  const cobro = cobroEnEfectivo(valor);
  const demasiado = valor.gt(MAX_AMOUNT);
  const avisos = porValor ? [] : avisosDeStock(ls);
  const visibles = filtrar(productos, busqueda);

  const cambiar = (nueva: Partial<VentaGuardada>) => {
    setAviso("");
    setVenta((v) => ({ ...v, ...nueva }));
  };
  const conCarrito = (f: (c: VentaGuardada["carrito"]) => VentaGuardada["carrito"]) => {
    setAviso("");
    setVenta((v) => ({ ...v, carrito: f(v.carrito) }));
  };
  const tecla = (t: Tecla) => setVenta((v) => ({ ...v, valor: pulsar(v.valor, t, MAX_AMOUNT.toNumber()) }));

  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col overflow-hidden bg-pared font-tienda text-lg font-bold text-texto [word-spacing:.12em]">
      <header className="flex shrink-0 items-center gap-1.5 pt-[max(0.5rem,env(safe-area-inset-top))] pr-3 pb-1 pl-1">
        <Link href="/hoy" aria-label="Volver" className="flex size-12 shrink-0 items-center justify-center">
          <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 4 7 12l8 8" />
          </svg>
        </Link>
        <Letrero nombre={tienda} />
        <BotonCartulina
          color="rosa"
          corte="chico"
          contorno
          onClick={() => cambiar({ modo: porValor ? "productos" : "valor" })}
          className="shrink-0 px-2.5 font-letrero text-[19px] font-normal whitespace-nowrap min-[360px]:px-4 min-[360px]:text-[21px]"
        >
          {porValor ? "Productos" : "Solo el valor"}
        </BotonCartulina>
      </header>

      {porValor ? (
        <main className="min-h-0 flex-1 overflow-y-auto px-3.5 pt-2 pb-4">
          <Calculadora valor={venta.valor} onTecla={tecla} />
        </main>
      ) : (
        <main className="min-h-0 flex-1 overflow-y-auto">
          {productos.length > 0 && (
            <div className="px-3 py-1">
              <input
                type="search"
                aria-label="Buscar producto"
                placeholder="Buscar producto"
                value={busqueda}
                maxLength={80}
                autoComplete="off"
                onChange={(e) => setBusqueda(e.target.value)}
                className="min-h-12 w-full rounded-md border-2 border-texto bg-papel px-3 text-lg"
              />
            </div>
          )}

          {falloAlCargar ? (
            <div role="alert" className="px-6 py-10 text-center">
              <p className="mb-4 text-xl">No pudimos cargar tus productos</p>
              <button type="button" onClick={() => router.refresh()} className="min-h-12 rounded-md border-2 border-texto bg-papel px-6">
                Reintentar
              </button>
              <p className="mt-4">Mientras tanto puedes vender con “Solo el valor”.</p>
            </div>
          ) : productos.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="mb-2 font-letrero text-3xl font-normal">Tu estante está vacío</p>
              <p className="mb-5">
                {puedeCrear ? "Crea tu primer producto o vende con “Solo el valor”." : "Vende con “Solo el valor”."}
              </p>
              {puedeCrear && (
                <BotonCartulina contorno onClick={() => setCreando(true)} className="min-h-14 w-full font-letrero text-2xl font-normal">
                  Crear mi primer producto
                </BotonCartulina>
              )}
            </div>
          ) : visibles.length === 0 ? (
            <div role="status" className="px-6 py-10 text-center">
              <p className="mb-4 text-xl break-words">No hay “{busqueda.trim()}”.</p>
              <button type="button" onClick={() => cambiar({ modo: "valor" })} className="min-h-12 rounded-md border-2 border-texto bg-papel px-6">
                Véndelo por valor
              </button>
            </div>
          ) : (
            <>
              {repisas(visibles).map((fila, f) => (
                <Repisa key={fila[0].id}>
                  {fila.map((p, i) => (
                    <Producto
                      key={p.id}
                      nombre={p.name}
                      precio={p.salePrice}
                      iconKey={p.iconKey}
                      cantidad={venta.carrito[p.id] ?? 0}
                      puesto={f * 3 + i}
                      onAgregar={() => conCarrito((c) => agregar(c, p.id))}
                      onQuitar={() => conCarrito((c) => quitar(c, p.id))}
                      onCantidad={() => setCambiando(p)}
                    />
                  ))}
                </Repisa>
              ))}
              {puedeCrear && (
                <div className="px-4 py-5 text-center">
                  <button type="button" onClick={() => setCreando(true)} className="min-h-12 rounded-md border-2 border-dashed border-texto px-6">
                    + Nuevo producto
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      )}

      <Zocalo>
        <div role="status" aria-live="polite" className="flex flex-col gap-1 empty:hidden">
          {aviso && <p className="leading-tight">{aviso}</p>}
          {avisos.length > 0 && (
            <ul className="max-h-20 overflow-y-auto leading-tight">
              {avisos.map((a) => (
                <li key={a}>⚠ {a}</li>
              ))}
            </ul>
          )}
        </div>
        {valor.isZero() ? (
          <p className="py-4 text-center font-letrero text-[28px] leading-none font-normal">
            {porValor ? "Escribe cuánto es" : "Toca lo que se lleva"}
          </p>
        ) : (
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[21px]">Son</span>
            <span className="font-letrero text-[clamp(36px,13vw,50px)] leading-none font-normal">{formatCOP(cobro.total)}</span>
          </div>
        )}
        {demasiado && <p role="alert">El valor máximo es {formatCOP(MAX_AMOUNT)}</p>}
      </Zocalo>

      {cambiando && (
        <CantidadSheet
          nombre={cambiando.name}
          cantidad={venta.carrito[cambiando.id] ?? 0}
          onCerrar={() => setCambiando(null)}
          onListo={(n) => {
            conCarrito((c) => fijar(c, cambiando.id, n));
            setCambiando(null);
          }}
        />
      )}
      {creando && (
        <NuevoProductoSheet
          onCerrar={() => setCreando(false)}
          onCreado={({ product, warnings }) => {
            setCreando(false);
            setProductos((ps) => (ps.some((p) => p.id === product.id) ? ps : [...ps, product]));
            setBusqueda("");
            setAviso(warnings[0]?.message ?? `Guardado: ${product.name}`);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
