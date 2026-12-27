"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import BottomSheet from "@/components/BottomSheet";
import AmountInput from "@/components/AmountInput";
import ElegirCanal from "@/components/venta/ElegirCanal";
import { apiSend, goToLogin } from "@/lib/api-client";
import { metodoAbono, nombreCanal, type Medio } from "@/lib/cobro";
import { SOFT_CONFIRM_AMOUNT, formatCOP, money } from "@/lib/money";
import { uuidv4 } from "@/lib/uuid";
import { validateAmountString } from "@/lib/validators/amount";

interface Props {
  kind: "FIADO" | "ABONO";
  customer: { id: string; name: string; balance: string };
  onClose: () => void;
}

/**
 * Hoja de "Le fío" y "Abonó". Fiado y abono en 3 toques desde la ficha: abrir la hoja, tocar un atajo de monto y
 * "Guardar" (el resumen se ve ya mismo, sin pasos extra). Si el monto es grande pide UNA confirmación más.
 * El clientId se genera UNA vez por formulario y se reutiliza en los reintentos (el servidor no duplica).
 */
export default function MovementSheet({ kind, customer, onClose }: Props) {
  const router = useRouter();
  const isFiado = kind === "FIADO";
  const clientId = useRef(uuidv4());
  const [digits, setDigits] = useState("");
  const [note, setNote] = useState("");
  const [medio, setMedio] = useState<Medio>("efectivo");
  const [confirmBig, setConfirmBig] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sessionEnded, setSessionEnded] = useState(false);

  useEffect(() => {
    if (!sessionEnded) return;
    const t = setTimeout(goToLogin, 1800);
    return () => clearTimeout(t);
  }, [sessionEnded]);

  const balance = money(customer.balance);
  const check = digits ? validateAmountString(digits) : null;
  const amount = check?.ok ? check.value : null;
  const exceeds = !isFiado && amount !== null && amount.gt(balance);
  const isBig = amount !== null && amount.gte(SOFT_CONFIRM_AMOUNT);

  let fieldError = "";
  if (check && !check.ok) fieldError = check.message;
  else if (exceeds) fieldError = balance.gt(0) ? `Este cliente solo te debe ${formatCOP(balance)}` : "Este cliente no te debe nada";

  const nombre = customer.name;
  const metodo = metodoAbono(medio);
  const summary = amount
    ? isFiado
      ? `Le vas a fiar ${formatCOP(amount)} a ${nombre}. Te deberá ${formatCOP(balance.plus(amount))}`
      : `${nombre} te abona ${formatCOP(amount)}${metodo === "CASH" ? " en efectivo" : metodo ? ` por ${nombreCanal(metodo)}` : ""}. Quedará debiendo ${formatCOP(balance.minus(amount))}`
    : "";

  const faltaCanal = !isFiado && metodo === null;
  const canSave = !!amount && !fieldError && !sending && !faltaCanal;

  async function save() {
    if (!canSave || !amount) return;
    if (isBig && !confirmBig) {
      setConfirmBig(true);
      return;
    }
    setSending(true);
    setError("");
    const r = await apiSend(isFiado ? "/api/fiados" : "/api/abonos", "POST", {
      customerId: customer.id,
      amount: amount.toFixed(0),
      note: note.trim() || undefined,
      ...(isFiado ? {} : { method: metodo }),
      clientId: clientId.current,
    });
    if (r.ok) {
      router.refresh();
      onClose();
      return;
    }
    setSending(false);
    setConfirmBig(false);
    setError(r.message);
    if (r.sessionEnded) setSessionEnded(true);
  }

  return (
    <BottomSheet title={isFiado ? `Le fío a ${nombre}` : `${nombre} abonó`} onClose={onClose} locked={sending}>
      <p className="mb-4 text-stone-600">
        {balance.gt(0) ? `Hoy te debe ${formatCOP(balance)}` : "Hoy no te debe nada"}
      </p>

      <AmountInput
        id={`monto-${kind}`}
        label={isFiado ? "¿Cuánto le fías?" : "¿Cuánto abonó?"}
        value={digits}
        onChange={(d) => {
          setDigits(d);
          setConfirmBig(false);
          setError("");
        }}
        error={fieldError}
        extraShortcut={!isFiado && balance.gt(0) ? { label: `Todo lo que debe (${formatCOP(balance)})`, digits: balance.toFixed(0) } : undefined}
      />

      {!isFiado && (
        <div className="mt-4">
          <p className="mb-1 font-bold">¿Cómo te pagó?</p>
          <ElegirCanal
            medio={medio}
            onMedio={(m) => {
              setMedio(m);
              setError("");
            }}
          />
          {faltaCanal && (
            <p role="status" className="mt-2 font-bold">
              Toca Nequi, Daviplata o Banco
            </p>
          )}
        </div>
      )}

      <label className="mt-4 block">
        <span className="mb-1 block font-bold">Nota (opcional)</span>
        <input
          className="input-big"
          maxLength={200}
          placeholder={isFiado ? "Ej: pan y leche" : "Ej: el resto el viernes"}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>

      {summary && (
        <p className="mt-4 rounded-2xl bg-stone-100 p-4 text-lg font-bold" aria-live="polite">
          {summary}
        </p>
      )}

      {confirmBig && (
        <p role="alert" className="mt-3 rounded-2xl bg-amber-100 p-4 text-lg font-bold">
          ¿Seguro? Es una suma grande
        </p>
      )}

      <p role="alert" aria-live="assertive" className={error ? "mt-3 rounded-xl bg-red-50 p-3 text-center font-bold text-debt" : "sr-only"}>
        {error}
      </p>

      <div className="mt-5 flex flex-col gap-3">
        <button type="button" className="btn btn-primary" disabled={!canSave} onClick={save}>
          {sending ? "Guardando..." : confirmBig ? "Sí, estoy seguro" : "Guardar"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={sending}>
          Cancelar
        </button>
      </div>
    </BottomSheet>
  );
}
