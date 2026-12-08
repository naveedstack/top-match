"use client";

import { useRef, type ReactNode } from "react";

import { Icon } from "@/components/icon";
import { cn } from "@/lib/cn";

const MAX_ITEMS = 30;

/** One requirement per non-empty line, list markers removed. */
export function parseRequirements(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
}

/** Stored as a "- " bullet list, which the apply page and the model both read as lines. */
export function serializeRequirements(items: string[]): string {
  return items
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => `- ${item}`)
    .join("\n");
}

type RequirementsEditorProps = {
  id: string;
  // The editor keeps blank rows while editing; serialize on save.
  items: string[];
  onChange: (items: string[]) => void;
  label: ReactNode;
  error?: string;
  disabled?: boolean;
};

/**
 * Requirements as a list of rows: Enter adds a row, Backspace on an empty row removes it,
 * pasting several lines splits them into rows, and arrows reorder.
 */
export function RequirementsEditor({
  id,
  items,
  onChange,
  label,
  error,
  disabled = false,
}: RequirementsEditorProps) {
  const rows = items.length > 0 ? items : [""];
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  function focus(index: number) {
    window.requestAnimationFrame(() => inputs.current[index]?.focus());
  }

  function set(index: number, value: string) {
    onChange(rows.map((item, at) => (at === index ? value : item)));
  }

  function insertAfter(index: number, values: string[] = [""]) {
    const next = [...rows.slice(0, index + 1), ...values, ...rows.slice(index + 1)].slice(0, MAX_ITEMS);
    onChange(next);
    focus(Math.min(index + values.length, next.length - 1));
  }

  function remove(index: number) {
    const next = rows.filter((_, at) => at !== index);
    onChange(next.length > 0 ? next : [""]);
    focus(Math.max(0, index - 1));
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= rows.length) {
      return;
    }
    const next = [...rows];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChange(next);
  }

  const filled = rows.filter((item) => item.trim()).length;

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 text-label-md font-medium text-on-surface" id={`${id}-label`}>
          {label}
        </div>
        <span className="text-label-sm text-on-surface-variant">
          {filled} {filled === 1 ? "requirement" : "requirements"}
        </span>
      </div>
      <ol
        aria-labelledby={`${id}-label`}
        className={cn(
          "flex flex-col gap-1.5 rounded-lg border bg-surface-container-lowest p-2",
          error ? "border-error" : "border-outline-variant",
        )}
        id={id}
      >
        {rows.map((item, index) => (
          <li className="group flex items-center gap-2" key={index}>
            <span className="w-5 shrink-0 text-right font-mono text-label-sm text-on-surface-variant">
              {index + 1}.
            </span>
            <input
              aria-label={`Requirement ${index + 1}`}
              className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-body-md text-on-surface outline-none placeholder:text-outline hover:border-outline-variant focus:border-secondary focus:bg-surface-bright disabled:opacity-60"
              disabled={disabled}
              maxLength={300}
              onChange={(event) => set(index, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (rows.length < MAX_ITEMS) {
                    insertAfter(index);
                  }
                } else if (event.key === "Backspace" && item === "" && rows.length > 1) {
                  event.preventDefault();
                  remove(index);
                }
              }}
              onPaste={(event) => {
                const lines = parseRequirements(event.clipboardData.getData("text"));
                if (lines.length > 1) {
                  event.preventDefault();
                  const [first, ...rest] = lines;
                  const merged = rows.map((value, at) => (at === index ? `${value}${first}` : value));
                  const next = [...merged.slice(0, index + 1), ...rest, ...merged.slice(index + 1)].slice(0, MAX_ITEMS);
                  onChange(next);
                  focus(Math.min(index + rest.length, next.length - 1));
                }
              }}
              placeholder={index === 0 ? "e.g. 3+ years building APIs in Python" : "Add another requirement"}
              ref={(element) => {
                inputs.current[index] = element;
              }}
              type="text"
              value={item}
            />
            <div className="flex shrink-0 items-center opacity-60 group-focus-within:opacity-100 group-hover:opacity-100">
              <button
                aria-label={`Move requirement ${index + 1} up`}
                className="rounded p-0.5 text-on-surface-variant hover:text-on-surface disabled:opacity-30"
                disabled={disabled || index === 0}
                onClick={() => move(index, -1)}
                type="button"
              >
                <Icon className="text-[16px]" name="arrow_upward" />
              </button>
              <button
                aria-label={`Move requirement ${index + 1} down`}
                className="rounded p-0.5 text-on-surface-variant hover:text-on-surface disabled:opacity-30"
                disabled={disabled || index === rows.length - 1}
                onClick={() => move(index, 1)}
                type="button"
              >
                <Icon className="text-[16px]" name="arrow_downward" />
              </button>
              <button
                aria-label={`Remove requirement ${index + 1}`}
                className="rounded p-0.5 text-on-surface-variant hover:text-error disabled:opacity-30"
                disabled={disabled || (rows.length === 1 && item === "")}
                onClick={() => remove(index)}
                type="button"
              >
                <Icon className="text-[16px]" name="close" />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        {error ? (
          <p className="text-body-sm text-error" id={`${id}-error`} role="alert">
            {error}
          </p>
        ) : (
          <p className="text-body-sm text-on-surface-variant">
            Press Enter for a new line. Pasting a list splits it into rows.
          </p>
        )}
        <button
          className="inline-flex items-center gap-1 text-label-sm font-medium text-secondary hover:underline disabled:opacity-40"
          disabled={disabled || rows.length >= MAX_ITEMS}
          onClick={() => insertAfter(rows.length - 1)}
          type="button"
        >
          <Icon className="text-[16px]" name="add" />
          Add requirement
        </button>
      </div>
    </div>
  );
}
