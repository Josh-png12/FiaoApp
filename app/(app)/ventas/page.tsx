// El dueño entra al Resumen (cómo va la tienda); el empleado solo tiene su Historial.
import Historial from "@/components/historial/Historial";
import Pestanas from "@/components/negocio/Pestanas";
import Resumen from "@/components/negocio/Resumen";
import { getSession } from "@/lib/auth";
import { diaValido, medioValido, periodoValido } from "@/lib/historial";
import { MAX_ATRAS, PERIODOS_NEGOCIO } from "@/lib/periodos";
import { can } from "@/lib/permissions";

export const metadata = { title: "Ventas — FiaoApp" };

interface Parametros {
  ver?: string;
  p?: string;
  medio?: string;
  dia?: string;
  periodo?: string;
  atras?: string;
}

export default async function VentasPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const { ver, p, medio, dia, periodo, atras } = await searchParams;
  const { user } = (await getSession())!; // el layout ya validó
  const conResumen = can(user.role, "stats.read");

  if (conResumen && ver !== "historial" && !p && !medio && !dia) {
    const n = /^\d{1,3}$/.test(atras ?? "") ? Math.min(Number(atras), MAX_ATRAS) : 0;
    return <Resumen periodoInicial={PERIODOS_NEGOCIO.find((x) => x === periodo) ?? "semana"} atrasInicial={n} pestanas={<Pestanas activa="resumen" />} />;
  }
  return (
    <Historial
      periodoInicial={periodoValido(p)}
      medioInicial={medioValido(medio)}
      diaInicial={diaValido(dia)}
      puedeAnular={can(user.role, "sale.void")}
      pestanas={conResumen ? <Pestanas activa="historial" /> : null}
    />
  );
}
