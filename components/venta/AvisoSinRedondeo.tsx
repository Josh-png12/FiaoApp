// Solo el efectivo se redondea: si el total cambió frente al botón amarillo, se dice por qué.
import { cobroEnEfectivo } from "@/lib/carrito";
import { formatCOP, money } from "@/lib/money";

export default function AvisoSinRedondeo({ valor }: { valor: string }) {
  const c = cobroEnEfectivo(money(valor));
  if (c.rounding.isZero()) return null;
  return (
    <p className="text-base leading-tight">
      Son {formatCOP(valor)} completos. El redondeo a {formatCOP(c.total)} es solo cuando se paga todo en efectivo.
    </p>
  );
}
