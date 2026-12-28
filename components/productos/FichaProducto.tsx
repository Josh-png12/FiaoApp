"use client";

// Editar, archivar o recuperar un producto y ver sus entradas. Editar no cambia las ventas pasadas.
// Editar y archivar se pueden repetir sin daño, así que sin respuesta basta con volver a tocar.
import { useCallback, useEffect, useState } from "react";
import AnularSheet from "@/components/AnularSheet";
import BottomSheet from "@/components/BottomSheet";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import ElegirDibujo from "@/components/venta/ElegirDibujo";
import ElegirUnidad from "@/components/venta/ElegirUnidad";
import { apiSend, goToLogin, type ApiResult } from "@/lib/api-client";
import { preguntaPrecio } from "@/lib/cantidad";
import { ESPERA_MS } from "@/lib/envio";
import { cuandoFue } from "@/lib/historial";
import { formatCOP } from "@/lib/money";
import { cambiosDe, formularioDe } from "@/lib/producto-cambios";
import { cuanto, mensajeUnidad } from "@/lib/productos-texto";
import type { ProductDTO } from "@/lib/productos";
import type { StockEntryDTO } from "@/lib/stock";
import { productPatchSchema } from "@/lib/validators/product";

const CAMPO = "w-full rounded-[4px] border-2 border-texto bg-white p-3 text-lg text-texto";
const soloDigitos = (v: string) => v.replace(/\D/g, "").replace(/^0+/, "").slice(0, 8);

interface Props {
  producto: ProductDTO;
  /** Con texto: algo cambió y hay que volver a pedir la lista. */
  onCerrar: (cambio?: string) => void;
}

