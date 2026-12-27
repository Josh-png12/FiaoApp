// Fuentes autoalojadas (OFL-1.1, licencias en esta carpeta; archivos latin de @fontsource). Nada se pide a servidores externos.
import localFont from "next/font/local";

export const ranchers = localFont({
  src: "./ranchers-400.woff2",
  weight: "400",
  variable: "--fuente-letrero",
  display: "swap",
});

export const asap = localFont({
  src: [
    { path: "./asap-condensed-700.woff2", weight: "700" },
    { path: "./asap-condensed-800.woff2", weight: "800" },
  ],
  variable: "--fuente-tienda",
  display: "swap",
});
