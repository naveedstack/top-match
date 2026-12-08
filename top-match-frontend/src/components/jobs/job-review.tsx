"use client";

import type { ReactNode } from "react";

import { Icon } from "@/components/icon";
import { InfoTip } from "@/components/ui/info-tip";
import { DESCRIPTION_TARGET, REQUIREMENTS_TARGET } from "@/lib/api-error";
import { USAGE_TAG, describeRule, isConditionField, usageOf, type ConditionField } from "@/lib/condition-presets";
import { layoutItems } from "@/lib/form-layout";
import {
  standardLabel,
  type FormField,
  type FormWarning,
  type GuardrailError,
  type StandardFields,
} from "@/types/forms";

export type ReviewStep = 0 | 1;

type JobReviewProps = {
  title: string;
  companySlug?: string;
  requirementItems: string[];
  fields: FormField[];
  standard: StandardFields;
  checking: boolean;
  checkFailed: boolean;
  warnings: FormWarning[];
  blocked: GuardrailError[];
  // Jump back to a step, optionally to the field or section that needs attention.
  onEdit: (step: ReviewStep, target?: string) => void;
};

function Section({
  title,
  step,
  onEdit,
  tip,
  children,
}: {
  title: string;
  step: ReviewStep;
  onEdit: (step: ReviewStep) => void;
  tip?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1 text-headline-sm font-semibold text-on-surface">
          {title}
          {tip ? <InfoTip label={title.toLowerCase()}>{tip}</InfoTip> : null}
        </h3>
        <button
          className="inline-flex items-center gap-1 text-label-md font-medium text-secondary hover:underline"
          onClick={() => onEdit(step)}
          type="button"
        >
          <Icon className="text-[16px]" name="edit" />
          Edit
        </button>
      </div>
      {children}
    </section>
  );
}

function ConditionLine({ field, detail }: { field: ConditionField; detail: string }) {
  return (
    <li className="rounded-lg border border-outline-variant bg-surface-bright p-2.5">
      <p className="text-label-lg font-medium text-on-surface">{field.label || "Untitled question"}</p>
      <p className="text-body-sm text-on-surface-variant">{detail}</p>
    </li>
  );
}

