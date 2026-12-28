// "No sabemos si quedó guardado": los datos quedan bloqueados y solo se puede reintentar lo mismo.
import BotonCartulina from "@/components/tienda/BotonCartulina";
import { goToLogin } from "@/lib/api-client";

interface Props {
  /** Qué se estaba guardando: "Abono de $5.000". */
  que: string;
  enviando: boolean;
  sinSesion: boolean;
  onReintentar: () => void;
  /** Con el estilo de la tienda (hojas de vender). */
  tienda?: boolean;
}

export default function SinRespuesta({ que, enviando, sinSesion, onReintentar, tienda }: Props) {
  const texto = enviando ? "Guardando..." : sinSesion ? "Entrar" : "Reintentar";
  const hacer = sinSesion ? goToLogin : onReintentar;
  // Con Enter sostenido el navegador repite el toque.
  const sinRepetir = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && e.repeat) e.preventDefault();
  };
  return (
    <div>
      <div role="alert" className="rounded-2xl border-4 border-amber-400 bg-amber-50 p-4 text-stone-900">
        <p className="text-2xl font-black">{enviando ? "Guardando..." : "No sabemos si quedó guardado"}</p>
        <p className="mt-1 text-lg font-bold break-words">{que}</p>
        {!enviando && (
          <p className="mt-1">
            {sinSesion ? "Tu sesión terminó. Entra de nuevo y toca Reintentar." : "Revisa la señal y reintenta: no se anota dos veces."}
          </p>
        )}
      </div>
      {tienda ? (
        <BotonCartulina contorno disabled={enviando} onClick={hacer} onKeyDown={sinRepetir} className="mt-4 min-h-16 w-full font-letrero text-2xl font-normal">
          {texto}
        </BotonCartulina>
      ) : (
        <button type="button" className="btn btn-primary mt-4" disabled={enviando} onClick={hacer} onKeyDown={sinRepetir}>
          {texto}
        </button>
      )}
    </div>
  );
}
