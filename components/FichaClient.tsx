"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BottomSheet from "@/components/BottomSheet";
import EditCustomerSheet from "@/components/EditCustomerSheet";
import MovementSheet, { resumenMovimiento, type CuerpoMovimiento } from "@/components/MovementSheet";
import { almacenDelNavegador } from "@/components/useEnvio";
import { claveDeEnvio, leerPendiente } from "@/lib/envio";
import VoidSheet from "@/components/VoidSheet";
import { apiSend, goToLogin } from "@/lib/api-client";
import { formatCOP, money } from "@/lib/money";
import type { MovementDTO } from "@/lib/fiados";

interface Props {
  customer: { id: string; name: string; phone: string | null; note: string | null; isActive: boolean; balance: string };
  initialItems: MovementDTO[];
  initialCursor: string | null;
  /** Rol de la SESIÓN DEL SERVIDOR. Solo esconde botones: la API igual responde 403. */
  isOwner: boolean;
  storeId: string;
  userId: string;
  /** Enlace de WhatsApp ya armado en el servidor (null si no hay celular o no hay deuda). */
  whatsappUrl: string | null;
}

type Sheet =
  | null
  | { type: "movement"; kind: "FIADO" | "ABONO" }
  | { type: "void"; kind: "FIADO" | "ABONO"; id: string; what: string }
  | { type: "edit" }
  | { type: "archive" };

const dateFmt = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short" });
const shortDate = (iso: string) => dateFmt.format(new Date(iso)).replace(".", "");

