"use client";

// Anular una venta o una entrada de inventario: primero dice qué va a pasar, pide el motivo y confirma.
// Anular dos veces no hace daño (la API responde ALREADY_VOIDED), así que sin respuesta basta con reintentar.
import Link from "next/link";
import { useRef, useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import { apiSend, goToLogin } from "@/lib/api-client";
import { ESPERA_MS } from "@/lib/envio";
import { VOID_REASON_MAX, VOID_REASON_MIN } from "@/lib/validators/anulacion";

interface Props {
  titulo: string;
  /** null = todavía no se sabe; no se puede confirmar. */
  pasos: string[] | null;
  falloPasos?: string;
  onReintentarPasos?: () => void;
  ruta: string;
  /** A dónde ir si primero hay que anular un abono. */
  ficha?: { href: string; nombre: string };
  onHecho: (aviso: string) => void;
  onCerrar: () => void;
}

export default function AnularSheet({ titulo, pasos, falloPasos, onReintentarPasos, ruta, ficha, onHecho, onCerrar }: Props) {
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [bloqueada, setBloqueada] = useState(false);
  const enCurso = useRef(false);
  const vale = motivo.trim().length >= VOID_REASON_MIN;

  async function anular() {
    if (enCurso.current || !vale || !pasos) return;
    enCurso.current = true;
    setEnviando(true);
    setError("");
    const r = await apiSend(ruta, "POST", { reason: motivo.trim() }, ESPERA_MS);
    if (r.ok) return onHecho("Quedó anulada.");
    if (r.code === "ALREADY_VOIDED") return onHecho("Ya estaba anulada.");
    enCurso.current = false;
    setEnviando(false);
    if (r.sessionEnded) return goToLogin();
    if (r.code === "WOULD_GO_NEGATIVE") return setBloqueada(true);
    setError(r.status === 0 || r.status >= 500 ? "No sabemos si quedó anulada. Toca otra vez: no pasa nada si ya quedó." : r.message);
  }

  if (bloqueada && ficha) {
    return (
      <BottomSheet tienda title="Primero hay que anular el abono" onClose={onCerrar}>
        <p className="mb-4">
          {ficha.nombre} ya abonó parte de esta plata. Si anulas la venta, quedarías debiéndole. Anula primero ese abono en su ficha y vuelve.
        </p>
        <Link data-foco href={ficha.href} className="flex min-h-14 items-center justify-center border-2 border-texto bg-accion px-4 text-center font-letrero text-2xl font-normal">
          Ir a la ficha de {ficha.nombre}
        </Link>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet tienda title={titulo} onClose={onCerrar} locked={enviando}>
      {!pasos && !falloPasos && <p role="status">Revisando...</p>}
      {falloPasos && (
        <div role="alert" className="mb-3">
          <p className="mb-2">{falloPasos}</p>
          <button type="button" onClick={onReintentarPasos} className="min-h-12 rounded-md border-2 border-texto bg-white px-6">
            Reintentar
          </button>
        </div>
      )}
      {pasos && (
        <>
          {pasos.length > 0 && (
            <ul className="mb-4 border-2 border-texto bg-white p-3">
              {pasos.map((p) => (
                <li key={p} className="py-1 break-words">
                  • {p}
                </li>
              ))}
            </ul>
          )}
          <label className="block">
            <span className="mb-1 block">¿Por qué la anulas?</span>
            <textarea
              className="min-h-24 w-full rounded-[4px] border-2 border-texto bg-white p-3 text-lg text-texto"
              maxLength={VOID_REASON_MAX}
              placeholder="Ej: me equivoqué"
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                setError("");
              }}
            />
          </label>
          <p role="alert" className={error ? "mt-2 text-deuda" : "sr-only"}>
            {error}
          </p>
          <BotonCartulina contorno disabled={!vale || enviando} onClick={anular} className="mt-4 min-h-16 w-full font-letrero text-2xl font-normal">
            {enviando ? "Anulando..." : "Sí, anular"}
          </BotonCartulina>
          <BotonCartulina color="blanco" contorno corte="chico" disabled={enviando} onClick={onCerrar} className="mt-3 min-h-14 w-full text-xl">
            No, volver
          </BotonCartulina>
        </>
      )}
    </BottomSheet>
  );
}
