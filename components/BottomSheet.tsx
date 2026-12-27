"use client";

import { useEffect, useId, useRef } from "react";
import { estiloCartulina } from "@/components/tienda/BotonCartulina";

interface Props {
  title: string;
  onClose: () => void;
  /** Mientras está enviando no se puede cerrar tocando afuera ni con Escape. */
  locked?: boolean;
  /** Estilo de la tienda (papel recortado). Las pantallas viejas siguen con el de antes hasta el paso 6. */
  tienda?: boolean;
  children: React.ReactNode;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Hoja que sube desde abajo (se usa de pie y con una mano). Accesible: diálogo, foco atrapado, Escape cierra. */
export default function BottomSheet({ title, onClose, locked = false, tienda = false, children }: Props) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<Element | null>(null);

  useEffect(() => {
    previouslyFocused.current = document.activeElement;
    // data-foco marca dónde empezar (así Enter hace lo esperado); si no, el primer control.
    const first =
      panel.current?.querySelector<HTMLElement>("[data-foco]") ?? panel.current?.querySelector<HTMLElement>("input, textarea, button");
    first?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      (previouslyFocused.current as HTMLElement | null)?.focus?.();
    };
  }, []);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape" && !locked) {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab") return;
    const items = panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (!items || items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const cabecera = (
    <div className="mb-4 flex items-start justify-between gap-3">
      <h2 id={titleId} className={tienda ? "font-letrero text-3xl leading-tight font-normal break-words text-deuda" : "text-2xl font-black"}>
        {title}
      </h2>
      <button
        type="button"
        onClick={onClose}
        disabled={locked}
        aria-label="Cerrar"
        className={
          tienda
            ? "cartulina flex size-12 shrink-0 cursor-pointer items-center justify-center text-3xl leading-none disabled:opacity-40"
            : "flex size-12 shrink-0 items-center justify-center rounded-full bg-stone-100 text-2xl font-bold disabled:opacity-40"
        }
        style={tienda ? estiloCartulina("blanco", "chico", true) : undefined}
      >
        ×
      </button>
    </div>
  );

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center bg-black/50 ${tienda ? "ancho:items-center ancho:p-4" : ""}`}
      onMouseDown={() => !locked && onClose()} onKeyDown={onKeyDown}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={
          tienda
            ? "relative flex max-h-[92dvh] w-full max-w-md flex-col bg-papel text-texto"
            : "max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-xl"
        }
        onMouseDown={(e) => e.stopPropagation()}
      >
        {tienda ? (
          <>
            {/* Borde de papel rasgado. Va fuera de la zona que se desplaza para no recortarse. */}
            <svg aria-hidden="true" viewBox="0 0 390 12" preserveAspectRatio="none" className="absolute -top-[10px] left-0 h-[11px] w-full">
              <path d="M0 12V6L30 3L58 8L96 2L134 7L170 3L214 8L250 2L292 7L330 3L362 8L390 4V12Z" fill="#FCFDFF" />
            </svg>
            <div className="min-h-0 overflow-y-auto p-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
              {cabecera}
              {children}
            </div>
          </>
        ) : (
          <>
            {cabecera}
            {children}
          </>
        )}
      </div>
    </div>
  );
}
