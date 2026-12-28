"use client";

// Último recurso: falló el marco principal, así que trae su propio <html>.
import Abriendo from "@/components/Abriendo";
import { asap, ranchers } from "@/app/fonts";
import "./globals.css";

export default function ErrorGlobal({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es-CO">
      <body className={`${ranchers.variable} ${asap.variable} bg-papel`}>
        <Abriendo reset={reset} />
      </body>
    </html>
  );
}