export default function FichaClient({ customer, initialItems, initialCursor, isOwner, storeId, userId, whatsappUrl }: Props) {
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [extra, setExtra] = useState<MovementDTO[]>([]);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  // Fiados o abonos que se enviaron y no tienen respuesta. Se revisan al abrir y al cerrar cada hoja.
  const [sinConfirmar, setSinConfirmar] = useState<{ kind: "FIADO" | "ABONO"; texto: string }[]>([]);
  useEffect(() => {
    setSinConfirmar(
      (["FIADO", "ABONO"] as const).flatMap((kind) => {
        const c = leerPendiente<CuerpoMovimiento>(almacenDelNavegador, claveDeEnvio(storeId, userId, kind === "FIADO" ? "fiado" : "abono", customer.id));
        return c ? [{ kind, texto: resumenMovimiento(kind, c) }] : [];
      })
    );
  }, [sheet, storeId, userId, customer.id]);

  // Cuando la ficha se vuelve a pedir al servidor (tras guardar o anular) se descartan las páginas extra.
  useEffect(() => {
    setExtra([]);
    setCursor(initialCursor);
  }, [initialItems, initialCursor]);

  const balance = money(customer.balance);
  const items = [...initialItems, ...extra];
  const close = () => setSheet(null);

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError("");
    const r = await apiSend<{ items: MovementDTO[]; nextCursor: string | null }>(
      `/api/clientes/${customer.id}/movimientos?cursor=${encodeURIComponent(cursor)}`,
      "GET"
    );
    setLoadingMore(false);
    if (r.ok) {
      setExtra((e) => [...e, ...r.data.items]);
      setCursor(r.data.nextCursor);
    } else {
      setMoreError(r.message);
      if (r.sessionEnded) setTimeout(goToLogin, 1800);
    }
  }

  return (
    <>
      {/* Saldo grande */}
      <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
        <p className="font-bold text-stone-500">{balance.gt(0) ? "Te debe" : "Al día"}</p>
        <p className={`text-5xl font-black ${balance.gt(0) ? "text-debt" : "text-brand"}`}>{formatCOP(balance)}</p>
        {customer.phone && <p className="mt-1 text-stone-600">📱 {customer.phone}</p>}
        {customer.note && <p className="mt-1 text-stone-600">{customer.note}</p>}
        {!customer.isActive && <p className="mt-2 font-bold text-stone-600">Cliente archivado</p>}
      </section>

      {sinConfirmar.map((p) => (
        <div key={p.kind} role="alert" className="mt-4 rounded-2xl border-4 border-amber-400 bg-amber-50 p-4">
          <p className="font-black">No sabemos si quedó guardado: {p.texto}</p>
          <button type="button" className="btn btn-primary mt-3" onClick={() => setSheet({ type: "movement", kind: p.kind })}>
            Revisar
          </button>
        </div>
      ))}

      {/* Acciones: fiar y abonar a un toque */}
      {customer.isActive && (
        <section className="mt-4 grid grid-cols-2 gap-3">
          <button type="button" className="btn btn-primary" onClick={() => setSheet({ type: "movement", kind: "FIADO" })}>
            Le fío
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setSheet({ type: "movement", kind: "ABONO" })}
            disabled={balance.lte(0)}
          >
            Abonó
          </button>
        </section>
      )}

      {whatsappUrl && (
        <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary mt-3">
          💬 Recordar por WhatsApp
        </a>
      )}

      {isOwner && (
        <section className="mt-3 grid grid-cols-2 gap-3">
          <button type="button" className="btn btn-secondary" onClick={() => setSheet({ type: "edit" })}>
            Editar
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setSheet({ type: "archive" })}>
            {customer.isActive ? "Archivar" : "Reactivar"}
          </button>
        </section>
      )}

      {/* Historial cronológico */}
      <h2 className="mt-8 mb-3 text-xl font-black">Historial</h2>
      {items.length === 0 ? (
        <div className="rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-stone-200">
          <p className="text-3xl">📒</p>
          <p className="mt-2 font-bold">Todavía no hay movimientos</p>
          <p className="mt-1 text-stone-500">Cuando le fíes algo o te abone, aparece aquí.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((m) => {
            const isFiado = m.kind === "FIADO";
            const label = isFiado ? "Le fié" : "Abonó";
            return (
              <li key={m.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
                <div className={`flex items-baseline justify-between gap-3 ${m.voided ? "text-stone-400 line-through" : ""}`}>
                  <div>
                    <p className="font-bold">{label}</p>
                    <p className="text-sm">{shortDate(m.at)}</p>
                  </div>
                  <p className={`text-xl font-black ${m.voided ? "" : isFiado ? "text-debt" : "text-brand"}`}>
                    {isFiado ? "" : "−"}
                    {formatCOP(m.amount)}
                  </p>
                </div>
                {m.note && <p className={`mt-1 text-stone-600 ${m.voided ? "line-through" : ""}`}>{m.note}</p>}
                {m.voided ? (
                  <p className="mt-1 font-bold text-stone-600">Anulado{m.voidReason ? `: ${m.voidReason}` : ""}</p>
                ) : (
                  <p className="mt-1 text-sm text-stone-500">Quedó debiendo {formatCOP(m.balanceAfter)}</p>
                )}
                {m.voidFromSale && !m.voided && (
                  <p className="mt-2 text-sm text-stone-600">Viene de una venta: se anula desde la venta, no desde aquí.</p>
                )}
                {isOwner && m.voidFromSale && (
                  <Link href={`/ventas/${m.id}`} className="mt-2 inline-flex min-h-12 items-center rounded-xl border-2 border-stone-300 px-4 font-bold">
                    Ver la venta
                  </Link>
                )}
                {isOwner && !m.voided && !m.voidFromSale && (
                  <button
                    type="button"
                    className="mt-2 min-h-12 rounded-xl border-2 border-stone-300 px-4 font-bold"
                    onClick={() =>
                      setSheet({
                        type: "void",
                        kind: m.kind,
                        id: m.id,
                        what: `${isFiado ? "el fiado" : "el abono"} de ${formatCOP(m.amount)}`,
                      })
                    }
                  >
                    Anular
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {cursor && (
        <button type="button" className="btn btn-secondary mt-4" onClick={loadMore} disabled={loadingMore}>
          {loadingMore ? "Cargando..." : "Ver más"}
        </button>
      )}
      {moreError && (
        <p role="alert" className="mt-2 text-center font-bold text-debt">
          {moreError}
        </p>
      )}

      {sheet?.type === "movement" && (
        <MovementSheet kind={sheet.kind} customer={customer} storeId={storeId} userId={userId} onClose={close} />
      )}
      {sheet?.type === "void" && <VoidSheet kind={sheet.kind} movementId={sheet.id} what={sheet.what} onClose={close} />}
      {sheet?.type === "edit" && <EditCustomerSheet customer={customer} onClose={close} />}
      {sheet?.type === "archive" && (
        <ArchiveSheet
          customerId={customer.id}
          name={customer.name}
          active={customer.isActive}
          balance={balance.toFixed(0)}
          onClose={close}
          onDone={() => {
            router.refresh();
            close();
          }}
        />
      )}
    </>
  );
}

function ArchiveSheet(props: {
  customerId: string;
  name: string;
  active: boolean;
  balance: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const owes = props.active && money(props.balance).gt(0);

  async function go() {
    setSending(true);
    setError("");
    const r = await apiSend(`/api/clientes/${props.customerId}`, "PATCH", { archived: props.active });
    if (r.ok) return props.onDone();
    setSending(false);
    setError(r.message);
    if (r.sessionEnded) setTimeout(goToLogin, 1800);
  }

  return (
    <BottomSheet title={props.active ? `¿Archivar a ${props.name}?` : `¿Reactivar a ${props.name}?`} onClose={props.onClose} locked={sending}>
      <p className="mb-4 text-lg">
        {props.active
          ? owes
            ? `Aún te debe ${formatCOP(props.balance)}. Solo puedes archivarlo cuando esté en $0.`
            : "Ya no sale en tu lista y no podrás fiarle ni anotarle abonos. Su historial se conserva."
          : "Vuelve a salir en tu lista y puedes fiarle de nuevo."}
      </p>
      <p role="alert" aria-live="assertive" className={error ? "mb-3 rounded-xl bg-red-50 p-3 text-center font-bold text-debt" : "sr-only"}>
        {error}
      </p>
      <div className="flex flex-col gap-3">
        <button type="button" className="btn btn-primary" disabled={owes || sending} onClick={go}>
          {sending ? "Un momento..." : props.active ? "Sí, archivar" : "Sí, reactivar"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={props.onClose} disabled={sending}>
          Cancelar
        </button>
      </div>
    </BottomSheet>
  );
}
