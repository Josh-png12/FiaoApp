"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SinRespuesta from "@/components/SinRespuesta";
import { useEnvio } from "@/components/useEnvio";
import { goToLogin } from "@/lib/api-client";
import { claveDeEnvio } from "@/lib/envio";
import { uuidv4 } from "@/lib/uuid";
import { customerCreateSchema } from "@/lib/validators/customer";

export interface CuerpoCliente {
  clientId: string;
  name: string;
  phone?: string;
  note?: string;
}

export default function NuevoClienteForm({ storeId, userId }: { storeId: string; userId: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sessionEnded, setSessionEnded] = useState(false);
  const { pendiente, enviando, sinSesion, enviar } = useEnvio<CuerpoCliente, { customer: { id: string } }>(
    claveDeEnvio(storeId, userId, "cliente"),
    "/api/clientes",
    trae
  );

  useEffect(() => {
    if (!sessionEnded) return;
    const t = setTimeout(goToLogin, 1800);
    return () => clearTimeout(t);
  }, [sessionEnded]);

  async function mandar(cuerpo: CuerpoCliente, reintento: boolean) {
    setError("");
    const { que, cuerpo: enviado, r } = await enviar(cuerpo, reintento);
    if (que === "guardada" && r?.ok) {
      router.push(`/fiados/${r.data.customer.id}`);
      router.refresh();
    } else if (que === "rechazada" && r && !r.ok) {
      setName(enviado.name);
      setPhone(enviado.phone ?? "");
      setNote(enviado.note ?? "");
      setError(r.message);
    } else if (que === "sesion" && !reintento && r && !r.ok) {
      setError(r.message);
      setSessionEnded(true);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cuerpo = { clientId: uuidv4(), name, phone: phone.trim() || undefined, note: note.trim() || undefined };
    const revision = customerCreateSchema.safeParse(cuerpo);
    if (!revision.success) return setError(revision.error.issues[0].message);
    void mandar(cuerpo, false);
  }

  if (pendiente) {
    return (
      <SinRespuesta que={`Cliente nuevo: ${pendiente.name}`} enviando={enviando} sinSesion={sinSesion} onReintentar={() => void mandar(pendiente, true)} />
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <label className="block">
        <span className="mb-1 block font-bold">Nombre</span>
        <input className="input-big" placeholder="Doña Rosa" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" />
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

      <button className="btn btn-primary" disabled={enviando}>
        Guardar cliente
      </button>
    </form>
  );
}

const trae = (d: { customer?: unknown }) => !!d?.customer;
