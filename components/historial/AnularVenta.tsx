"use client";

// "Anular venta" (solo dueño). La API igual responde 403 a quien no lo sea.
import { useRouter } from "next/navigation";
import { useState } from "react";
import AnularSheet from "@/components/AnularSheet";
import { queVaAPasar, type VuelveAlEstante } from "@/lib/anulacion-venta";
import { apiSend } from "@/lib/api-client";
import { ESPERA_MS } from "@/lib/envio";
import type { SaleDTO } from "@/lib/ventas";

export default function AnularVenta({ venta, onCambio }: { venta: SaleDTO; onCambio?: () => void }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [vuelven, setVuelven] = useState<VuelveAlEstante[] | null>(null);
  const [fallo, setFallo] = useState("");
  const [aviso, setAviso] = useState("");
  const ruta = `/api/ventas/${encodeURIComponent(venta.id)}/anular`;

  async function abrir() {
    setAbierta(true);
    setAviso("");
    setFallo("");
    setVuelven(null);
    const r = await apiSend<{ vuelven: VuelveAlEstante[] }>(ruta, "GET", undefined, ESPERA_MS);
    if (r.ok) setVuelven(r.data.vuelven);
    else setFallo(r.message);
  }

  return (
    <>
      <p role="status" className={aviso ? "mt-4 border-2 border-texto bg-white p-3" : "sr-only"}>
        {aviso}
      </p>
      {!venta.voided && (
        <button type="button" onClick={abrir} className="mt-5 min-h-14 w-full cursor-pointer rounded-[4px] border-2 border-deuda bg-white text-xl text-deuda">
          Anular venta
        </button>
      )}
      {abierta && (
        <AnularSheet
          titulo="¿Anular esta venta?"
          pasos={vuelven && queVaAPasar(venta, vuelven)}
          falloPasos={fallo}
          onReintentarPasos={abrir}
          ruta={ruta}
          ficha={venta.customer ? { href: `/fiados/${venta.customer.id}`, nombre: venta.customer.name } : undefined}
          onCerrar={() => setAbierta(false)}
          onHecho={(texto) => {
            setAbierta(false);
            setAviso(texto);
            if (onCambio) onCambio();
            else router.refresh();
          }}
        />
      )}
    </>
  );
}
