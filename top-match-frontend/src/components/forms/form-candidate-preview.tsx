"use client";

import { useState, type ReactNode } from "react";

import { BeforeYouApply } from "@/components/apply/before-you-apply";
import { FormFieldInput } from "@/components/forms/form-field-input";
import { Icon } from "@/components/icon";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { cn } from "@/lib/cn";
import { beforeYouApply } from "@/lib/condition-presets";
import { itemId, layoutItems } from "@/lib/form-layout";
import {
  DEFAULT_STANDARD_FIELDS,
  standardHelp,
  standardLabel,
  type FormField,
  type StandardFields,
} from "@/types/forms";

export type PreviewTab = "detail" | "application";

type FormCandidatePreviewProps = {
  title: string;
  companyName?: string;
  description: string;
  requirements: string;
  screeningDisclaimer?: string;
  fields: FormField[];
  standard?: StandardFields;
  // The field being edited in the builder: outlined and scrolled into view.
  highlightId?: string | null;
  // Controlled tab, so the preview can follow the step being edited.
  tab?: PreviewTab;
  onTabChange?: (tab: PreviewTab) => void;
};

const DEFAULT_DISCLAIMER =
  "This tool is a filtering aid. Hiring decisions must comply with local employment laws regarding AI screening.";

function requirementLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
}

