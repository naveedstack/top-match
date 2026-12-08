"use client";

import { useId } from "react";

import {
  inputClass,
  OptionsEditor,
  ReasonInput,
  smallInputClass,
  Switch,
  WeightInput,
} from "@/components/forms/form-builder-controls";
import { Icon } from "@/components/icon";
import { InfoTip, TipExample, TipTitle } from "@/components/ui/info-tip";
import { NumberInput } from "@/components/ui/number-input";
import { cn } from "@/lib/cn";
import {
  ORDERED_SCALES,
  USAGE_HINT,
  USAGE_LABEL,
  isConditionField,
  isYesNo,
  numberRule,
  passingAnswers,
  thresholdOf,
  usageBlockedReason,
  usageOf,
  withNumberRule,
  withPassing,
  withReason,
  withSalary,
  withThreshold,
  withUsage,
  withWeight,
  type ConditionField,
  type FieldUsage,
} from "@/lib/condition-presets";
import {
  FILE_ACCEPT_LABEL,
  STANDARD_FIELD_DEFAULTS,
  TEXT_MAX_LENGTH_CAP,
  type FileAccept,
  type FormField,
  type StandardField,
  type StandardFieldConfig,
} from "@/types/forms";

const USAGES: FieldUsage[] = ["knockout", "points", "collect"];
const FILE_ACCEPTS: FileAccept[] = ["pdf", "docx", "png", "jpeg"];

const LABEL_PLACEHOLDER: Record<FormField["type"], string> = {
  radio: "e.g. Do you have a valid driving licence?",
  dropdown: "e.g. Which shift can you work?",
  checkboxes: "e.g. Which of these tools have you used?",
  number: "e.g. How many years of React experience do you have?",
  text: "e.g. Link to your portfolio",
  file: "e.g. Cover letter",
};

/** Tag colours for how a field is used: amber knocks out, blue adds points, grey is collected. */
export const USAGE_TAG_CLASS: Record<FieldUsage, string> = {
  knockout: "border-status-knocked-out/30 bg-status-knocked-out-container text-status-knocked-out",
  points: "border-secondary-fixed bg-secondary-fixed text-on-secondary-fixed-variant",
  collect: "border-outline-variant bg-surface-container text-on-surface-variant",
};

type UsageLimits = Partial<Record<FieldUsage, string>>;

/**
 * Everything about one field: how its answer is used, its wording, and its type's settings.
 * Shared by the "Add a field" composer and a row being edited in place.
 */
