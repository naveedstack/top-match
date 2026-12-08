"use client";

import { useId } from "react";

import { Icon } from "@/components/icon";
import { InfoTip } from "@/components/ui/info-tip";
import { NumberInput } from "@/components/ui/number-input";
import { cn } from "@/lib/cn";
import { nextOptionLabel, renameOption, withOptions } from "@/lib/condition-presets";
import { MAX_WEIGHT, type ChoiceFormField, type FormWarning, type GuardrailError } from "@/types/forms";

export const inputClass =
  "w-full min-w-0 max-w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-body-md text-on-surface outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/20 disabled:opacity-60";

export const smallInputClass =
  "w-16 rounded border border-outline-variant bg-surface-container-lowest px-1.5 py-0.5 text-center font-mono text-xs outline-none focus:border-secondary disabled:opacity-60";

const MAX_OPTIONS = 50;

/** Scroll a just-added card into view and put the cursor in its first box. */
export function revealField(id: string) {
  window.requestAnimationFrame(() => {
    const card = document.querySelector<HTMLElement>(`[data-field-id="${id}"]`);
    card?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    card?.querySelector<HTMLInputElement>("input[type=text]:not(:disabled)")?.focus({ preventScroll: true });
  });
}

export function ReasonInput({
  value,
  disabled,
  onChange,
  placeholder,
}: {
  value: string;
  disabled: boolean;
  onChange: (reason: string) => void;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="block min-w-0">
      <span className="mb-1 flex items-center gap-1 text-label-sm font-semibold text-on-surface">
        <label htmlFor={id}>
          Reason you&apos;ll see when someone is knocked out{" "}
          <span className="font-normal text-on-surface-variant">(optional)</span>
        </label>
        <InfoTip label="knockout reason">
          Shown only to you and your team, on the candidate&apos;s page and in exports. Candidates
          never see it. Leave it blank and we use &ldquo;Does not meet: &lt;summary&gt;&rdquo;.
        </InfoTip>
      </span>
      <input
        className={inputClass}
        disabled={disabled}
        id={id}
        maxLength={300}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder || "e.g. Not authorized to work in Pakistan"}
        type="text"
        value={value}
      />
    </div>
  );
}

export function WeightInput({
  weight,
  disabled,
  onChange,
}: {
  weight: number;
  disabled: boolean;
  onChange: (weight: number) => void;
}) {
  return (
    <label className="flex items-center gap-1.5 text-label-sm text-on-surface">
      Weight
      <NumberInput
        aria-label="Weight"
        className={smallInputClass}
        disabled={disabled}
        max={MAX_WEIGHT}
        min={0.5}
        onChange={(value) => onChange(value ?? 1)}
        value={weight}
      />
      <InfoTip label="weight">
        How much this answer counts in the answers score compared with your other Preferred
        conditions, from 0.5 to {MAX_WEIGHT}. A weight of 2 counts twice as much as 1.
      </InfoTip>
    </label>
  );
}

export function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      aria-checked={checked}
      className={cn(
        "flex min-w-0 items-center gap-2 text-left",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
      )}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      role="switch"
      type="button"
    >
      <span
        className={cn(
          "relative inline-flex h-4 w-8 shrink-0 rounded-full transition-colors",
          checked ? "bg-secondary" : "bg-outline-variant",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-3 rounded-full bg-surface-container-lowest shadow-sm transition-[left]",
            checked ? "left-4" : "left-0.5",
          )}
        />
      </span>
      <span className="text-label-sm font-medium text-on-surface">{label}</span>
    </button>
  );
}

type OptionMarks = {
  // Column heading for the tick, e.g. "Passes" or "Earns points".
  label: string;
  isMarked: (option: string) => boolean;
  toggle: (option: string) => void;
};

/**
 * Edit a choice field's options. Renaming keeps an option's passing / scoring setting. With
 * `marks`, each row also has a tick for which answers pass (or earn points).
 */
