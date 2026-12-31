"use client";

// Vender: el estante o la calculadora arriba, y abajo (siempre a mano) el total.
import Link from "next/link";
import { useRouter } from "next/navigation";
import type Decimal from "decimal.js";
import { useEffect, useRef, useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import Calculadora from "@/components/tienda/Calculadora";
import Letrero from "@/components/tienda/Letrero";
import Producto from "@/components/tienda/Producto";
import Repisa from "@/components/tienda/Repisa";
import Zocalo from "@/components/tienda/Zocalo";
import {
  agregar,
  avisosDeStock,
  bajaMucho,
  subeMucho,
  cobroEnEfectivo,
  filtrar,
  fijar,
  lineas,
  quitar,
  reconciliar,
  repisas,
  valorDeLineas,
  type Linea,
  type ProductoVenta,
} from "@/lib/carrito";
import { porUnidad, sePesa } from "@/lib/cantidad";
import { apiSend, goToLogin } from "@/lib/api-client";
import { aplicarPrecios, comoSePaga, cuerpoVenta, desenlace, totalDelCuerpo, type CuerpoVenta, type Pago } from "@/lib/cobro";
import { ESPERA_MS, claveDeEnvio } from "@/lib/envio";
import { MAX_AMOUNT, SOFT_CONFIRM_AMOUNT, formatCOP, money } from "@/lib/money";
import { pulsar, type Tecla } from "@/lib/teclado";
import { uuidv4 } from "@/lib/uuid";
import { VENTA_VACIA, claveDeVenta, conOtraCuenta, leerVenta, type VentaGuardada } from "@/lib/venta-guardada";
import CantidadSheet from "./CantidadSheet";
import CuentaLineas from "./CuentaLineas";
import Fiar from "./Fiar";
import QuedoFiado from "./QuedoFiado";
import Transferencia from "./Transferencia";
import Listo, { type VentaHecha } from "./Listo";
import MontoSheet from "./MontoSheet";
import NuevoProductoSheet from "./NuevoProductoSheet";
import PesoSheet from "./PesoSheet";
import { useColumnas } from "./useColumnas";

/** El total. En celular se puede tocar para ver la cuenta. */
function Son({ total, verCuenta }: { total: Decimal; verCuenta?: boolean }) {
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span className="text-[21px]">
        Son{verCuenta && <span className="ml-2 text-base underline underline-offset-4">Ver la cuenta</span>}
      </span>
      <span className="font-letrero text-[clamp(32px,min(13vw,7vh),50px)] leading-none font-normal">{formatCOP(total)}</span>
    </span>
  );
}

const PAPEL_DE_CUADERNO: React.CSSProperties = {
  backgroundColor: "#FCFDFF",
  backgroundImage:
    "linear-gradient(90deg, transparent 20px, #E8736D 20px, #E8736D 22px, transparent 22px), repeating-linear-gradient(180deg, transparent 0 12px, #BCD3F0 12px 14px)",
};

interface Props {
  tienda: string;
  storeId: string;
  userId: string;
  productos: ProductoVenta[];
  falloAlCargar: boolean;
  puedeCrear: boolean;
  puedeCambiarPrecio: boolean;
  puedeDescontar: boolean;
  puedeAnular: boolean;
}

