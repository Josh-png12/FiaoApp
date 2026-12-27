"use client";

// Crear un producto sin salir de la venta. Por ahora solo por unidad. Solo el dueño llega aquí (la API lo verifica).
import { useRef, useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import { DIBUJOS, DibujoProducto } from "@/components/tienda/dibujos";
import { apiSend, goToLogin } from "@/lib/api-client";
import type { ProductoVenta } from "@/lib/carrito";
import { formatCOP } from "@/lib/money";
import { uuidv4 } from "@/lib/uuid";
import { productCreateSchema } from "@/lib/validators/product";

interface Creado {
  product: ProductoVenta;
  warnings: { message: string }[];
}

const soloDigitos = (v: string, max: number) => v.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, max);

const NOMBRES: Record<string, string> = {
  huevo: "Huevo",
  gaseosa: "Gaseosa",
  pan: "Pan",
  arroz: "Arroz",
  leche: "Leche",
  paquete: "Paquete",
  panela: "Panela",
  cafe: "Café",
  jabon: "Jabón",
};

export default function NuevoProductoSheet({ onCreado, onCerrar }: { onCreado: (r: Creado) => void; onCerrar: () => void }) {
  // El mismo identificador en los reintentos: si el primer envío sí llegó, no se duplica.
  const clientId = useRef(uuidv4());
  const [nombre, setNombre] = useState("");
  const [precio, setPrecio] = useState("");
  const [dibujo, setDibujo] = useState<string | null>(null);
  const [cuantos, setCuantos] = useState("");
  const [costo, setCosto] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const cuerpo = {
      clientId: clientId.current,
      name: nombre,
      salePrice: precio,
      unit: "UNIDAD",
      iconKey: dibujo,
      ...(costo ? { unitCost: costo } : {}),
      ...(cuantos ? { initialStock: cuantos } : {}),
    };
    const revision = productCreateSchema.safeParse(cuerpo);
    if (!revision.success) {
      setError(revision.error.issues[0].message);
      return;
    }
    setError("");
    setEnviando(true);
    const r = await apiSend<Creado>("/api/productos", "POST", cuerpo);
    if (r.ok && r.data?.product) {
      const { id, name, salePrice, iconKey, stock } = r.data.product;
      onCreado({ product: { id, name, salePrice, iconKey, stock }, warnings: r.data.warnings ?? [] });
      return;
    }
    setEnviando(false);
    if (!r.ok && r.sessionEnded) goToLogin();
    else setError(r.ok ? "Algo salió mal. Intenta de nuevo." : r.message);
  }

  return (
    <BottomSheet title="Nuevo producto" onClose={onCerrar} locked={enviando}>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-4 text-texto">
        <label className="block">
          <span className="mb-1 block font-bold">¿Cómo se llama?</span>
          <input className="input-big" value={nombre} maxLength={80} autoComplete="off" onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block font-bold">¿A cómo lo vendes?</span>
          <input
            className="input-big text-2xl font-black"
            inputMode="numeric"
            placeholder="$0"
            autoComplete="off"
            value={precio ? formatCOP(precio) : ""}
            onChange={(e) => setPrecio(soloDigitos(e.target.value, 8))}
          />
        </label>
        <fieldset>
          <legend className="mb-1 font-bold">Su dibujo</legend>
          <div className="grid grid-cols-4 gap-2">
            {[null, ...Object.keys(DIBUJOS)].map((clave) => (
              <button
                key={clave ?? "ninguno"}
                type="button"
                aria-pressed={dibujo === clave}
                aria-label={clave ? (NOMBRES[clave] ?? clave) : "Sin dibujo"}
                onClick={() => setDibujo(clave)}
                className={`flex min-h-16 items-center justify-center rounded-lg border-2 ${
                  dibujo === clave ? "border-texto bg-accion" : "border-stone-300 bg-pared"
                }`}
              >
                <DibujoProducto iconKey={clave} nombre="" size={52} />
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block">
          <span className="mb-1 block font-bold">¿Cuántos tienes? (si quieres)</span>
          <input
            className="input-big"
            inputMode="numeric"
            autoComplete="off"
            value={cuantos}
            onChange={(e) => setCuantos(soloDigitos(e.target.value, 6))}
          />
        </label>
        <label className="block">
          <span className="mb-1 block font-bold">¿Cuánto te cuesta cada uno? (si quieres)</span>
          <input
            className="input-big"
            inputMode="numeric"
            autoComplete="off"
            value={costo ? formatCOP(costo) : ""}
            onChange={(e) => setCosto(soloDigitos(e.target.value, 8))}
          />
        </label>
        <p role="alert" className={error ? "font-bold text-deuda" : "sr-only"}>
          {error}
        </p>
        <button type="submit" disabled={enviando} className="btn border-2 border-texto bg-accion text-texto disabled:opacity-60">
          {enviando ? "Guardando..." : "Guardar producto"}
        </button>
      </form>
    </BottomSheet>
  );
}
