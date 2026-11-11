"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import BottomSheet from "@/components/BottomSheet";
import { apiSend, goToLogin } from "@/lib/api-client";

interface Props {
  customer: { id: string; name: string; phone: string | null; note: string | null };
  onClose: () => void;
}

/** Editar datos del cliente (solo dueño; la API igual valida el rol). */
export default function EditCustomerSheet({ customer, onClose }: Props) {
  const router = useRouter();
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone ?? "");
  const [note, setNote] = useState(customer.note ?? "");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sessionEnded, setSessionEnded] = useState(false);

  useEffect(() => {
    if (!sessionEnded) return;
    const t = setTimeout(goToLogin, 1800);
    return () => clearTimeout(t);
  }, [sessionEnded]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError("");
    const r = await apiSend(`/api/clientes/${customer.id}`, "PATCH", { name, phone: phone.trim() || null, note: note.trim() || null });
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
    <BottomSheet title="Editar cliente" onClose={onClose} locked={sending}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <label className="block">
          <span className="mb-1 block font-bold">Nombre</span>
          <input className="input-big" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} />
        </label>
        <label className="block">
          <span className="mb-1 block font-bold">Celular (opcional)</span>
          <input className="input-big" type="tel" inputMode="numeric" autoComplete="off" placeholder="300 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block font-bold">Nota (opcional)</span>
          <input className="input-big" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <p role="alert" aria-live="assertive" className={error ? "rounded-xl bg-red-50 p-3 text-center font-bold text-debt" : "sr-only"}>
          {error}
        </p>
        <button className="btn btn-primary" disabled={sending}>
          {sending ? "Guardando..." : "Guardar"}
        </button>
      </form>
    </BottomSheet>
  );
}
