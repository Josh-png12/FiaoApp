"use client";

// Crear un producto sin salir de la venta: por unidad (lo normal), libra o kilo. Solo el dueño llega aquí (la API lo verifica).
import { useState } from "react";
import BottomSheet from "@/components/BottomSheet";
import BotonCartulina from "@/components/tienda/BotonCartulina";
import SinRespuesta from "@/components/SinRespuesta";
import { useEnvio } from "@/components/useEnvio";
import { goToLogin } from "@/lib/api-client";
import { porUnidad, preguntaPrecio } from "@/lib/cantidad";
import ElegirDibujo from "./ElegirDibujo";
import ElegirUnidad from "./ElegirUnidad";
import type { ProductoVenta } from "@/lib/carrito";
import { formatCOP } from "@/lib/money";
import { uuidv4 } from "@/lib/uuid";
import { productCreateSchema, type ProductUnitName } from "@/lib/validators/product";

interface Creado {
  product: ProductoVenta;
  warnings: { message: string }[];
}

const soloDigitos = (v: string, max: number) => v.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, max);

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
        {/* La unidad va junto al precio: un precio por libra anotado por unidad daña todas las cuentas. */}
        <div>
          <label htmlFor="precio-nuevo" className="mb-1 block font-bold">
            {preguntaPrecio(unidad)}
          </label>
          <input
            id="precio-nuevo"
            className={`${CAMPO} text-2xl font-extrabold`}
            inputMode="numeric"
            placeholder="$0"
            autoComplete="off"
            value={precio ? formatCOP(precio) : ""}
            onChange={(e) => setPrecio(soloDigitos(e.target.value, 8))}
          />
          <ElegirUnidad
            unidad={unidad}
            onUnidad={(u) => {
              setUnidad(u);
              setCuantos("");
            }}
          />
        </div>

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
            <ElegirDibujo dibujo={dibujo} nombre={nombre} onDibujo={setDibujo} />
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