export default function PantallaVender({ tienda, storeId, userId, productos: delServidor, falloAlCargar, puedeCrear, puedeCambiarPrecio, puedeDescontar, puedeAnular }: Props) {
  const router = useRouter();
  const clave = claveDeVenta(storeId, userId);
  const [productos, setProductos] = useState(delServidor);
  const [venta, setVenta] = useState<VentaGuardada>(VENTA_VACIA);
  const [cargada, setCargada] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [cambiando, setCambiando] = useState<ProductoVenta | null>(null);
  const [creando, setCreando] = useState(false);
  const [verCuenta, setVerCuenta] = useState(false); // en pantalla ancha la cuenta ya está a la vista
  const [conPrecio, setConPrecio] = useState<Linea | null>(null);
  const [descontando, setDescontando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  // El cobro que espera el "sí" por ser una suma grande.
  const [porConfirmar, setPorConfirmar] = useState<{ boton: string; suma: Decimal; hacer: () => void } | null>(null);
  const [vista, setVista] = useState<"venta" | "fiar" | "transferencia">("venta");
  const [sinSesion, setSinSesion] = useState(false);
  const [hecha, setHecha] = useState<VentaHecha | null>(null);
  const [refEstante, puestos] = useColumnas();
  const enCurso = useRef(false); // el estado llega tarde para un doble toque; esto no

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
    if (!cargada || falloAlCargar || venta.pendiente) return;
    const r = reconciliar(venta.carrito, productos);
    if (r.quitados === 0) return;
    setVenta((v) => conOtraCuenta(v, r.carrito));
    setAviso("Quitamos de la venta un producto que ya no está en tu estante.");
  }, [cargada, falloAlCargar, productos, venta.carrito, venta.pendiente]);

  const porValor = venta.modo === "valor";
  const ls = lineas(productos, venta.carrito, puedeCambiarPrecio ? venta.precios : {});
  const subtotal = valorDeLineas(ls);
  const descuento = !porValor && puedeDescontar && subtotal.gt(venta.descuento ?? 0) ? (venta.descuento ?? 0) : 0;
  const valor = porValor ? money(venta.valor) : subtotal.minus(descuento);
  const cobro = cobroEnEfectivo(valor);
  const demasiado = valor.gt(MAX_AMOUNT);
  const avisos = porValor ? [] : avisosDeStock(ls);
  const visibles = filtrar(productos, busqueda);
  const pendiente = venta.pendiente;
  // Con un cobro en el aire o sin respuesta, la venta no se puede tocar.
  const bloqueado = !cargada || enviando || pendiente !== null;

  const cambiar = (nueva: Partial<VentaGuardada>) => {
    setAviso("");
    setVenta((v) => ({ ...v, ...nueva }));
  };
  const conCarrito = (f: (c: VentaGuardada["carrito"]) => VentaGuardada["carrito"]) => {
    const nueva = conOtraCuenta(venta, f(venta.carrito));
    setAviso(venta.descuento && !nueva.descuento && nueva !== venta ? "Quitamos el descuento porque cambió la cuenta." : "");
    setVenta((v) => conOtraCuenta(v, f(v.carrito)));
  };
  const ponerPrecio = (p: ProductoVenta, precio: number | null) => {
    const precios = { ...venta.precios };
    if (precio === null || money(precio).equals(p.salePrice)) delete precios[p.id];
    else precios[p.id] = precio;
    cambiar({ precios, descuento: undefined });
    setConPrecio(null);
  };
  /** Se escribe de una vez (no en un efecto): debe quedar aunque se recargue o se salga mientras se envía. */
  const guardarYa = (v: VentaGuardada, soloSiPendiente?: string) => {
    try {
      if (soloSiPendiente && leerVenta(window.sessionStorage.getItem(clave)).pendiente?.clientId !== soloSiPendiente) return;
      window.sessionStorage.setItem(clave, JSON.stringify(v));
    } catch {
      // Sin almacenamiento se vende igual.
    }
  };

  async function enviar(cuerpo: CuerpoVenta, esReintento: boolean, fiadoA = venta.fiadoA) {
    if (enCurso.current) return;
    enCurso.current = true;
    setVista("venta"); // lo que pase con este cobro se ve en la pantalla de vender
    const conPendiente = { ...venta, pendiente: cuerpo, fiadoA };
    guardarYa(conPendiente);
    setVenta(conPendiente);
    setEnviando(true);
    setSinSesion(false);
    setAviso("");

    const r = await apiSend<{ sale: VentaHecha["sale"]; balance?: string; warnings?: VentaHecha["warnings"] }>("/api/ventas", "POST", cuerpo, ESPERA_MS);
    const que = desenlace(r, esReintento);

    if (que === "guardada" && r.ok) {
      guardarYa(VENTA_VACIA, cuerpo.clientId);
      setVenta(VENTA_VACIA);
      setBusqueda("");
      setHecha({ sale: r.data.sale, balance: r.data.balance, warnings: r.data.warnings ?? [] });
      router.refresh(); // existencias y frecuentes
    } else if (que === "rechazada" && !r.ok) {
      let libre: VentaGuardada = { ...venta, pendiente: null };
      if (r.code === "PRICE_CHANGED") {
        // Lo rebajado era sobre el precio viejo: se vuelve a decidir.
        const { precios: _p, descuento: _d, ...sinRebajas } = libre;
        libre = sinRebajas;
      }
      guardarYa(libre, cuerpo.clientId);
      setVenta(libre);
      if (r.code === "PRICE_CHANGED") {
        const nuevo = aplicarPrecios(productos, r.details);
        setProductos(nuevo.productos);
        setAviso(nuevo.mensaje);
      } else {
        setAviso(r.message);
      }
      router.refresh();
    } else if (que === "sesion") {
      if (!esReintento) {
        // No alcanzó a guardarse: no queda nada pendiente.
        guardarYa({ ...venta, pendiente: null }, cuerpo.clientId);
        goToLogin();
      } else {
        setSinSesion(true);
      }
    }
    // "desconocida": se queda el pendiente tal cual.
    enCurso.current = false;
    setEnviando(false);
  }

  /** Un identificador nuevo por intento; los reintentos reusan el cuerpo pendiente. */
  const cobrar = (pago: Pago, fiadoA?: string) => {
    const suma = pago.tipo === "efectivo" ? cobro.total : valor;
    const hacer = () => void enviar(cuerpoVenta(uuidv4(), valor, pago, porValor ? undefined : ls, descuento), false, fiadoA);
    if (suma.lt(SOFT_CONFIRM_AMOUNT)) return hacer();
    const boton = pago.tipo === "efectivo" ? "Sí, cobrar en efectivo" : pago.tipo === "fiado" ? "Sí, fiar" : "Sí, me pagó por transferencia";
    setPorConfirmar({ boton, suma, hacer });
  };

  const tecla = (t: Tecla) => setVenta((v) => ({ ...v, valor: pulsar(v.valor, t, MAX_AMOUNT.toNumber()) }));

  /** Con Enter sostenido el navegador repite el toque: un cobro no se repite. */
  const sinRepetir = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && e.repeat) e.preventDefault();
  };

  if (hecha) {
    const Fin = Number(hecha.sale.credit) > 0 ? QuedoFiado : Listo;
    return <Fin venta={hecha} puedeAnular={puedeAnular} onOtra={() => setHecha(null)} />;
  }

  const confirmar = porConfirmar && (
    <BottomSheet tienda title="¿Seguro?" onClose={() => setPorConfirmar(null)}>
      <p className="mb-4 text-xl">
        Es una suma grande: <span className="whitespace-nowrap">{formatCOP(porConfirmar.suma)}</span>
      </p>
      <BotonCartulina
        contorno
        className="mb-3 min-h-16 w-full font-letrero text-2xl font-normal"
        onClick={() => {
          setPorConfirmar(null);
          porConfirmar.hacer();
        }}
      >
        {porConfirmar.boton}
      </BotonCartulina>
      <BotonCartulina color="blanco" contorno corte="chico" className="min-h-14 w-full text-xl" onClick={() => setPorConfirmar(null)}>
        Revisar la venta
      </BotonCartulina>
    </BottomSheet>
  );

  if (vista === "transferencia") {
    return (
      <>
        <Transferencia valor={valor.toFixed(0)} onVolver={() => setVista("venta")} onElegir={(canal) => cobrar({ tipo: "transferencia", canal })} />
        {confirmar}
      </>
    );
  }
  if (vista === "fiar") {
    return (
      <>
        <Fiar
          claveCliente={claveDeEnvio(storeId, userId, "cliente")}
          valor={valor.toFixed(0)}
          onVolver={() => setVista("venta")}
          onFiar={(c, pagaAhora, canal) => cobrar({ tipo: "fiado", customerId: c.id, pagaAhora, canal }, c.name)}
        />
        {confirmar}
      </>
    );
  }

  const cuenta = (
    <CuentaLineas
      lineas={ls}
      bloqueado={bloqueado}
      onCantidad={setCambiando}
      onQuitar={(p) => conCarrito((c) => fijar(c, p.id, 0))}
      onPrecio={puedeCambiarPrecio ? setConPrecio : undefined}
      descuento={descuento}
      onDescuento={puedeDescontar ? () => setDescontando(true) : undefined}
    />
  );
  const cuantoLleva = cambiando ? (venta.carrito[cambiando.id] ?? 0) : 0;
  const ponerCantidad = (n: number) => {
    if (cambiando) conCarrito((c) => fijar(c, cambiando.id, n));
    setCambiando(null);
  };

  return (
    <div className="flex h-pantalla flex-col overflow-hidden bg-pared font-tienda text-lg font-bold text-texto [word-spacing:.12em] ancho:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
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
          disabled={bloqueado}
          onClick={() => cambiar({ modo: porValor ? "productos" : "valor" })}
          className="shrink-0 px-2.5 font-letrero text-[19px] font-normal whitespace-nowrap min-[360px]:px-4 min-[360px]:text-[21px]"
        >
          {porValor ? "Productos" : "Solo el valor"}
        </BotonCartulina>
      </header>

      {porValor ? (
        <main className="min-h-0 flex-1 overflow-y-auto px-3.5 pt-1 pb-[clamp(8px,1.9vh,16px)] bajo:pb-2">
          <div className="mx-auto flex h-full max-w-md flex-col">
            <Calculadora valor={venta.valor} onTecla={tecla} bloqueado={bloqueado} />
          </div>
        </main>
      ) : (
        <main ref={refEstante} className="min-h-0 flex-1 overflow-y-auto">
          {productos.length > 0 && (
            <div className="px-3 py-1">
              <input
                type="search"
                aria-label="Buscar producto"
                placeholder="Buscar producto"
                value={busqueda}
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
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
              {repisas(visibles, puestos).map((fila, f) => (
                <Repisa key={fila[0].id} puestos={puestos}>
                  {fila.map((p, i) => (
                    <Producto
                      key={p.id}
                      id={p.id}
                      nombre={p.name}
                      precio={p.salePrice}
                      unidad={p.unit}
                      iconKey={p.iconKey}
                      cantidad={venta.carrito[p.id] ?? 0}
                      puesto={f * puestos + i}
                      bloqueado={bloqueado}
                      onAgregar={() => (sePesa(p.unit) ? setCambiando(p) : conCarrito((c) => agregar(c, p.id)))}
                      onQuitar={() => conCarrito((c) => (sePesa(p.unit) ? fijar(c, p.id, 0) : quitar(c, p.id)))}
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
                  <Link href="/productos" className="mx-auto mt-3 flex min-h-12 w-fit items-center px-4 underline underline-offset-4">
                    Mis productos
                  </Link>
                </div>
              )}
            </>
          )}
        </main>
      )}

      </div>

      <Zocalo className="ancho:h-full ancho:w-[min(360px,46%)] ancho:min-h-0 ancho:pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="hidden min-h-0 flex-1 overflow-y-auto ancho:block">
          {porValor ? (
            <p className="py-2 text-xl">Venta por valor</p>
          ) : (
            cuenta
          )}
        </div>
        <div role="status" aria-live="polite" className="flex flex-col gap-1 empty:hidden">
          {aviso && <p className="leading-tight">{aviso}</p>}
          {!pendiente && avisos.length > 0 && (
            <ul className="max-h-20 overflow-y-auto leading-tight">
              {avisos.map((a) => (
                <li key={a}>⚠ {a}</li>
              ))}
            </ul>
          )}
        </div>
        {pendiente ? (
          <>
            <div role="alert">
              <p className="font-letrero text-[28px] leading-none font-normal">
                {enviando ? "Guardando..." : "No sabemos si quedó guardada"}
              </p>
              <p className="mt-1 leading-tight">
                {enviando
                  ? `Venta de ${formatCOP(totalDelCuerpo(pendiente))} ${comoSePaga(pendiente, venta.fiadoA)}.`
                  : sinSesion
                    ? "Tu sesión terminó. Entra de nuevo y toca Reintentar."
                    : `Venta de ${formatCOP(totalDelCuerpo(pendiente))} ${comoSePaga(pendiente, venta.fiadoA)}. Revisa la señal y reintenta: no se anota dos veces.`}
              </p>
            </div>
            <BotonCartulina
              disabled={enviando}
              onKeyDown={sinRepetir}
              onClick={sinSesion ? goToLogin : () => void enviar(pendiente, true)}
              className="min-h-[66px] font-letrero text-[29px] font-normal"
            >
              {enviando ? "Guardando..." : sinSesion ? "Entrar" : "Reintentar"}
            </BotonCartulina>
          </>
        ) : valor.isZero() ? (
          <p className="py-4 text-center font-letrero text-[28px] leading-none font-normal">
            {porValor ? "Escribe cuánto es" : "Toca lo que se lleva"}
          </p>
        ) : (
          <>
            {porValor ? (
              <Son total={cobro.total} />
            ) : (
              <>
                <button
                  type="button"
                  aria-label={`Ver la cuenta. Son ${formatCOP(cobro.total)}`}
                  onClick={() => setVerCuenta(true)}
                  className="min-h-12 cursor-pointer text-white ancho:hidden"
                >
                  <Son total={cobro.total} verCuenta />
                </button>
                <div className="hidden ancho:block">
                  <Son total={cobro.total} />
                </div>
              </>
            )}
            {cobro.rounding.gt(0) && (
              <p className="-mt-1 text-right text-base leading-tight">
                Vale {formatCOP(valor)}; en efectivo se cobra {formatCOP(cobro.total)}
              </p>
            )}
            {demasiado ? (
              <p role="alert">El valor máximo es {formatCOP(MAX_AMOUNT)}</p>
            ) : (
              <BotonCartulina disabled={bloqueado} onClick={() => cobrar({ tipo: "efectivo" })} onKeyDown={sinRepetir} className="min-h-[clamp(52px,9vh,66px)] font-letrero text-[clamp(23px,7.4vw,29px)] font-normal">
                {cobro.rounding.gt(0) ? `Cobrar ${formatCOP(cobro.total)} en efectivo` : "Cobrar en efectivo"}
              </BotonCartulina>
            )}
            {!demasiado && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={bloqueado}
                  onClick={() => setVista("fiar")}
                  className="min-h-[clamp(48px,7.5vh,58px)] cursor-pointer font-letrero text-[27px] font-normal text-texto disabled:opacity-60"
                  style={PAPEL_DE_CUADERNO}
                >
                  Fiar
                </button>
                <BotonCartulina
                  color="rosa"
                  corte="chico"
                  disabled={bloqueado}
                  onClick={() => setVista("transferencia")}
                  className="min-h-[clamp(48px,7.5vh,58px)] min-w-0 font-letrero text-[clamp(19px,6vw,23px)] font-normal"
                >
                  Transferencia
                </BotonCartulina>
              </div>
            )}
          </>
        )}
      </Zocalo>

      {confirmar}

      {verCuenta && !cambiando && !conPrecio && !descontando && !bloqueado && !porValor && ls.length > 0 && (
        <BottomSheet tienda title="La cuenta" onClose={() => setVerCuenta(false)}>
          <div className="-mx-2 text-lg">{cuenta}</div>
          <div className="my-3">
            <Son total={cobro.total} />
          </div>
          <BotonCartulina data-foco contorno onClick={() => setVerCuenta(false)} className="min-h-16 w-full font-letrero text-2xl font-normal">
            Listo
          </BotonCartulina>
        </BottomSheet>
      )}
      {conPrecio && !bloqueado && (
        <MontoSheet
          titulo={`Precio de ${conPrecio.producto.name}`}
          ayuda={`Normal: ${formatCOP(conPrecio.producto.salePrice)} ${porUnidad(conPrecio.producto.unit)}. Solo cambia en esta venta.`}
          inicial={conPrecio.precio.toNumber()}
          revisar={(n) => ({
            sirve: n > 0,
            texto: n > 0 ? "" : "Escribe el precio",
            pregunta: bajaMucho(money(conPrecio.producto.salePrice), money(n))
              ? `Baja más del 30 %: de ${formatCOP(conPrecio.producto.salePrice)} a ${formatCOP(n)}. ¿Seguro?`
              : subeMucho(money(conPrecio.producto.salePrice), money(n))
                ? `Es más del doble: de ${formatCOP(conPrecio.producto.salePrice)} a ${formatCOP(n)}. ¿Seguro?`
                : undefined,
          })}
          onListo={(n) => ponerPrecio(conPrecio.producto, n)}
          onCerrar={() => setConPrecio(null)}
          deshacer={
            conPrecio.precio.equals(conPrecio.producto.salePrice)
              ? undefined
              : { texto: "Volver al precio normal", hacer: () => ponerPrecio(conPrecio.producto, null) }
          }
        />
      )}
      {descontando && !bloqueado && ls.length > 0 && (
        <MontoSheet
          titulo="Hacer descuento"
          ayuda={`La cuenta es ${formatCOP(subtotal)}. ¿Cuánto le rebajas?`}
          inicial={descuento}
          revisar={(n) => ({
            sirve: subtotal.gt(n),
            texto: subtotal.gt(n) ? `Queda en ${formatCOP(subtotal.minus(n))}` : "El descuento tiene que ser menor que la cuenta",
            pregunta: bajaMucho(subtotal, subtotal.minus(n)) ? `Rebajas más del 30 %: queda en ${formatCOP(subtotal.minus(n))}. ¿Seguro?` : undefined,
          })}
          onListo={(n) => {
            cambiar({ descuento: n || undefined });
            setDescontando(false);
          }}
          onCerrar={() => setDescontando(false)}
          deshacer={
            descuento > 0
              ? {
                  texto: "Quitar el descuento",
                  hacer: () => {
                    cambiar({ descuento: undefined });
                    setDescontando(false);
                  },
                }
              : undefined
          }
        />
      )}
      {cambiando &&
        (sePesa(cambiando.unit) ? (
          <PesoSheet producto={{ ...cambiando, unit: cambiando.unit }} cantidad={cuantoLleva} onListo={ponerCantidad} onCerrar={() => setCambiando(null)} />
        ) : (
          <CantidadSheet nombre={cambiando.name} cantidad={cuantoLleva} onListo={ponerCantidad} onCerrar={() => setCambiando(null)} />
        ))}
      {creando && (
        <NuevoProductoSheet
          clave={claveDeEnvio(storeId, userId, "producto")}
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
