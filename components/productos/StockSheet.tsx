"use client";

// "Agregar stock". Sin respuesta, los datos se bloquean y solo se reintenta lo mismo (lib/envio.ts).
import { useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import SinRespuesta from "@/components/SinRespuesta";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import { useEnvio } from "@/components/useEnvio";
import { goToLogin } from "@/lib/api-client";
import { formatCOP } from "@/lib/money";
import { cuanto, preguntaStock, textoExistencias } from "@/lib/productos-texto";
import type { ProductDTO } from "@/lib/productos";
import { uuidv4 } from "@/lib/uuid";
import { stockEntrySchema } from "@/lib/validators/product";

interface Cuerpo {
  clientId: string;
  quantity: string;
  totalCost?: string;
}
interface Respuesta {
  entry: { quantity: string };
  stock: string | null;
}
const trae = (d: Respuesta) => !!d?.entry;

interface Props {
  producto: ProductDTO;
  clave: string;
  onGuardado: (aviso: string) => void;
  onCerrar: () => void;
}

export default function StockSheet({ producto, clave, onGuardado, onCerrar }: Props) {
  const { pendiente, enviando, sinSesion, enviar } = useEnvio<Cuerpo, Respuesta>(clave, `/api/productos/${producto.id}/stock`, trae);
  const [cantidad, setCantidad] = useState("");
  const [costo, setCosto] = useState("");
  const [error, setError] = useState("");
  const porUnidades = producto.unit === "UNIDAD";
  const titulo = `Stock de ${producto.name}`;

  async function mandar(cuerpo: Cuerpo, reintento: boolean) {
    setError("");
    const { que, cuerpo: enviado, r } = await enviar(cuerpo, reintento);
    if (que === "guardada" && r?.ok) {
      // Se dice lo que quedó guardado en el servidor, no lo escrito.
      const queda = r.data.stock === null ? "" : `. ${textoExistencias(r.data.stock, producto.unit)}`;
      onGuardado(`Anotado: ${cuanto(producto.unit, Number(r.data.entry.quantity))} de ${producto.name}${queda}`);
    } else if (que === "rechazada" && r && !r.ok) {
      setCantidad(enviado.quantity);
      setCosto(enviado.totalCost ?? "");
      setError(r.message);
    } else if (que === "sesion" && !reintento) {
      goToLogin();
    }
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    const cuerpo: Cuerpo = {
      clientId: uuidv4(),
      quantity: cantidad.replace(",", ".").replace(/\.$/, ""),
      ...(costo ? { totalCost: costo } : {}),
    };
    const revision = stockEntrySchema.safeParse(cuerpo);
    if (!revision.success) return setError(revision.error.issues[0].message);
    void mandar(cuerpo, false);
  }

  return (
    <BottomSheet tienda title={titulo} onClose={onCerrar} locked={enviando}>
      {pendiente ? (
        <SinRespuesta
          tienda
          que={`Llegaron ${cuanto(producto.unit, Number(pendiente.quantity))} de ${producto.name}${pendiente.totalCost ? `, costaron ${formatCOP(pendiente.totalCost)}` : ""}`}
          enviando={enviando}
          sinSesion={sinSesion}
          onReintentar={() => void mandar(pendiente, true)}
        />
      ) : (
        <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
          <label className="block">
            <span className="mb-1 block">
              {preguntaStock(producto.stock)}
              {!porUnidades && (producto.unit === "LIBRA" ? " (en libras)" : " (en kilos)")}
            </span>
            <input
              className="w-full rounded-[4px] border-2 border-texto bg-white p-3 text-2xl text-texto"
              inputMode={porUnidades ? "numeric" : "decimal"}
              autoComplete="off"
              maxLength={10}
              value={cantidad}
              onChange={(e) => setCantidad(porUnidades ? e.target.value.replace(/\D/g, "") : e.target.value.replace(/[^\d.,]/g, ""))}
            />
          </label>
          <label className="block">
            <span className="mb-1 block">¿Cuánto te costó todo? (si quieres)</span>
            <input
              className="w-full rounded-[4px] border-2 border-texto bg-white p-3 text-lg text-texto"
              inputMode="numeric"
              autoComplete="off"
              value={costo ? formatCOP(costo) : ""}
              onChange={(e) => setCosto(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 8))}
            />
          </label>
          <p role="alert" className={error ? "text-deuda" : "sr-only"}>
            {error}
          </p>
          <BotonCartulina type="submit" contorno disabled={enviando} className="min-h-16 w-full font-letrero text-2xl font-normal">
            Anotar
          </BotonCartulina>
        </form>
      )}
    </BottomSheet>
  );
}
