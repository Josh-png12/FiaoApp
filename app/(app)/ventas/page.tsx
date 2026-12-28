import Historial from "@/components/historial/Historial";
import { getSession } from "@/lib/auth";
import { medioValido, periodoValido } from "@/lib/historial";
import { can } from "@/lib/permissions";

export const metadata = { title: "Ventas — FiaoApp" };

export default async function VentasPage({ searchParams }: { searchParams: Promise<{ p?: string; medio?: string }> }) {
  const { p, medio } = await searchParams;
  const { user } = (await getSession())!; // el layout ya validó
  return <Historial periodoInicial={periodoValido(p)} medioInicial={medioValido(medio)} puedeAnular={can(user.role, "sale.void")} />;
}
