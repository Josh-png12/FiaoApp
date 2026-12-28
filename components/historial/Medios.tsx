import type { Medio } from "@/lib/historial";

const COLOR = {
  efectivo: "bg-cobrado text-white",
  transferencia: "bg-transferencia text-texto",
  fiado: "bg-deuda text-white",
} as const;

export const Etiqueta = ({ medio }: { medio: Medio }) => (
  <span className={`rounded-[3px] px-2 py-0.5 text-sm whitespace-nowrap ${COLOR[medio.tipo]}`}>{medio.palabra}</span>
);
