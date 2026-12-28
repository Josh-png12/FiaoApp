"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import BottomSheet from "@/components/BottomSheet";
import AmountInput from "@/components/AmountInput";
import SinRespuesta from "@/components/SinRespuesta";
import { useEnvio } from "@/components/useEnvio";
import ElegirCanal from "@/components/venta/ElegirCanal";
import { goToLogin } from "@/lib/api-client";
import { metodoAbono, nombreCanal, type Medio } from "@/lib/cobro";
import { claveDeEnvio } from "@/lib/envio";
import { SOFT_CONFIRM_AMOUNT, formatCOP, money } from "@/lib/money";
import { uuidv4 } from "@/lib/uuid";
import { validateAmountString } from "@/lib/validators/amount";
import type { TransferMethod } from "@/lib/venta-calculo";

interface Props {
  kind: "FIADO" | "ABONO";
  customer: { id: string; name: string; balance: string };
  storeId: string;
  userId: string;
  onClose: () => void;
}

/** Lo que se envía a /api/fiados o /api/abonos. */
export interface CuerpoMovimiento {
  clientId: string;
  customerId: string;
  amount: string;
  note?: string;
  method?: "CASH" | TransferMethod;
}

interface Respuesta {
  movement: { amount: string };
  balance: string;
}
const trae = (d: Respuesta) => !!d?.movement;

/** "Abono de $5.000 por Nequi" / "Fiado de $5.000". */
export const resumenMovimiento = (kind: Props["kind"], c: CuerpoMovimiento) =>
  `${kind === "FIADO" ? "Fiado" : "Abono"} de ${formatCOP(c.amount)}${c.method && c.method !== "CASH" ? ` por ${nombreCanal(c.method)}` : ""}`;

/**
 * Hoja de "Le fío" y "Abonó". Fiado y abono en 3 toques desde la ficha: abrir la hoja, tocar un atajo de monto y
 * "Guardar". Si el monto es grande pide UNA confirmación más. Si no llega respuesta, los datos se bloquean y solo se
 * puede reintentar (lib/envio.ts). Al confirmar se muestra lo que dice el servidor.
 */
export default function MovementSheet({ kind, customer, storeId, userId, onClose }: Props) {
  const router = useRouter();
  const isFiado = kind === "FIADO";
  const [digits, setDigits] = useState("");
  const [note, setNote] = useState("");
  const [medio, setMedio] = useState<Medio>("efectivo");
  const [confirmBig, setConfirmBig] = useState(false);
  const [error, setError] = useState("");
  const [guardado, setGuardado] = useState<Respuesta | null>(null);
  const { pendiente, enviando, sinSesion, enviar } = useEnvio<CuerpoMovimiento, Respuesta>(
    claveDeEnvio(storeId, userId, isFiado ? "fiado" : "abono", customer.id),
    isFiado ? "/api/fiados" : "/api/abonos",
    trae
  );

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
  const canSave = !!amount && !fieldError && !enviando && !faltaCanal;

  async function mandar(cuerpo: CuerpoMovimiento, reintento: boolean) {
    setError("");
    const { que, cuerpo: enviado, r } = await enviar(cuerpo, reintento);
    if (que === "guardada" && r?.ok) {
      setGuardado(r.data);
      router.refresh();
    } else if (que === "rechazada" && r && !r.ok) {
      // No quedó: vuelve el formulario con lo que se había escrito, para corregirlo.
      setDigits(enviado.amount);
      setNote(enviado.note ?? "");
      setMedio(!enviado.method || enviado.method === "CASH" ? "efectivo" : enviado.method);
      setConfirmBig(false);
      setError(r.message);
      router.refresh();
    } else if (que === "sesion" && !reintento) {
      setError("Tu sesión terminó. Entra de nuevo");
      setTimeout(goToLogin, 1800);
    }
  }

  function save() {
    if (!canSave || !amount) return;
    if (isBig && !confirmBig) {
      setConfirmBig(true);
      return;
    }
    void mandar(
      {
        clientId: uuidv4(),
        customerId: customer.id,
        amount: amount.toFixed(0),
        note: note.trim() || undefined,
        ...(isFiado || !metodo ? {} : { method: metodo }),
      },
      false
    );
  }

  const title = isFiado ? `Le fío a ${nombre}` : `${nombre} abonó`;

  if (guardado) {
    return (
      <BottomSheet title={title} onClose={onClose}>
        <div role="status" className="rounded-2xl bg-stone-100 p-4 text-center">
          <p className="text-lg font-bold">Quedó guardado</p>
          <p className="text-4xl font-black">{formatCOP(guardado.movement.amount)}</p>
          <p className="mt-1 text-lg">
            {nombre} {money(guardado.balance).gt(0) ? `te debe ${formatCOP(guardado.balance)}` : "quedó al día"}
          </p>
        </div>
        <button type="button" className="btn btn-primary mt-5" onClick={onClose}>
          Listo
        </button>
      </BottomSheet>
    );
  }

  if (pendiente) {
    return (
      <BottomSheet title={title} onClose={onClose} locked={enviando}>
        <SinRespuesta
          que={resumenMovimiento(kind, pendiente)}
          enviando={enviando}
          sinSesion={sinSesion}
          onReintentar={() => void mandar(pendiente, true)}
        />
      </BottomSheet>
    );
  }

  return (
    <BottomSheet title={title} onClose={onClose}>
      <p className="mb-4 text-stone-600">{balance.gt(0) ? `Hoy te debe ${formatCOP(balance)}` : "Hoy no te debe nada"}</p>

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
          {confirmBig ? "Sí, estoy seguro" : "Guardar"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancelar
        </button>
      </div>
    </BottomSheet>
  );
}