export function OptionsEditor<T extends ChoiceFormField>({
  field,
  disabled,
  onChange,
  marks,
  fixed = false,
}: {
  field: T;
  disabled: boolean;
  onChange: (field: T) => void;
  marks?: OptionMarks;
  // Options can be ticked but not renamed, added or removed (e.g. Yes / No).
  fixed?: boolean;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <p className="text-label-sm font-semibold text-on-surface">Answer options</p>
        {marks ? (
          <p className="text-label-sm font-semibold text-on-surface-variant">{marks.label}</p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        {field.options.map((option, index) => (
          <div className="flex items-center gap-2" key={`${field.id}-${index}`}>
            <input
              aria-label={`Option ${index + 1}`}
              className="min-w-0 flex-1 rounded border border-outline-variant bg-surface-bright px-2.5 py-1 text-body-sm text-on-surface outline-none focus:border-secondary disabled:opacity-60"
              disabled={disabled || fixed}
              onChange={(event) => onChange(renameOption(field, index, event.target.value))}
              type="text"
              value={option}
            />
            {marks ? (
              <label className="flex w-24 shrink-0 cursor-pointer items-center justify-end gap-1.5 text-label-sm text-on-surface">
                <input
                  aria-label={`${option || `Option ${index + 1}`} ${marks.label.toLowerCase()}`}
                  checked={marks.isMarked(option)}
                  className="size-4 rounded border-outline-variant accent-secondary"
                  disabled={disabled}
                  onChange={() => marks.toggle(option)}
                  type="checkbox"
                />
                {marks.isMarked(option) ? "Yes" : "No"}
              </label>
            ) : null}
            {!fixed ? (
              <button
                aria-label={`Remove option ${index + 1}`}
                className="p-1 text-on-surface-variant hover:text-error disabled:opacity-40"
                disabled={disabled || field.options.length <= 2}
                onClick={() =>
                  onChange(
                    withOptions(
                      field,
                      field.options.filter((_, at) => at !== index),
                    ),
                  )
                }
                type="button"
              >
                <Icon className="text-[16px]" name="close" />
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {!fixed ? (
        <button
          className="mt-2 inline-flex items-center gap-1.5 rounded border border-dashed border-outline-variant px-2.5 py-1 text-label-sm text-secondary hover:border-secondary hover:bg-surface-container-low disabled:opacity-40"
          disabled={disabled || field.options.length >= MAX_OPTIONS}
          onClick={() => onChange(withOptions(field, [...field.options, nextOptionLabel(field.options)]))}
          type="button"
        >
          <Icon className="text-[16px]" name="add" />
          Add option
        </button>
      ) : null}
    </div>
  );
}

/** A problem that blocks saving, shown on the card it belongs to. */
export function IssueNote({ message }: { message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p
      className="mt-3 flex items-start gap-1.5 rounded-lg border border-error/30 bg-error-container/40 p-2.5 text-body-sm text-error"
      role="alert"
    >
      <Icon className="mt-0.5 shrink-0 text-[16px]" name="error" />
      {message}
    </p>
  );
}

/** Warnings never block saving; guardrail errors block it until the field changes. */
export function FieldNotices({
  warnings,
  blocked,
}: {
  warnings: FormWarning[];
  blocked: GuardrailError[];
}) {
  return (
    <>
      {blocked.map((item) => (
        <p
          className="mt-3 flex items-start gap-1.5 rounded-lg border border-error/30 bg-error-container/40 p-2.5 text-body-sm text-error"
          key={`${item.category}-${item.message}`}
          role="alert"
        >
          <Icon className="mt-0.5 shrink-0 text-[16px]" name="block" />
          <span>
            {item.message} <span className="font-semibold">{item.suggestion}</span>
          </span>
        </p>
      ))}
      {warnings.map((warning) => (
        <p
          className="mt-3 flex items-start gap-1.5 rounded-lg border border-status-knocked-out/30 bg-status-knocked-out-container p-2.5 text-body-sm text-status-knocked-out"
          key={warning.message}
          role="status"
        >
          <Icon className="mt-0.5 shrink-0 text-[16px]" name="warning" />
          {warning.message}
        </p>
      ))}
    </>
  );
}
