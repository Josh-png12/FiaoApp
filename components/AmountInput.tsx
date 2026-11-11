"use client";

import { QUICK_AMOUNTS, formatCOP } from "@/lib/money";

interface Props {
  id: string;
  label: string;
  /** Solo dígitos ("12500"); la pantalla lo muestra como $12.500. */
  value: string;
  onChange: (digits: string) => void;
  error?: string;
  /** Atajo extra opcional (p. ej. "Todo lo que debe"). */
  extraShortcut?: { label: string; digits: string };
}

const MAX_DIGITS = 9;

/** Monto con teclado numérico nativo y atajos de montos frecuentes. Acepta pegar "12.500" o "$12.500". */
export default function AmountInput({ id, label, value, onChange, error, extraShortcut }: Props) {
  const shown = value ? formatCOP(value) : "";
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-bold">
        {label}
      </label>
      <input
        id={id}
        className="input-big text-2xl font-black"
        inputMode="numeric"
        autoComplete="off"
        placeholder="$0"
        value={shown}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, MAX_DIGITS))}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 font-bold text-debt">
          {error}
        </p>
      )}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {QUICK_AMOUNTS.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(String(n))}
            className="min-h-12 rounded-xl border-2 border-stone-300 bg-white px-2 text-base font-bold active:bg-stone-100"
          >
            {formatCOP(n)}
          </button>
        ))}
      </div>
      {extraShortcut && (
        <button
          type="button"
          onClick={() => onChange(extraShortcut.digits)}
          className="mt-2 min-h-12 w-full rounded-xl border-2 border-brand bg-white px-3 text-base font-bold text-brand-dark active:bg-stone-100"
        >
          {extraShortcut.label}
        </button>
      )}
    </div>
  );
}
