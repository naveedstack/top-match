"use client";

import { useState, type InputHTMLAttributes } from "react";

type NumberInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type" | "min" | "max"
> & {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  // When false, clearing the box keeps the last number; the box shows it again on blur.
  allowEmpty?: boolean;
  min?: number;
  max?: number;
  integer?: boolean;
};

function clamp(value: number, min?: number, max?: number): number {
  let next = value;
  if (min != null) {
    next = Math.max(min, next);
  }
  if (max != null) {
    next = Math.min(max, next);
  }
  return next;
}

/**
 * A number box that lets people clear it and type freely ("0.5", "", "250000"). The typed text
 * is kept while the box has focus; only complete numbers are committed, clamped to min/max.
 */
export function NumberInput({
  value,
  onChange,
  allowEmpty = false,
  min,
  max,
  integer = false,
  onBlur,
  onFocus,
  ...props
}: NumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value == null ? "" : String(value));

  return (
    <input
      {...props}
      inputMode={integer ? "numeric" : "decimal"}
      onBlur={(event) => {
        setDraft(null);
        onBlur?.(event);
      }}
      onChange={(event) => {
        const raw = event.target.value.replace(/,/g, "");
        if (!/^-?\d*\.?\d*$/.test(raw)) {
          return;
        }
        setDraft(raw);
        if (raw === "" || raw === "-" || raw === "." || raw === "-.") {
          if (allowEmpty && raw === "") {
            onChange(null);
          }
          return;
        }
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          onChange(clamp(integer ? Math.trunc(parsed) : parsed, min, max));
        }
      }}
      onFocus={(event) => {
        setDraft(value == null ? "" : String(value));
        onFocus?.(event);
      }}
      type="text"
      value={shown}
    />
  );
}
