"use client";

import Abriendo from "@/components/Abriendo";
import { asap, ranchers } from "@/app/fonts";

export default function ErrorDeLaApp({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className={`${ranchers.variable} ${asap.variable} min-h-dvh bg-papel`}>
      <Abriendo reset={reset} />
    </div>
  );
}
