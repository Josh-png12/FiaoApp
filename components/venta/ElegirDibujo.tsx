import { DibujoProducto } from "@/components/tienda/dibujos";
import { FORMAS, NOMBRES_FORMA, esForma } from "@/lib/formas";
import { DIBUJO_KEYS, type DibujoKey } from "@/lib/icons";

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

interface Props {
  dibujo: string | null;
  nombre: string;
  onDibujo: (clave: string | null) => void;
}

export default function ElegirDibujo({ dibujo, nombre, onDibujo }: Props) {
  return (
    <fieldset>
      <legend className="mb-1 font-bold">Su dibujo</legend>
      <div className="grid grid-cols-4 gap-2">
        {[null, ...DIBUJO_KEYS, ...FORMAS].map((clave) => (
          <button
            key={clave ?? "solo"}
            type="button"
            aria-pressed={dibujo === clave}
            onClick={() => onDibujo(clave)}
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
  );
}