export function JobReview({
  title,
  companySlug,
  requirementItems,
  fields,
  standard,
  checking,
  checkFailed,
  warnings,
  blocked,
  onEdit,
}: JobReviewProps) {
  const conditions = fields.filter(isConditionField);
  const must = conditions.filter((field) => field.condition.importance === "must");
  const preferred = conditions.filter((field) => field.condition.importance === "preferred");
  const items = layoutItems(fields, standard);
  const requirements = requirementItems.map((item) => item.trim()).filter(Boolean);
  const labelOf = (id: string) =>
    id === "email" || id === "resume"
      ? standardLabel(standard, id)
      : fields.find((field) => field.id === id)?.label || "A question";
  const targetStep = (target: string): ReviewStep =>
    target === DESCRIPTION_TARGET || target === REQUIREMENTS_TARGET ? 0 : 1;
  const targetName = (target: string) =>
    target === DESCRIPTION_TARGET
      ? "Job description"
      : target === REQUIREMENTS_TARGET
        ? "Requirements"
        : labelOf(target);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-headline-md font-bold text-on-surface">Review &amp; publish</h2>
        <p className="mt-0.5 text-body-sm text-on-surface-variant">
          Nothing is public yet. Check how candidates will be screened, then publish to get the
          apply link.
        </p>
      </div>

      {checking ? (
        <p className="flex items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-low p-3 text-body-sm text-on-surface-variant">
          <Icon className="animate-spin text-[16px]" name="progress_activity" />
          Checking your job for problems…
        </p>
      ) : null}
      {checkFailed && !checking ? (
        <p className="rounded-lg border border-outline-variant bg-surface-container-low p-3 text-body-sm text-on-surface-variant">
          We couldn&apos;t run the pre-publish check. You can still publish; the same checks run
          when you do.
        </p>
      ) : null}

      {blocked.length > 0 ? (
        <section className="rounded-xl border border-error/40 bg-error-container/30 p-4" role="alert">
          <h3 className="mb-2 flex items-center gap-1.5 text-headline-sm font-semibold text-error">
            <Icon className="text-[18px]" name="block" />
            Fix before publishing
          </h3>
          <ul className="flex flex-col gap-2">
            {blocked.map((item) => (
              <li
                className="flex flex-wrap items-start justify-between gap-2 text-body-sm text-on-surface"
                key={`${item.target}-${item.category}`}
              >
                <span>
                  <span className="font-semibold">{targetName(item.target)}:</span> {item.message}{" "}
                  {item.suggestion}
                </span>
                <button
                  className="shrink-0 rounded-md border border-error/40 px-2 py-0.5 text-label-sm font-semibold text-error hover:bg-surface-container-lowest"
                  onClick={() => onEdit(targetStep(item.target), item.target)}
                  type="button"
                >
                  Fix
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {warnings.length > 0 ? (
        <section className="rounded-xl border border-status-knocked-out/30 bg-status-knocked-out-container p-4">
          <h3 className="mb-2 flex items-center gap-1.5 text-headline-sm font-semibold text-status-knocked-out">
            <Icon className="text-[18px]" name="warning" />
            Worth a second look
          </h3>
          <ul className="flex flex-col gap-2">
            {warnings.map((item) => (
              <li
                className="flex flex-wrap items-start justify-between gap-2 text-body-sm text-on-surface"
                key={`${item.field_id}-${item.message}`}
              >
                <span>
                  <span className="font-semibold">{labelOf(item.field_id)}:</span> {item.message}
                </span>
                <button
                  className="shrink-0 rounded-md border border-status-knocked-out/40 px-2 py-0.5 text-label-sm font-semibold text-status-knocked-out hover:bg-surface-container-lowest"
                  onClick={() => onEdit(1, item.field_id)}
                  type="button"
                >
                  Review
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-body-sm text-on-surface-variant">
            Warnings don&apos;t stop you publishing.
          </p>
        </section>
      ) : null}

      <Section onEdit={onEdit} step={0} title="The role">
        <p className="text-headline-sm font-semibold text-on-surface">{title}</p>
        <p className="mt-1 flex items-center gap-1.5 text-body-sm text-on-surface-variant">
          <Icon className="text-[16px] text-secondary" name="link" />
          Apply link: <span className="font-mono">/{companySlug ?? "your-company"}/…</span> (a
          private, hard-to-guess link created when you publish)
        </p>
        <p className="mt-3 text-label-md font-semibold text-on-surface">
          The AI scores each resume against {requirements.length}{" "}
          {requirements.length === 1 ? "requirement" : "requirements"}:
        </p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-body-sm text-on-surface">
          {requirements.map((item, index) => (
            <li key={`${index}-${item}`}>{item}</li>
          ))}
        </ol>
      </Section>

      <Section
        onEdit={onEdit}
        step={1}
        tip="Checked automatically before the resume is read, wherever the questions sit on the form. Anyone stopped here appears in a separate list on the job, with the reason and a 'Move forward anyway' button."
        title="Who is knocked out"
      >
        {must.length === 0 ? (
          <p className="text-body-sm text-on-surface-variant">
            Nobody. Every applicant&apos;s resume is scored.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {must.map((field) => (
              <ConditionLine detail={`Passes: ${describeRule(field)}`} field={field} key={field.id} />
            ))}
          </ul>
        )}
      </Section>

      {preferred.length > 0 ? (
        <Section
          onEdit={onEdit}
          step={1}
          tip="These answers make up the answers score, shown next to the resume score. Nobody is knocked out by them."
          title="What adds points"
        >
          <ul className="flex flex-col gap-2">
            {preferred.map((field) => (
              <ConditionLine
                detail={`Full points: ${describeRule(field)} · weight ${field.scoring?.weight ?? 1}`}
                field={field}
                key={field.id}
              />
            ))}
          </ul>
        </Section>
      ) : null}

      <Section onEdit={onEdit} step={1} title="Application form">
        <ol className="list-decimal space-y-0.5 pl-5 text-body-sm text-on-surface">
          {items.map((item) =>
            item.kind === "standard" ? (
              <li key={item.key}>
                {standardLabel(standard, item.key)}{" "}
                <span className="text-on-surface-variant">
                  ({item.key === "resume" ? "PDF, required" : "required"})
                </span>
              </li>
            ) : (
              <li key={item.field.id}>
                {item.field.label || "Untitled question"}{" "}
                <span className="text-on-surface-variant">
                  ({USAGE_TAG[usageOf(item.field)].toLowerCase()}
                  {usageOf(item.field) === "collect" && !item.field.required ? ", optional" : ""})
                </span>
              </li>
            ),
          )}
          <li>
            Consent to privacy and AI screening{" "}
            <span className="text-on-surface-variant">(required)</span>
          </li>
        </ol>
      </Section>

      <div className="flex flex-col gap-1.5 rounded-lg border border-outline-variant bg-surface-container-low p-3 text-body-sm text-on-surface-variant">
        <p className="flex items-start gap-1.5">
          <Icon className="mt-0.5 text-[16px] text-secondary" name="lock_clock" />
          Questions can be changed until the first person applies. Then they lock so every
          applicant is judged the same way.
        </p>
        <p className="flex items-start gap-1.5">
          <Icon className="mt-0.5 text-[16px] text-secondary" name="auto_delete" />
          Resumes and scores are deleted automatically 30 days after you close the job.
        </p>
      </div>
    </div>
  );
}