export function FormCandidatePreview({
  title,
  companyName,
  description,
  requirements,
  screeningDisclaimer = DEFAULT_DISCLAIMER,
  fields,
  standard = DEFAULT_STANDARD_FIELDS,
  highlightId = null,
  tab: controlledTab,
  onTabChange,
}: FormCandidatePreviewProps) {
  const lines = requirementLines(requirements);
  const heading = title.trim() || "Job title";
  const [ownTab, setOwnTab] = useState<PreviewTab>("detail");
  const tab = controlledTab ?? ownTab;
  const setTab = (next: PreviewTab) => {
    setOwnTab(next);
    onTabChange?.(next);
  };
  const items = layoutItems(fields, standard);

  return (
    <div className="flex min-h-full min-w-0 max-w-full flex-col overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-md">
      <div className="flex shrink-0 items-center justify-between border-b border-outline-variant bg-surface-container-low px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-emerald-500" />
          <span className="text-headline-sm font-semibold text-on-surface">
            What candidates will see
          </span>
          <span className="rounded bg-surface-container px-2 py-0.5 text-label-sm font-medium text-secondary">
            Updates as you type
          </span>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-4 p-5">
        <div className="flex items-center justify-between border-b border-surface-container pb-3">
          <div className="flex items-center gap-1.5">
            <div className="flex size-5 items-center justify-center rounded bg-on-background text-surface-container-lowest">
              <Icon className="text-[13px]" name="filter_alt" />
            </div>
            <span className="text-headline-sm font-bold tracking-tight text-on-surface">Top Match</span>
          </div>
          <div className="flex items-center gap-1 text-label-sm text-on-surface-variant">
            <Icon className="text-[14px]" name="lock" />
            <span>Secure Application Portal</span>
          </div>
        </div>

        <div>
          <h3 className="break-words text-headline-md font-bold text-on-surface">{heading}</h3>
          {companyName ? (
            <p className="mt-0.5 text-label-md text-on-surface-variant">{companyName}</p>
          ) : null}
          <div className="mt-3 flex gap-4 border-b border-outline-variant" role="tablist">
            <button
              className={cn(
                "-mb-px border-b-2 pb-2 text-label-md",
                tab === "detail"
                  ? "border-secondary text-secondary"
                  : "border-transparent text-on-surface-variant",
              )}
              onClick={() => setTab("detail")}
              type="button"
            >
              Job Detail
            </button>
            <button
              className={cn(
                "-mb-px border-b-2 pb-2 text-label-md",
                tab === "application"
                  ? "border-secondary text-secondary"
                  : "border-transparent text-on-surface-variant",
              )}
              onClick={() => setTab("application")}
              type="button"
            >
              Job Application
            </button>
          </div>
        </div>

        {tab === "detail" ? (
          <div className="flex min-h-72 flex-col gap-4">
            {description.trim() ? (
              <RichTextContent
                className="text-body-sm leading-relaxed text-on-surface-variant"
                html={description}
              />
            ) : (
              <p className="text-body-sm text-outline">Role overview appears here as you write it.</p>
            )}

            {lines.length > 0 ? (
              <div className="space-y-2 rounded-lg border border-outline-variant bg-surface-bright p-3">
                <span className="block text-label-sm font-bold tracking-wider text-on-surface-variant uppercase">
                  Requirements
                </span>
                <ul className="space-y-1.5 text-body-sm text-on-surface">
                  {lines.map((line) => (
                    <li className="flex items-start gap-2" key={line}>
                      <Icon className="mt-0.5 shrink-0 text-[16px] text-secondary" name="check_circle" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex min-h-72 flex-col gap-4">
        <BeforeYouApply items={beforeYouApply(fields)} />
        <div className="space-y-1 rounded-lg border border-secondary-fixed bg-surface-container-low p-2.5">
          <div className="flex items-center gap-1.5 text-label-sm font-semibold text-secondary">
            <Icon className="text-[15px]" name="verified_user" />
            Transparency & Algorithmic Notice
          </div>
          <p className="text-xs leading-relaxed text-on-surface-variant">
            {screeningDisclaimer} Extra answers are stored for recruiter review. The resume is
            scored against the requirements.
          </p>
        </div>

        <div className="space-y-3 pt-1">
          {items.map((item) => (
            <Highlight active={itemId(item) === highlightId} key={itemId(item)}>
            {item.kind === "field" ? (
              <div className="min-w-0">
                <FormFieldInput disabled field={item.field} onChange={() => {}} value={null} />
              </div>
            ) : item.key === "email" ? (
              <label className="block">
                <span className="mb-1 block text-label-sm font-semibold text-on-surface">
                  {standardLabel(standard, "email")} <span className="text-error">*</span>
                </span>
                <input
                  className="w-full cursor-not-allowed rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-1.5 text-body-sm text-on-surface placeholder:text-outline"
                  disabled
                  placeholder="e.g. alex.chen@example.com"
                  type="email"
                />
                <span className="mt-1 block text-[11px] text-on-surface-variant">
                  {standardHelp(standard, "email")}
                </span>
              </label>
            ) : (
              <div>
                <p className="mb-1 text-label-sm font-semibold text-on-surface">
                  {standardLabel(standard, "resume")} <span className="text-error">*</span>
                </p>
                <div className="rounded-lg border-2 border-dashed border-outline-variant bg-surface-bright p-3 text-center">
                  <Icon className="mx-auto mb-1 block text-[22px] text-secondary" name="cloud_upload" />
                  <span className="block text-label-sm font-medium text-on-surface">
                    Drag & drop resume (PDF only, max 5 MB)
                  </span>
                  <span className="mt-0.5 block text-[11px] text-on-surface-variant">
                    {standardHelp(standard, "resume")}
                  </span>
                </div>
              </div>
            )}
            </Highlight>
          ))}

          <label className="flex cursor-not-allowed items-start gap-2 pt-1">
            <input
              checked
              className="mt-0.5 size-4 rounded border-outline-variant"
              disabled
              readOnly
              type="checkbox"
            />
            <span className="text-xs leading-tight text-on-surface">
              I have read the privacy and automated AI screening notices above, and consent to the
              automated evaluation of my resume against this job.{" "}
              <span className="text-error">*</span>
            </span>
          </label>

          <button
            className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-primary-container/60 py-2.5 text-label-lg text-on-primary opacity-75"
            disabled
            type="button"
          >
            Submit Application
            <Icon className="text-[16px]" name="arrow_forward" />
          </button>
        </div>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-outline-variant bg-surface-container-low p-3">
        <Icon className="shrink-0 text-[16px] text-secondary" name="info" />
        <span className="text-[11px] leading-tight text-on-surface-variant">
          Knock-out questions are checked first, wherever they sit. Collected answers are only for you. The AI scores the
          resume against your requirements, using the description for context.
        </span>
      </div>
    </div>
  );
}

/** Outline the field being edited and keep it in view. */
function Highlight({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "-mx-2 rounded-lg px-2 py-1 transition-colors",
        active ? "bg-secondary-fixed/40 ring-2 ring-secondary" : null,
      )}
      ref={(node) => {
        if (active && node) {
          node.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
        }
      }}
    >
      {children}
    </div>
  );
}
