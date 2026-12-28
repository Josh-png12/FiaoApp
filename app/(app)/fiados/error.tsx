"use client";

import Abriendo from "@/components/Abriendo";

export default function FiadosError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <Abriendo reset={reset} />;
}
