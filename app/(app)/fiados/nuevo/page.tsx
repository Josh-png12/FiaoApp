"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiSend, goToLogin } from "@/lib/api-client";
import { uuidv4 } from "@/lib/uuid";

export default function NuevoClientePage() {
  const router = useRouter();
  const clientId = useRef(uuidv4()); // se reutiliza en los reintentos: no se duplica el cliente
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sessionEnded, setSessionEnded] = useState(false);

  useEffect(() => {
    if (!sessionEnded) return;
    const t = setTimeout(goToLogin, 1800);
    return () => clearTimeout(t);
  }, [sessionEnded]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setError("");
    setSending(true);
    const r = await apiSend<{ customer: { id: string } }>("/api/clientes", "POST", {
      name,
      phone: phone.trim() || undefined,
      note: note.trim() || undefined,
      clientId: clientId.current,
    });
    if (r.ok) {
      router.push(`/fiados/${r.data.customer.id}`);
      router.refresh();
      return;
    }
    setSending(false);
    setError(r.message);
    if (r.sessionEnded) setSessionEnded(true);
  }

  return (
    <main className="px-5 pt-6">
      <Link href="/fiados" className="mb-3 inline-flex min-h-12 items-center font-bold text-brand underline">
        ← Volver a fiados
      </Link>
      <h1 className="mb-1 text-3xl font-black">Nuevo cliente</h1>
      <p className="mb-6 text-stone-500">Solo el nombre es obligatorio.</p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="block">
          <span className="mb-1 block font-bold">Nombre</span>
          <input
            className="input-big"
            placeholder="Doña Rosa"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
            maxLength={80}
            autoComplete="off"
          />
        </label>

        <label className="block">
          <span className="mb-1 block font-bold">Celular (opcional)</span>
          <input
            className="input-big"
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            placeholder="300 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <span className="mt-1 block text-sm text-stone-500">Con el celular le puedes mandar un recordatorio por WhatsApp.</span>
        </label>

        <label className="block">
          <span className="mb-1 block font-bold">Nota (opcional)</span>
          <input className="input-big" maxLength={200} placeholder="Vive al lado de la iglesia" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        <p role="alert" aria-live="assertive" className={error ? "rounded-xl bg-red-50 p-3 text-center font-bold text-debt" : "sr-only"}>
          {error}
        </p>

        <button className="btn btn-primary" disabled={sending}>
          {sending ? "Guardando..." : "Guardar cliente"}
        </button>
      </form>
    </main>
  );
}
