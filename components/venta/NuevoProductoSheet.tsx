"use client";

// Crear un producto sin salir de la venta: por unidad (lo normal), libra o kilo. Solo el dueño llega aquí (la API lo verifica).
import { useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import { DibujoProducto } from "@/components/tienda/dibujos";
import SinRespuesta from "@/components/SinRespuesta";
import { useEnvio } from "@/components/useEnvio";
import { goToLogin } from "@/lib/api-client";
import { porUnidad } from "@/lib/cantidad";
import type { ProductoVenta } from "@/lib/carrito";
import { FORMAS, NOMBRES_FORMA, esForma } from "@/lib/formas";
import { DIBUJO_KEYS, type DibujoKey } from "@/lib/icons";
import { formatCOP } from "@/lib/money";
import { uuidv4 } from "@/lib/uuid";
import { productCreateSchema, type ProductUnitName } from "@/lib/validators/product";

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

const UNIDADES: { id: ProductUnitName; nombre: string }[] = [
  { id: "UNIDAD", nombre: "Por unidad" },
  { id: "LIBRA", nombre: "Por libra" },
  { id: "KILO", nombre: "Por kilo" },
];

const CAMPO = "w-full rounded-[4px] border-2 border-texto bg-white p-3 text-lg text-texto";

interface CuerpoProducto {
  clientId: string;
  name: string;
  salePrice: string;
  unit: ProductUnitName;
  iconKey: string | null;
  unitCost?: string;
  initialStock?: string;
}
const trae = (d: Creado) => !!d?.product;

export default function NuevoProductoSheet({ clave, onCreado, onCerrar }: { clave: string; onCreado: (r: Creado) => void; onCerrar: () => void }) {
  // Sin respuesta, los datos se bloquean y solo se reintenta lo mismo (lib/envio.ts).
  const { pendiente, enviando, sinSesion, enviar } = useEnvio<CuerpoProducto, Creado>(clave, "/api/productos", trae);
  const [nombre, setNombre] = useState("");
  const [precio, setPrecio] = useState("");
  const [dibujo, setDibujo] = useState<string | null>(null);
  const [cuantos, setCuantos] = useState("");
  const [unidad, setUnidad] = useState<ProductUnitName>("UNIDAD");
  const [costo, setCosto] = useState("");
  const [error, setError] = useState("");
  const [mas, setMas] = useState(false);

  async function mandar(cuerpo: CuerpoProducto, reintento: boolean) {
    setError("");
    const { que, cuerpo: enviado, r } = await enviar(cuerpo, reintento);
    if (que === "guardada" && r?.ok) {
      const { id, name, salePrice, unit, iconKey, stock } = r.data.product;
      onCreado({ product: { id, name, salePrice, unit, iconKey, stock }, warnings: r.data.warnings ?? [] });
    } else if (que === "rechazada" && r && !r.ok) {
      setNombre(enviado.name);
      setPrecio(enviado.salePrice);
      setUnidad(enviado.unit);
      setDibujo(enviado.iconKey);
      setCosto(enviado.unitCost ?? "");
      setCuantos(enviado.initialStock ?? "");
      setError(r.message);
    } else if (que === "sesion" && !reintento) {
      goToLogin();
    }
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    const cuerpo: CuerpoProducto = {
      clientId: uuidv4(),
      name: nombre,
      salePrice: precio,
      unit: unidad,
      iconKey: dibujo,
      ...(costo ? { unitCost: costo } : {}),
      ...(cuantos ? { initialStock: cuantos.replace(",", ".").replace(/\.$/, "") } : {}),
    };
    const revision = productCreateSchema.safeParse(cuerpo);
    if (!revision.success) {
      const problema = revision.error.issues[0];
      setError(problema.message);
      if (!["name", "salePrice"].includes(String(problema.path[0]))) setMas(true);
      return;
    }
    void mandar(cuerpo, false);
  }

  if (pendiente) {
    return (
      <BottomSheet tienda title="Nuevo producto" onClose={onCerrar} locked={enviando}>
        <SinRespuesta
          tienda
          que={`${pendiente.name} a ${formatCOP(pendiente.salePrice)}`}
          enviando={enviando}
          sinSesion={sinSesion}
          onReintentar={() => void mandar(pendiente, true)}
        />
      </BottomSheet>
    );
  }

  return (
    <BottomSheet tienda title="Nuevo producto" onClose={onCerrar} locked={enviando}>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
        <label className="block">
          <span className="mb-1 block font-bold">¿Cómo se llama?</span>
          <input className={CAMPO} value={nombre} maxLength={80} autoComplete="off" onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block font-bold">{unidad === "UNIDAD" ? "¿A cómo lo vendes?" : `¿A cómo vendes ${porUnidad(unidad)}?`}</span>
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
            <div role="group" aria-label="Cómo lo vendes" className="grid grid-cols-3 gap-2">
              {UNIDADES.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  aria-pressed={unidad === u.id}
                  onClick={() => {
                    setUnidad(u.id);
                    setCuantos("");
                  }}
                  className={`min-h-12 min-w-0 rounded-[4px] border-2 border-texto bg-white px-1 text-base ${
                    unidad === u.id ? "outline-4 outline-texto outline-solid" : ""
                  }`}
                >
                  {unidad === u.id && "✓ "}
                  {u.nombre}
                </button>
              ))}
            </div>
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
              <span className="mb-1 block font-bold">
                {unidad === "UNIDAD" ? "¿Cuántos tienes?" : unidad === "LIBRA" ? "¿Cuántas libras tienes?" : "¿Cuántos kilos tienes?"}
              </span>
              <input
                className={CAMPO}
                inputMode={unidad === "UNIDAD" ? "numeric" : "decimal"}
                autoComplete="off"
                maxLength={10}
                value={cuantos}
                onChange={(e) => setCuantos(unidad === "UNIDAD" ? soloDigitos(e.target.value, 6) : e.target.value.replace(/[^\d.,]/g, ""))}
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-bold">{unidad === "UNIDAD" ? "¿Cuánto te cuesta cada uno?" : `¿Cuánto te cuesta ${porUnidad(unidad)}?`}</span>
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
          Guardar producto
        </BotonCartulina>
      </form>
    </BottomSheet>
  );
}
