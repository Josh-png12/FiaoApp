"use client";

// Crear un producto sin salir de la venta. Por ahora solo por unidad. Solo el dueño llega aquí (la API lo verifica).
import { useRef, useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import { DibujoProducto } from "@/components/tienda/dibujos";
import { apiSend, goToLogin } from "@/lib/api-client";
import type { ProductoVenta } from "@/lib/carrito";
import { FORMAS, NOMBRES_FORMA, esForma } from "@/lib/formas";
import { DIBUJO_KEYS, type DibujoKey } from "@/lib/icons";
import { formatCOP } from "@/lib/money";
import { uuidv4 } from "@/lib/uuid";
import { productCreateSchema } from "@/lib/validators/product";

interface Creado {
  product: ProductoVenta;
  warnings: { message: string }[];
}

const soloDigitos = (v: string, max: number) => v.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, max);

const NOMBRES: Record<DibujoKey, string> = {
  huevo: "Huevo",
  gaseosa: "Gaseosa",
  pan: "Pan",
  arroz: "Arroz",
  leche: "Leche",
  paquete: "Mecato",
  panela: "Panela",
  cafe: "Café",
  jabon: "Jabón",
};

const CAMPO = "w-full rounded-[4px] border-2 border-texto bg-white p-3 text-lg text-texto";

export default function NuevoProductoSheet({ onCreado, onCerrar }: { onCreado: (r: Creado) => void; onCerrar: () => void }) {
  // El mismo identificador en los reintentos: si el primer envío sí llegó, no se duplica.
  const clientId = useRef(uuidv4());
  const [nombre, setNombre] = useState("");
  const [precio, setPrecio] = useState("");
  const [dibujo, setDibujo] = useState<string | null>(null);
  const [cuantos, setCuantos] = useState("");
  const [costo, setCosto] = useState("");
  const [error, setError] = useState("");
  const [mas, setMas] = useState(false);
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
      const problema = revision.error.issues[0];
      setError(problema.message);
      if (!["name", "salePrice"].includes(String(problema.path[0]))) setMas(true);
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
    <BottomSheet tienda title="Nuevo producto" onClose={onCerrar} locked={enviando}>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
        <label className="block">
          <span className="mb-1 block font-bold">¿Cómo se llama?</span>
          <input className={CAMPO} value={nombre} maxLength={80} autoComplete="off" onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block font-bold">¿A cómo lo vendes?</span>
          <input
            className={`${CAMPO} text-2xl font-extrabold`}
            inputMode="numeric"
            placeholder="$0"
            autoComplete="off"
            value={precio ? formatCOP(precio) : ""}
            onChange={(e) => setPrecio(soloDigitos(e.target.value, 8))}
          />
        </label>

        <button
          type="button"
          aria-expanded={mas}
          onClick={() => setMas((m) => !m)}
          className="flex min-h-12 items-center justify-between border-b-2 border-texto text-left text-lg font-extrabold"
        >
          <span>Más datos (si quieres)</span>
          <span aria-hidden="true" className="text-2xl">{mas ? "−" : "+"}</span>
        </button>

        {mas && (
          <>
            <fieldset>
              <legend className="mb-1 font-bold">Su dibujo</legend>
              <div className="grid grid-cols-4 gap-2">
                {[null, ...DIBUJO_KEYS, ...FORMAS].map((clave) => (
                  <button
                    key={clave ?? "solo"}
                    type="button"
                    aria-pressed={dibujo === clave}
                    onClick={() => setDibujo(clave)}
                    className={`flex min-h-[84px] min-w-0 flex-col items-center justify-center rounded-[4px] border-2 bg-pared ${
                      dibujo === clave ? "border-texto outline-4 outline-texto outline-solid" : "border-transparent"
                    }`}
                  >
                    <DibujoProducto iconKey={clave} nombre={nombre} size={52} sinEtiqueta />
                    <span className="max-w-full text-[13px] leading-tight break-words">
                      {clave === null ? "Por el nombre" : esForma(clave) ? NOMBRES_FORMA[clave] : NOMBRES[clave]}
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="mb-1 block font-bold">¿Cuántos tienes?</span>
              <input
                className={CAMPO}
                inputMode="numeric"
                autoComplete="off"
                value={cuantos}
                onChange={(e) => setCuantos(soloDigitos(e.target.value, 6))}
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-bold">¿Cuánto te cuesta cada uno?</span>
              <input
                className={CAMPO}
                inputMode="numeric"
                autoComplete="off"
                value={costo ? formatCOP(costo) : ""}
                onChange={(e) => setCosto(soloDigitos(e.target.value, 8))}
              />
            </label>
          </>
        )}

        <p role="alert" className={error ? "font-bold text-deuda" : "sr-only"}>
          {error}
        </p>
        <BotonCartulina type="submit" contorno disabled={enviando} className="min-h-16 w-full font-letrero text-2xl font-normal">
          {enviando ? "Guardando..." : "Guardar producto"}
        </BotonCartulina>
      </form>
    </BottomSheet>
  );
}
