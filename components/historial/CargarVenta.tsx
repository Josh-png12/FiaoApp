"use client";

// Trae una venta para el panel de la derecha, con sus estados de carga y error.
import { useCallback, useEffect, useState } from "react";
import { apiSend, goToLogin } from "@/lib/api-client";
import { ESPERA_MS } from "@/lib/envio";
import type { SaleDTO } from "@/lib/ventas";
import AnularVenta from "./AnularVenta";
import DetalleVenta from "./DetalleVenta";

export default function CargarVenta({ id, puedeAnular, onAnulada }: { id: string; puedeAnular: boolean; onAnulada: () => void }) {
  const [venta, setVenta] = useState<SaleDTO | null>(null);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    setError("");
    const r = await apiSend<{ sale: SaleDTO }>(`/api/ventas/${encodeURIComponent(id)}`, "GET", undefined, ESPERA_MS);
    if (r.ok) setVenta(r.data.sale);
    else if (r.sessionEnded) goToLogin();
    else setError(r.message);
  }, [id]);

  useEffect(() => void cargar(), [cargar]);

  if (error) {
    return (
      <div role="alert" className="py-6 text-center">
        <p className="mb-3">{error}</p>
        <button type="button" onClick={cargar} className="min-h-12 rounded-md border-2 border-texto bg-white px-6">
          Reintentar
        </button>
      </div>
    );
  }
  if (!venta) return <p role="status">Cargando la venta...</p>;
  return (
    <DetalleVenta venta={venta}>
      {puedeAnular && (
        <AnularVenta
          venta={venta}
          onCambio={() => {
            onAnulada();
            void cargar();
          }}
        />
      )}
    </DetalleVenta>
  );
}
