"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import BottomSheet from "@/components/BottomSheet";
import { apiSend, goToLogin } from "@/lib/api-client";
import { VOID_REASON_MAX, VOID_REASON_MIN } from "@/lib/validators/anulacion";

interface Props {
  kind: "FIADO" | "ABONO";
  movementId: string;
  /** Descripción corta para confirmar: "el fiado de $10.000". */
  what: string;
  onClose: () => void;
}

/** Anular con confirmación y motivo obligatorio. Solo se muestra al dueño; igual la API manda (403). */
export default function VoidSheet({ kind, movementId, what, onClose }: Props) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sessionEnded, setSessionEnded] = useState(false);

  useEffect(() => {
    if (!sessionEnded) return;
    const t = setTimeout(goToLogin, 1800);
    return () => clearTimeout(t);
  }, [sessionEnded]);

  const trimmed = reason.trim();
  const valid = trimmed.length >= VOID_REASON_MIN && trimmed.length <= VOID_REASON_MAX;

  async function confirm() {
    if (!valid || sending) return;
    setSending(true);
    setError("");
    const path = kind === "FIADO" ? `/api/fiados/${movementId}/anular` : `/api/abonos/${movementId}/anular`;
    const r = await apiSend(path, "POST", { reason: trimmed });
    if (r.ok) {
      router.refresh();
      onClose();
      return;
    }
    setSending(false);
    setError(r.message);
    if (r.sessionEnded) setSessionEnded(true);
  }

  return (
    <BottomSheet title="¿Anular este movimiento?" onClose={onClose} locked={sending}>
      <p className="mb-4 text-lg">
        Vas a anular <strong>{what}</strong>. No se borra: queda tachado en el historial.
      </p>
      <label className="block">
        <span className="mb-1 block font-bold">¿Por qué lo anulas? (obligatorio)</span>
        <textarea
          className="input-big min-h-24"
          maxLength={VOID_REASON_MAX}
          placeholder="Ej: me equivoqué de cliente"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setError("");
          }}
        />
      </label>
      <p role="alert" aria-live="assertive" className={error ? "mt-3 rounded-xl bg-red-50 p-3 text-center font-bold text-debt" : "sr-only"}>
        {error}
      </p>
      <div className="mt-5 flex flex-col gap-3">
        <button type="button" className="btn btn-danger" disabled={!valid || sending} onClick={confirm}>
          {sending ? "Anulando..." : "Sí, anular"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={sending}>
          No, volver
        </button>
      </div>
    </BottomSheet>
  );
}
