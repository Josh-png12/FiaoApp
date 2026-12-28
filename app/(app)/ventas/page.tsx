import Historial from "@/components/historial/Historial";
import { medioValido, periodoValido } from "@/lib/historial";

export const metadata = { title: "Ventas — FiaoApp" };

export default async function VentasPage({ searchParams }: { searchParams: Promise<{ p?: string; medio?: string }> }) {
  const { p, medio } = await searchParams;
  return <Historial periodoInicial={periodoValido(p)} medioInicial={medioValido(medio)} />;
}