export function FieldEditor({
  field,
  onChange,
  // Why a usage is unavailable right now (a limit is reached), keyed by usage.
  limits = {},
  fromTemplate = false,
}: {
  field: FormField;
  onChange: (field: FormField) => void;
  limits?: UsageLimits;
  fromTemplate?: boolean;
}) {
  const usage = usageOf(field);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <fieldset>
        <legend className="mb-1.5 flex items-center gap-1 text-label-sm font-semibold text-on-surface">
          How is this answer used?
          <InfoTip label="how answers are used">
            <TipTitle>Order doesn&apos;t change screening</TipTitle>
            <strong>Knock out</strong>: checked first, before the resume is read. An answer you
            didn&apos;t tick stops the application.
            <span className="mt-1 block">
              <strong>Add points</strong>: a good answer raises the answers score.
            </span>
            <span className="mt-1 block">
              <strong>Just collect it</strong>: for you to read; never affects screening.
            </span>
            <TipExample>Knock out · &ldquo;Can you work onsite in Lahore?&rdquo; → only Yes passes</TipExample>
          </InfoTip>
        </legend>
        <div aria-label="How is this answer used?" className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup">
          {USAGES.map((item) => {
            const blocked = usageBlockedReason(field.type, item) || (item !== usage ? limits[item] ?? "" : "");
            const checked = usage === item;
            return (
              <button
                aria-checked={checked}
                className={cn(
                  "flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors",
                  checked
                    ? item === "knockout"
                      ? "border-status-knocked-out bg-status-knocked-out-container"
                      : "border-secondary bg-secondary-fixed/50"
                    : "border-outline-variant bg-surface-container-lowest hover:border-secondary",
                  blocked ? "cursor-not-allowed opacity-50 hover:border-outline-variant" : null,
                )}
                disabled={Boolean(blocked)}
                key={item}
                onClick={() => onChange(withUsage(field, item))}
                role="radio"
                title={blocked || USAGE_HINT[item]}
                type="button"
              >
                <span className="text-label-md font-semibold text-on-surface">{USAGE_LABEL[item]}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-body-sm text-on-surface-variant">
          {usageBlockedReason(field.type, "knockout") && usage === "collect"
            ? usageBlockedReason(field.type, "knockout")
            : USAGE_HINT[usage]}
        </p>
      </fieldset>

      {fromTemplate && usage === "knockout" ? (
        <p className="flex items-start gap-1.5 rounded-lg border border-status-knocked-out/30 bg-status-knocked-out-container p-2.5 text-body-sm text-status-knocked-out">
          <Icon className="mt-0.5 shrink-0 text-[16px]" name="warning" />
          Check the passing answers below. Anyone who answers differently is knocked out.
        </p>
      ) : null}

      <div className="grid min-w-0 grid-cols-1 gap-3.5 md:grid-cols-2">
        <label className="block min-w-0">
          <span className="mb-1 block text-label-sm font-semibold text-on-surface">Question</span>
          <input
            className={inputClass}
            maxLength={200}
            onChange={(event) => onChange({ ...field, label: event.target.value })}
            placeholder={LABEL_PLACEHOLDER[field.type]}
            type="text"
            value={field.label}
          />
        </label>
        <label className="block min-w-0">
          <span className="mb-1 flex items-center gap-1 text-label-sm font-semibold text-on-surface">
            Help text <span className="font-normal text-on-surface-variant">(optional)</span>
          </span>
          <input
            className={inputClass}
            maxLength={500}
            onChange={(event) => onChange({ ...field, help_text: event.target.value })}
            placeholder="Shown under the question"
            type="text"
            value={field.help_text ?? ""}
          />
        </label>
      </div>

      <div className="flex flex-col gap-3 border-t border-surface-container pt-3">
        {isConditionField(field) && usage !== "collect" ? (
          <ConditionSettings field={field} onChange={onChange} />
        ) : (
          <CollectSettings field={field} onChange={onChange} />
        )}
      </div>
    </div>
  );
}

function ConditionSettings({
  field,
  onChange,
}: {
  field: ConditionField;
  onChange: (field: FormField) => void;
}) {
  const importance = field.condition.importance;
  const summaryId = useId();
  return (
    <>
      <ConditionRule field={field} onChange={onChange} />
      {importance === "must" ? (
        <div className="block min-w-0">
          <span className="mb-1 flex items-center gap-1 text-label-sm font-semibold text-on-surface">
            <label htmlFor={summaryId}>
              Shown to candidates under &ldquo;Before you apply&rdquo;{" "}
              <span className="font-normal text-on-surface-variant">(optional)</span>
            </label>
            <InfoTip label="candidate summary">
              Knock-out questions are listed at the top of the apply page so people who don&apos;t
              qualify can skip applying. Write it as a requirement. Leave it blank and we show
              the question.
              <TipExample>&ldquo;Able to work onsite in Lahore&rdquo;</TipExample>
            </InfoTip>
          </span>
          <input
            className={inputClass}
            id={summaryId}
            maxLength={200}
            onChange={(event) =>
              onChange({ ...field, condition: { ...field.condition, summary: event.target.value } })
            }
            placeholder={field.label || "e.g. Legally authorized to work in Pakistan"}
            type="text"
            value={field.condition.summary}
          />
        </div>
      ) : null}
      {importance === "must" && field.knockout ? (
        <ReasonInput
          disabled={false}
          onChange={(reason) => onChange(withReason(field, reason))}
          placeholder={`Does not meet: ${field.condition.summary || field.label || "this question"}`}
          value={field.knockout.reason}
        />
      ) : null}
      {importance === "preferred" && field.scoring ? (
        <WeightInput
          disabled={false}
          onChange={(weight) => onChange(withWeight(field, weight))}
          weight={field.scoring.weight}
        />
      ) : null}
    </>
  );
}

function ConditionRule({
  field,
  onChange,
}: {
  field: ConditionField;
  onChange: (field: FormField) => void;
}) {
  const importance = field.condition.importance;
  if (field.type === "number") {
    if (field.condition.preset === "expected_salary") {
      return <SalaryEditor field={field} onChange={onChange} />;
    }
    return <NumberRuleEditor field={field} onChange={onChange} />;
  }
  const scale = ORDERED_SCALES[field.condition.preset];
  if (scale) {
    return (
      <label className="flex flex-wrap items-center gap-2 text-label-sm text-on-surface">
        {scale.label}:
        <select
          className="rounded border border-outline-variant bg-surface-bright px-2 py-1 text-body-sm"
          onChange={(event) => onChange(withThreshold(field, event.target.value))}
          value={thresholdOf(field)}
        >
          {scale.levels.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
        </select>
        <span className="text-on-surface-variant">
          {scale.direction === "at_least" ? "and above pass" : "and sooner pass"}
        </span>
      </label>
    );
  }
  const passing = passingAnswers(field);
  return (
    <OptionsEditor
      disabled={false}
      field={field}
      fixed={isYesNo(field)}
      marks={{
        label: importance === "must" ? "Passes" : "Earns points",
        isMarked: (option) => passing.includes(option),
        toggle: (option) =>
          onChange(
            withPassing(
              field,
              passing.includes(option) ? passing.filter((value) => value !== option) : [...passing, option],
            ),
          ),
      }}
      onChange={(next) => onChange(withPassing(next, passingAnswers(next)))}
    />
  );
}

function NumberRuleEditor({
  field,
  onChange,
}: {
  field: ConditionField;
  onChange: (field: FormField) => void;
}) {
  if (field.type !== "number") {
    return null;
  }
  const rule = numberRule(field);
  const lead =
    field.condition.importance === "must" ? "Passes when the answer is" : "Full points when the answer is";
  return (
    <div className="flex flex-wrap items-center gap-2 text-label-sm text-on-surface">
      {lead}
      <select
        aria-label="Direction"
        className="rounded border border-outline-variant bg-surface-bright px-2 py-1 text-body-sm"
        onChange={(event) =>
          onChange(withNumberRule(field, { ...rule, direction: event.target.value as "at_least" | "at_most" }))
        }
        value={rule.direction}
      >
        <option value="at_least">at least</option>
        <option value="at_most">at most</option>
      </select>
      <NumberInput
        aria-label="Value"
        className={cn(smallInputClass, "w-24")}
        onChange={(value) => onChange(withNumberRule(field, { ...rule, value: value ?? 0 }))}
        value={rule.value}
      />
    </div>
  );
}

function SalaryEditor({
  field,
  onChange,
}: {
  field: ConditionField;
  onChange: (field: FormField) => void;
}) {
  const salary = field.condition.salary;
  if (!salary) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-1.5 text-label-sm text-on-surface">
          Currency:
          <input
            className={smallInputClass}
            maxLength={3}
            onChange={(event) =>
              onChange(withSalary(field, { ...salary, currency: event.target.value.toUpperCase() }))
            }
            type="text"
            value={salary.currency}
          />
        </label>
        <label className="flex items-center gap-1.5 text-label-sm text-on-surface">
          Range min:
          <NumberInput
            className={cn(smallInputClass, "w-24")}
            min={0}
            onChange={(value) => onChange(withSalary(field, { ...salary, min: value ?? 0 }))}
            value={salary.min}
          />
        </label>
        <label className="flex items-center gap-1.5 text-label-sm text-on-surface">
          Range max:
          <NumberInput
            className={cn(smallInputClass, "w-24")}
            min={0}
            onChange={(value) => onChange(withSalary(field, { ...salary, max: value ?? 0 }))}
            value={salary.max}
          />
        </label>
      </div>
      <p className="text-body-sm text-on-surface-variant">
        Expected salaries at or below the maximum pass, including those below the minimum. Check
        the currency and range; they are filled with an example.
      </p>
    </div>
  );
}

/** Settings for a field that is only collected: options, limits, file types, required. */
function CollectSettings({ field, onChange }: { field: FormField; onChange: (field: FormField) => void }) {
  return (
    <>
      {field.type === "dropdown" || field.type === "radio" || field.type === "checkboxes" ? (
        <div>
          <OptionsEditor disabled={false} field={field} fixed={isYesNo(field)} onChange={onChange} />
          <p className="mt-2 text-body-sm text-on-surface-variant">
            {field.type === "checkboxes"
              ? "Candidates can select more than one option."
              : "Candidates select exactly one option."}
          </p>
        </div>
      ) : null}

      {field.type === "file" ? (
        <div>
          <p className="mb-1.5 text-label-sm font-semibold text-on-surface">Allowed file types</p>
          <div className="flex flex-wrap items-center gap-2">
            {FILE_ACCEPTS.map((item) => {
              const checked = field.accept.includes(item);
              return (
                <label
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-1 text-label-sm",
                    checked
                      ? "border-secondary bg-secondary-fixed text-on-secondary-fixed-variant"
                      : "border-outline-variant bg-surface-bright text-on-surface-variant",
                  )}
                  key={item}
                >
                  <input
                    checked={checked}
                    className="size-3.5 rounded border-outline-variant"
                    onChange={() => {
                      const next = checked ? field.accept.filter((value) => value !== item) : [...field.accept, item];
                      onChange({ ...field, accept: next.length > 0 ? next : [item] });
                    }}
                    type="checkbox"
                  />
                  {FILE_ACCEPT_LABEL[item]}
                  {item === "jpeg" ? " (.jpg, .jpeg)" : ` (.${item})`}
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-body-sm text-on-surface-variant">
            Max 5 MB. Stored for you to download; never read by the AI.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-5">
          <Switch
            checked={field.required}
            disabled={false}
            label="Required"
            onChange={(required) => onChange({ ...field, required })}
          />
          {field.type === "text" ? (
            <Switch
              checked={field.multiline}
              disabled={false}
              label="Long answer"
              onChange={(multiline) => onChange({ ...field, multiline })}
            />
          ) : null}
          {field.type === "number" ? (
            <Switch
              checked={field.integer_only}
              disabled={false}
              label="Whole numbers only"
              onChange={(integer_only) => onChange({ ...field, integer_only })}
            />
          ) : null}
        </div>
        {field.type === "text" ? (
          <label className="flex items-center gap-1.5 text-label-sm text-on-surface-variant">
            Max characters
            <NumberInput
              className={smallInputClass}
              integer
              max={TEXT_MAX_LENGTH_CAP}
              min={1}
              onChange={(value) => onChange({ ...field, max_length: value ?? field.max_length })}
              value={field.max_length}
            />
          </label>
        ) : null}
        {field.type === "number" ? (
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-label-sm text-on-surface-variant">
              Min
              <NumberInput
                allowEmpty
                className={smallInputClass}
                onChange={(min) => onChange({ ...field, min })}
                placeholder="—"
                value={field.min}
              />
            </label>
            <label className="flex items-center gap-1.5 text-label-sm text-on-surface-variant">
              Max
              <NumberInput
                allowEmpty
                className={smallInputClass}
                onChange={(max) => onChange({ ...field, max })}
                placeholder="—"
                value={field.max}
              />
            </label>
          </div>
        ) : null}
      </div>
    </>
  );
}

/** Email and resume: only the wording changes. Type, required and PDF-only are fixed. */
export function StandardFieldEditor({
  fieldKey,
  config,
  onChange,
}: {
  fieldKey: StandardField;
  config: StandardFieldConfig;
  onChange: (config: StandardFieldConfig) => void;
}) {
  const defaults = STANDARD_FIELD_DEFAULTS[fieldKey];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="grid min-w-0 grid-cols-1 gap-3.5 md:grid-cols-2">
        <label className="block min-w-0">
          <span className="mb-1 block text-label-sm font-semibold text-on-surface">Label</span>
          <input
            className={inputClass}
            maxLength={200}
            onChange={(event) => onChange({ ...config, label: event.target.value })}
            placeholder={defaults.label}
            type="text"
            value={config.label ?? ""}
          />
        </label>
        <label className="block min-w-0">
          <span className="mb-1 flex items-center gap-1 text-label-sm font-semibold text-on-surface">
            Help text <span className="font-normal text-on-surface-variant">(optional)</span>
          </span>
          <input
            className={inputClass}
            maxLength={500}
            onChange={(event) => onChange({ ...config, help_text: event.target.value })}
            placeholder={defaults.help}
            type="text"
            value={config.help_text ?? ""}
          />
        </label>
      </div>
      <p className="flex items-start gap-1.5 text-body-sm text-on-surface-variant">
        <Icon className="mt-0.5 shrink-0 text-[16px]" name="lock" />
        {fieldKey === "email"
          ? "Always required. It identifies the application and stops duplicate submissions."
          : "Always required, PDF only, up to 5 MB. This is the file the AI reads and scores."}{" "}
        Leave a box blank to use the default wording.
      </p>
    </div>
  );
}