export default function FichaProducto({ producto, onCerrar }: Props) {
  const [inicial] = useState(() => formularioDe(producto));
  const [nombre, setNombre] = useState(inicial.nombre);
  const [precio, setPrecio] = useState(inicial.precio);
  const [unidad, setUnidad] = useState(inicial.unidad);
  const [dibujo, setDibujo] = useState(inicial.dibujo);
  const [costo, setCosto] = useState(inicial.costo);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [entradas, setEntradas] = useState<StockEntryDTO[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [falloEntradas, setFalloEntradas] = useState("");
  const [anulando, setAnulando] = useState<StockEntryDTO | null>(null);
  const [cambioEntradas, setCambioEntradas] = useState(false);

  const pedirEntradas = useCallback(
    async (despuesDe: string | null) => {
      setFalloEntradas("");
      const r = await apiSend<{ entries: StockEntryDTO[]; nextCursor: string | null }>(
        `/api/productos/${producto.id}/stock${despuesDe ? `?cursor=${encodeURIComponent(despuesDe)}` : ""}`,
        "GET",
        undefined,
        ESPERA_MS
      );
      if (!r.ok) {
        if (r.sessionEnded) return goToLogin();
        return setFalloEntradas(r.message);
      }
      setEntradas((antes) => (despuesDe ? [...(antes ?? []), ...r.data.entries] : r.data.entries));
      setCursor(r.data.nextCursor);
    },
    [producto.id]
  );
  useEffect(() => void pedirEntradas(null), [pedirEntradas]);

  async function guardar(patch: Record<string, unknown>, listo: string) {
    setEnviando(true);
    setError("");
    const r: ApiResult<{ warnings?: { message: string }[] }> = await apiSend(`/api/productos/${producto.id}`, "PATCH", patch, ESPERA_MS);
    if (r.ok) return onCerrar(r.data.warnings?.[0]?.message ?? listo);
    setEnviando(false);
    if (r.sessionEnded) return goToLogin();
    if (r.code === "UNIT_LOCKED") {
      setError(mensajeUnidad(producto.unit, unidad));
      setUnidad(producto.unit);
    } else {
      setError(r.status === 0 || r.status >= 500 ? "No sabemos si quedó guardado. Toca otra vez: no pasa nada si ya quedó." : r.message);
    }
  }

  function enviarFormulario(e: React.FormEvent) {
    e.preventDefault();
    const patch = cambiosDe(producto, { nombre, precio, unidad, dibujo, costo });
    if (Object.keys(patch).length === 0) return onCerrar(cambioEntradas ? "" : undefined);
    const revision = productPatchSchema.safeParse(patch);
    if (!revision.success) return setError(revision.error.issues[0].message);
    void guardar(patch, `Guardado: ${nombre.trim()}`);
  }

  const cerrar = () => onCerrar(cambioEntradas ? "" : undefined);

  if (anulando) {
    return (
      <AnularSheet
        titulo="¿Anular esta entrada?"
        pasos={[`Se quitan ${cuanto(producto.unit, Number(anulando.quantity))} de ${producto.name} del estante`]}
        ruta={`/api/stock/${anulando.id}/anular`}
        onCerrar={() => setAnulando(null)}
        onHecho={() => {
          setAnulando(null);
          setCambioEntradas(true);
          void pedirEntradas(null);
        }}
      />
    );
  }

  return (
    <BottomSheet tienda title={producto.name} onClose={cerrar} locked={enviando}>
      <form onSubmit={enviarFormulario} noValidate className="flex flex-col gap-4">
        <label className="block">
          <span className="mb-1 block">¿Cómo se llama?</span>
          <input className={CAMPO} value={nombre} maxLength={80} autoComplete="off" onChange={(e) => setNombre(e.target.value)} />
        </label>
        <div>
          <label htmlFor="precio-editado" className="mb-1 block">
            {preguntaPrecio(unidad)}
          </label>
          <input
            id="precio-editado"
            className={`${CAMPO} text-2xl font-extrabold`}
            inputMode="numeric"
            autoComplete="off"
            value={precio ? formatCOP(precio) : ""}
            onChange={(e) => setPrecio(soloDigitos(e.target.value))}
          />
          <ElegirUnidad
            unidad={unidad}
            onUnidad={(u) => {
              setUnidad(u);
              setError("");
            }}
          />
        </div>
        <label className="block">
          <span className="mb-1 block">¿A cómo te cuesta? (si quieres)</span>
          <input className={CAMPO} inputMode="numeric" autoComplete="off" value={costo ? formatCOP(costo) : ""} onChange={(e) => setCosto(soloDigitos(e.target.value))} />
        </label>
        <ElegirDibujo dibujo={dibujo} nombre={nombre} onDibujo={setDibujo} />
        <p role="alert" className={error ? "text-deuda" : "sr-only"}>
          {error}
        </p>
        <BotonCartulina type="submit" contorno disabled={enviando} className="min-h-16 w-full font-letrero text-2xl font-normal">
          {enviando ? "Guardando..." : "Guardar cambios"}
        </BotonCartulina>
      </form>

      <button
        type="button"
        disabled={enviando}
        onClick={() => guardar({ archived: producto.isActive }, producto.isActive ? `Archivado: ${producto.name}` : `Recuperado: ${producto.name}`)}
        className="mt-3 min-h-14 w-full cursor-pointer rounded-[4px] border-2 border-texto bg-white"
      >
        {producto.isActive ? "Archivar (ya no lo vendo)" : "Recuperar este producto"}
      </button>

      <h3 className="mt-6 mb-1 font-letrero text-2xl font-normal">Lo que ha llegado</h3>
      {falloEntradas && (
        <div role="alert">
          <p className="mb-2">{falloEntradas}</p>
          <button type="button" onClick={() => pedirEntradas(null)} className="min-h-12 rounded-md border-2 border-texto bg-white px-6">
            Reintentar
          </button>
        </div>
      )}
      {!entradas && !falloEntradas && <p role="status">Cargando...</p>}
      {entradas?.length === 0 && <p>Todavía no has anotado entradas.</p>}
      <ul>
        {entradas?.map((e) => (
          <li key={e.id} className="border-b-2 border-[#9DBDE6] py-2">
            <div className={`flex items-baseline justify-between gap-3 ${e.voided ? "line-through" : ""}`}>
              <span>{cuandoFue(e.at)}</span>
              <span>+{cuanto(producto.unit, Number(e.quantity))}</span>
            </div>
            {e.totalCost && <p className="text-base">Costó {formatCOP(e.totalCost)}</p>}
            {e.voided ? (
              <p className="text-base break-words">Anulada: {e.voidReason}</p>
            ) : (
              <button type="button" onClick={() => setAnulando(e)} className="mt-1 min-h-12 cursor-pointer rounded-[4px] border-2 border-deuda bg-white px-4 text-deuda">
                Anular
              </button>
            )}
          </li>
        ))}
      </ul>
      {cursor && (
        <button type="button" onClick={() => pedirEntradas(cursor)} className="mt-2 min-h-12 w-full rounded-[4px] border-2 border-texto bg-white">
          Ver más
        </button>
      )}
    </BottomSheet>
  );
}
