import { describe, expect, it } from "vitest";
import { armarResumen, type DatosDelPeriodo, type GrupoVentas } from "./negocio";
import { sum } from "./money";
import { rangoDePeriodo } from "./periodos";

const AHORA = new Date("2026-12-31T16:00:00-05:00"); // jueves
const grupo = (d: string, h: number, total: string, resto: Partial<GrupoVentas> = {}): GrupoVentas => ({
  d, h, n: 1, total, cash: total, transfer: "0", credit: "0", libre: "0", nlibre: 0, ...resto,
});
const datos = (o: Partial<DatosDelPeriodo> = {}): DatosDelPeriodo => ({
  ventas: [], abonos: [], productos: [], anterior: { vendido: "0", ventas: 0 },
  anteriorCompleto: true, hayAnteriores: true, tieneDatos: true, meDeben: "0.00", ...o,
});
const semana = rangoDePeriodo("semana", 0, AHORA);

describe("armarResumen", () => {
  // Venta mixta de 15.000 (5.000 efectivo, 10.000 fiado) y un abono de 4.000 (docs/SPRINT2-VENTAS.md §2b).
  const r = armarResumen(
    semana,
    datos({
      ventas: [grupo("2026-12-28", 9, "15000", { cash: "5000", credit: "10000" })],
      abonos: [{ d: "2026-12-29", h: 10, total: "4000", cash: "0" }],
    }),
    AHORA
  );

  it("el abono suma a lo que entró, nunca a lo vendido ni al número de ventas", () => {
    expect([r.vendido, r.entro, r.fiado, r.ventas]).toEqual(["15000.00", "9000.00", "10000.00", 1]);
    expect(r.pagos).toEqual({ efectivo: "5000.00", transferencia: "0.00", fiado: "10000.00" });
    expect(r.entroPor).toEqual({ efectivo: "5000.00", transferencia: "4000.00", abonos: "4000.00" });
  });

  it("la semana trae sus siete días, con ceros, y marca los que no han llegado", () => {
    expect(r.serie.map((p) => p.clave)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(r.serie.map((p) => p.futuro)).toEqual([false, false, false, false, true, true, true]);
    expect(r.serie[2].vendido).toBe("0.00");
  });

  it("los días suman el total de cada cifra", () => {
    for (const k of ["vendido", "entro", "fiado"] as const) {
      expect(sum(r.serie.map((p) => p[k])).toFixed(2)).toBe(r[k]);
    }
  });

  it("por día se ve por horas", () => {
    const d = armarResumen(rangoDePeriodo("dia", 0, AHORA), datos({ ventas: [grupo("2026-12-31", 7, "3000"), grupo("2026-12-31", 15, "8000")] }), AHORA);
    expect(d.serie).toHaveLength(24);
    expect([d.serie[7].vendido, d.serie[15].vendido, d.serie[16].futuro, d.serie[17].futuro]).toEqual(["3000.00", "8000.00", false, true]);
    expect(d.mejorHora).toEqual({ hora: 15, vendido: "8000.00" });
    expect(d.mejorDia).toBeNull();
  });

  it("venta promedio en pesos enteros y lo vendido por valor aparte, dentro del total", () => {
    const x = armarResumen(semana, datos({ ventas: [grupo("2026-12-28", 8, "1000", { n: 2, libre: "400", nlibre: 1 }), grupo("2026-12-29", 8, "1001")] }), AHORA);
    expect([x.vendido, x.ventas, x.ventaPromedio]).toEqual(["2001.00", 3, "667.00"]);
    expect(x.porValor).toEqual({ total: "400.00", ventas: 1 });
  });

  it("con empate no inventa un mejor día ni una mejor hora", () => {
    const x = armarResumen(semana, datos({ ventas: [grupo("2026-12-28", 8, "1000"), grupo("2026-12-29", 9, "1000")] }), AHORA);
    expect([x.mejorDia, x.mejorHora]).toEqual([null, null]);
  });

  it("sin ventas anteriores, o sin historia completa, no compara", () => {
    expect(armarResumen(semana, datos(), AHORA).anterior).toBeNull();
    const conVentas = { vendido: "5000", ventas: 2 };
    expect(armarResumen(semana, datos({ anterior: conVentas, anteriorCompleto: false }), AHORA).anterior).toBeNull();
    expect(armarResumen(semana, datos({ anterior: conVentas }), AHORA).anterior).toEqual({ desde: "2026-12-21", vendido: "5000.00", ventas: 2 });
  });

  it("vacío: todo en cero y sin promedio", () => {
    const v = armarResumen(semana, datos({ tieneDatos: false, hayAnteriores: false }), AHORA);
    expect([v.vendido, v.entro, v.fiado, v.ventas, v.ventaPromedio, v.tieneDatos]).toEqual(["0.00", "0.00", "0.00", 0, null, false]);
  });
});
