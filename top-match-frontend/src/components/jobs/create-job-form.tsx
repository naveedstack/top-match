"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { AuthErrorBanner } from "@/components/auth/auth-error-banner";
import {
  FormBuilderWorkspace,
  OPEN_EDITOR_SELECTOR,
  type BuilderDraft,
} from "@/components/forms/form-builder-workspace";
import { FormCandidatePreview, type PreviewTab } from "@/components/forms/form-candidate-preview";
import { FormWorkspaceFrame, type WorkspaceView } from "@/components/forms/form-workspace-frame";
import { Icon } from "@/components/icon";
import { JobReview, type ReviewStep } from "@/components/jobs/job-review";
import {
  RequirementsEditor,
  parseRequirements,
  serializeRequirements,
} from "@/components/jobs/requirements-editor";
import { Button } from "@/components/ui/button";
import { InfoTip, TipExample, TipTitle } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { useAuth } from "@/context/auth-context";
import { useCheckJob, useCreateJob, useJobs } from "@/hooks/use-jobs";
import {
  DESCRIPTION_TARGET,
  REQUIREMENTS_TARGET,
  getApiErrorMessage,
  getApiGuardrailErrors,
  guardrailMessage,
} from "@/lib/api-error";
import { cn } from "@/lib/cn";
import { finalizeFields, normalizeLegacyFields } from "@/lib/condition-presets";
import { formFieldIssues } from "@/lib/form-validation";
import { richTextIsEmpty } from "@/lib/rich-text";
import {
  DEFAULT_STANDARD_FIELDS,
  type FormField,
  type FormWarning,
  type GuardrailError,
  type StandardFields,
} from "@/types/forms";
import type { JobCheckResult, JobCreateRequest, JobListItem } from "@/types/jobs";

const TITLE_MAX = 200;

type Step = 0 | 1 | 2;

const STEPS: Array<{ title: string; hint: string }> = [
  { title: "The role", hint: "Title, description, requirements" },
  { title: "Screening", hint: "Conditions and form" },
  { title: "Review & publish", hint: "Check, then go live" },
];

const PREVIEW_FOR_STEP: Record<Step, PreviewTab> = { 0: "detail", 1: "application", 2: "application" };

function scrollToTarget(selector: string) {
  window.requestAnimationFrame(() => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) {
      return;
    }
    element.scrollIntoView?.({ behavior: "smooth", block: "center" });
    const focusable = element.matches("input, textarea, [contenteditable=true]")
      ? element
      : element.querySelector<HTMLElement>("input, textarea, [contenteditable=true]");
    focusable?.focus({ preventScroll: true });
  });
}

export function CreateJobForm() {
  const router = useRouter();
  const { user } = useAuth();
  const createJob = useCreateJob();
  const checkJob = useCheckJob();
  const builderRef = useRef<HTMLDivElement>(null);

  const [step, setStep] = useState<Step>(0);
  const [reached, setReached] = useState<Step>(0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  // The rich-text editor only reads its value once; bump this to load new content into it.
  const [editorKey, setEditorKey] = useState(0);
  const [requirementItems, setRequirementItems] = useState<string[]>([""]);
  const [fields, setFields] = useState<FormField[]>([]);
  const [standard, setStandard] = useState<StandardFields>(DEFAULT_STANDARD_FIELDS);
  // The open field editor's unsaved state, for the preview; null when no editor is open.
  const [draft, setDraft] = useState<BuilderDraft | null>(null);
  const [editorWarning, setEditorWarning] = useState("");

  const [titleError, setTitleError] = useState("");
  const [descriptionError, setDescriptionError] = useState("");
  const [requirementsError, setRequirementsError] = useState("");
  const [showIssues, setShowIssues] = useState(false);
  const [blocked, setBlocked] = useState<GuardrailError[]>([]);
  const [warnings, setWarnings] = useState<FormWarning[]>([]);
  const [checkFailed, setCheckFailed] = useState(false);
  const [formError, setFormError] = useState("");

  const [previewTab, setPreviewTab] = useState<PreviewTab>("detail");
  const [mobileView, setMobileView] = useState<WorkspaceView>("builder");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [published, setPublished] = useState(false);

  const dirty =
    title.trim() !== "" ||
    !richTextIsEmpty(description) ||
    requirementItems.some((item) => item.trim()) ||
    fields.length > 0 ||
    draft !== null;
  const issues = showIssues ? formFieldIssues(finalizeFields(fields)) : [];

  // Warn before closing the tab or reloading with unsaved work.
  useEffect(() => {
    if (!dirty || published) {
      return;
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, published]);

  function payload(): JobCreateRequest {
    return {
      title: title.trim(),
      description: description.trim(),
      requirements: serializeRequirements(requirementItems),
      form_fields: finalizeFields(fields),
      standard_fields: standard,
    };
  }

  /** True (and points at the editor) when a field editor is still open on the screening step. */
  function editorStillOpen(): boolean {
    if (step !== 1 || draft === null) {
      return false;
    }
    setEditorWarning("Finish the field you're editing first: add it, or cancel.");
    scrollToTarget(OPEN_EDITOR_SELECTOR);
    return true;
  }

  function goTo(next: Step, target?: string) {
    if (next !== step && editorStillOpen()) {
      return;
    }
    setStep(next);
    setReached((current) => (next > current ? next : current));
    setPreviewTab(PREVIEW_FOR_STEP[next]);
    setMobileView("builder");
    if (target) {
      scrollToTarget(targetSelector(target));
    } else if (builderRef.current) {
      builderRef.current.scrollTop = 0;
    }
  }

  function targetSelector(target: string): string {
    if (target === DESCRIPTION_TARGET) {
      return "#job-description";
    }
    if (target === REQUIREMENTS_TARGET) {
      return "#job-requirements";
    }
    return `[data-field-id="${target}"]`;
  }

  function validateRole(): boolean {
    const trimmed = title.trim();
    const titleMessage = !trimmed
      ? "Give the job a title"
      : trimmed.length > TITLE_MAX
        ? `Keep the title to ${TITLE_MAX} characters`
        : "";
    const descriptionMessage = richTextIsEmpty(description) ? "Describe the role" : "";
    const requirementsMessage = requirementItems.some((item) => item.trim())
      ? ""
      : "Add at least one requirement; the AI scores resumes against these";
    setTitleError(titleMessage);
    setDescriptionError(descriptionMessage);
    setRequirementsError(requirementsMessage);
    const first = titleMessage
      ? "#job-title"
      : descriptionMessage
        ? "#job-description"
        : requirementsMessage
          ? "#job-requirements"
          : "";
    if (first) {
      scrollToTarget(first);
    }
    return !first;
  }

  /** Run the server's guardrail and warning checks; null if the check itself failed. */
  async function runCheck(includeFields: boolean): Promise<JobCheckResult | null> {
    const body = payload();
    try {
      const result = await checkJob.mutateAsync(
        includeFields ? body : { ...body, form_fields: [], standard_fields: DEFAULT_STANDARD_FIELDS },
      );
      setCheckFailed(false);
      return result;
    } catch {
      setCheckFailed(true);
      return null;
    }
  }

  function applyRoleBlocks(errors: GuardrailError[]): boolean {
    const description = errors.filter((item) => item.target === DESCRIPTION_TARGET);
    const requirements = errors.filter((item) => item.target === REQUIREMENTS_TARGET);
    setDescriptionError(guardrailMessage(description));
    setRequirementsError(guardrailMessage(requirements));
    if (description.length > 0 || requirements.length > 0) {
      scrollToTarget(description.length > 0 ? "#job-description" : "#job-requirements");
      return true;
    }
    return false;
  }

  async function next() {
    setFormError("");
    if (step === 0) {
      if (!validateRole()) {
        return;
      }
      const result = await runCheck(false);
      if (result && applyRoleBlocks(result.guardrail_errors)) {
        return;
      }
      goTo(1);
      return;
    }
    if (step === 1) {
      if (editorStillOpen()) {
        return;
      }
      setShowIssues(true);
      const found = formFieldIssues(finalizeFields(fields));
      if (found.length > 0) {
        const firstField = found.find((item) => item.fieldId)?.fieldId;
        scrollToTarget(firstField ? `[data-field-id="${firstField}"]` : "#screening-top");
        return;
      }
      goTo(2);
      const result = await runCheck(true);
      if (result) {
        setWarnings(result.form_warnings);
        setBlocked(result.guardrail_errors);
      }
      return;
    }
    await publish();
  }

  async function publish() {
    if (!validateRole()) {
      goTo(0);
      return;
    }
    const found = formFieldIssues(finalizeFields(fields));
    if (found.length > 0) {
      setShowIssues(true);
      goTo(1);
      return;
    }
    try {
      const job = await createJob.mutateAsync(payload());
      setPublished(true);
      router.replace(`/jobs/${job.id}`);
    } catch (error) {
      const guardrail = getApiGuardrailErrors(error);
      if (guardrail.length > 0) {
        setBlocked(guardrail);
        applyRoleBlocks(guardrail);
      }
      setFormError(getApiErrorMessage(error));
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void next();
  }

  function leave() {
    setPublished(true);
    router.push("/jobs");
  }

  function copyFrom(job: JobListItem) {
    setTitle(job.title);
    setDescription(job.description);
    setEditorKey((key) => key + 1);
    const items = parseRequirements(job.requirements);
    setRequirementItems(items.length > 0 ? items : [""]);
    setFields(
      normalizeLegacyFields(job.form_fields).map((field) => ({ ...field, id: crypto.randomUUID() })),
    );
    setStandard(job.standard_fields ?? DEFAULT_STANDARD_FIELDS);
    setTitleError("");
    setDescriptionError("");
    setRequirementsError("");
    setBlocked([]);
    setWarnings([]);
  }

  const busy = createJob.isPending || checkJob.isPending;
  const nextLabel =
    step === 0 ? "Next: screening" : step === 1 ? "Next: review" : "Publish job & get apply link";

  return (
    <form className="flex h-full min-h-0 flex-col overflow-hidden" noValidate onSubmit={onSubmit}>
      <FormWorkspaceFrame
        builderRef={builderRef}
        mobileView={mobileView}
        builder={
          <div className="flex min-w-0 flex-col gap-6 px-6 py-8">
            {formError ? <AuthErrorBanner message={formError} /> : null}
            {step === 0 ? (
              <RoleStep
                description={description}
                descriptionError={descriptionError}
                dirty={dirty}
                editorKey={editorKey}
                onCopy={copyFrom}
                onDescription={(value) => {
                  setDescription(value);
                  setDescriptionError("");
                }}
                onRequirements={(items) => {
                  setRequirementItems(items);
                  setRequirementsError("");
                }}
                onTitle={(value) => {
                  setTitle(value);
                  setTitleError("");
                }}
                requirementItems={requirementItems}
                requirementsError={requirementsError}
                title={title}
                titleError={titleError}
              />
            ) : null}
            {step === 1 ? (
              <div className="flex flex-col gap-2" id="screening-top">
                <div className="mb-2">
                  <h1 className="text-headline-lg font-bold tracking-tight text-on-surface">
                    Screening
                  </h1>
                  <p className="mt-1 text-body-md text-on-surface-variant">
                    Add the questions candidates answer and choose how each answer is used. With
                    no knock-out questions, every resume is scored.
                  </p>
                </div>
                <FormBuilderWorkspace
                  blocked={blocked}
                  fields={fields}
                  issues={issues}
                  onChange={(nextFields) => {
                    setBlocked((current) =>
                      current.filter(
                        (item) => item.target === DESCRIPTION_TARGET || item.target === REQUIREMENTS_TARGET,
                      ),
                    );
                    setWarnings([]);
                    setFields(nextFields);
                  }}
                  onDraftChange={(next) => {
                    setDraft(next);
                    setEditorWarning("");
                  }}
                  onStandardChange={(next) => {
                    setBlocked((current) => current.filter((item) => item.target !== "email" && item.target !== "resume"));
                    setStandard(next);
                  }}
                  standard={standard}
                  warnings={warnings}
                />
              </div>
            ) : null}
            {step === 2 ? (
              <>
                <h1 className="sr-only">Review and publish</h1>
                <JobReview
                  blocked={blocked}
                  checkFailed={checkFailed}
                  checking={checkJob.isPending}
                  companySlug={user?.company_slug}
                  fields={fields}
                  onEdit={(target: ReviewStep, field?: string) => goTo(target, field)}
                  requirementItems={requirementItems}
                  standard={standard}
                  title={title.trim()}
                  warnings={warnings}
                />
              </>
            ) : null}
          </div>
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant bg-surface-container-lowest px-6 py-3">
            {confirmLeave ? (
              <div className="flex flex-wrap items-center gap-2" role="alert">
                <span className="text-body-sm text-on-surface">Discard this job? Nothing has been saved.</span>
                <Button onClick={() => setConfirmLeave(false)} type="button" variant="outline">
                  Keep editing
                </Button>
                <Button onClick={leave} type="button" variant="destructive">
                  Discard
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  onClick={() => (dirty ? setConfirmLeave(true) : leave())}
                  type="button"
                  variant="outline"
                >
                  Cancel
                </Button>
                <Button
                  className="lg:hidden"
                  onClick={() => setMobileView((view) => (view === "builder" ? "preview" : "builder"))}
                  type="button"
                  variant="outline"
                >
                  <Icon className="text-[18px]" name={mobileView === "builder" ? "visibility" : "edit"} />
                  {mobileView === "builder" ? "Preview" : "Edit"}
                </Button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {editorWarning ? (
                <span className="text-body-sm text-error" role="alert">
                  {editorWarning}
                </span>
              ) : null}
              {step > 0 ? (
                <Button onClick={() => goTo((step - 1) as Step)} type="button" variant="outline">
                  <Icon className="text-[18px]" name="arrow_back" />
                  Back
                </Button>
              ) : null}
              <Button
                disabled={step === 2 && (blocked.length > 0 || checkJob.isPending)}
                pending={busy && step !== 2 ? true : createJob.isPending}
                type="submit"
              >
                {nextLabel}
                <Icon className="text-[18px]" name={step === 2 ? "rocket_launch" : "arrow_forward"} />
              </Button>
            </div>
          </div>
        }
        preview={
          <div className="min-w-0 px-6 py-8">
            <FormCandidatePreview
              companyName={user?.company_name}
              description={description}
              fields={draft?.fields ?? fields}
              highlightId={draft?.highlightId}
              onTabChange={setPreviewTab}
              standard={draft?.standard ?? standard}
              requirements={serializeRequirements(requirementItems)}
              tab={previewTab}
              title={title}
            />
          </div>
        }
        subheader={
          <section className="border-b border-outline-variant bg-surface-container-lowest px-space-lg py-2.5">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-space-md">
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-label-md text-on-surface-variant">
                <Link
                  className="hover:text-secondary"
                  href="/jobs"
                  onNavigate={(event) => {
                    if (dirty && !published) {
                      event.preventDefault();
                      setConfirmLeave(true);
                    }
                  }}
                >
                  Jobs
                </Link>
                <span className="text-outline">/</span>
                <span className="font-semibold text-on-surface">Create a job</span>
              </nav>
              <ol aria-label="Steps" className="flex flex-wrap items-center gap-1">
                {STEPS.map((item, index) => {
                  const current = index === step;
                  const done = index < step;
                  const reachable = index <= reached;
                  return (
                    <li className="flex items-center gap-1" key={item.title}>
                      {index > 0 ? <span className="h-px w-4 bg-outline-variant sm:w-6" /> : null}
                      <button
                        aria-current={current ? "step" : undefined}
                        className={cn(
                          "flex items-center gap-2 rounded-full px-2.5 py-1 text-left transition-colors",
                          current ? "bg-secondary-fixed" : reachable ? "hover:bg-surface-container-low" : "",
                          !reachable ? "cursor-default opacity-60" : "",
                        )}
                        disabled={!reachable || busy}
                        onClick={() => goTo(index as Step)}
                        title={item.hint}
                        type="button"
                      >
                        <span
                          className={cn(
                            "flex size-6 shrink-0 items-center justify-center rounded-full text-label-sm font-bold",
                            current || done
                              ? "bg-secondary text-on-secondary"
                              : "border border-outline-variant text-on-surface-variant",
                          )}
                        >
                          {done ? <Icon className="text-[15px]" name="check" /> : index + 1}
                        </span>
                        <span
                          className={cn(
                            "hidden text-label-md md:inline",
                            current ? "font-semibold text-on-surface" : "text-on-surface-variant",
                          )}
                        >
                          {item.title}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
        }
      />
    </form>
  );
}

function RoleStep({
  title,
  titleError,
  onTitle,
  description,
  descriptionError,
  onDescription,
  editorKey,
  requirementItems,
  requirementsError,
  onRequirements,
  dirty,
  onCopy,
}: {
  title: string;
  titleError: string;
  onTitle: (value: string) => void;
  description: string;
  descriptionError: string;
  onDescription: (value: string) => void;
  editorKey: number;
  requirementItems: string[];
  requirementsError: string;
  onRequirements: (items: string[]) => void;
  dirty: boolean;
  onCopy: (job: JobListItem) => void;
}) {
  return (
    <>
      <div>
        <h1 className="text-headline-lg font-bold tracking-tight text-on-surface">Create a job</h1>
        <p className="mt-1 text-body-md text-on-surface-variant">
          Three short steps: describe the role, set up screening, then review and publish. The
          preview on the right shows what candidates will see.
        </p>
      </div>

      <CopyFromJob dirty={dirty} onCopy={onCopy} />

      <div>
        <Input
          error={titleError}
          helper={`Shown at the top of the apply page. ${title.trim().length}/${TITLE_MAX}`}
          id="job-title"
          label="Job title"
          labelExtra={
            <InfoTip label="the job title">
              Shown at the top of the apply page and in your jobs list. Use the title candidates
              search for, not an internal code.
              <TipExample>&ldquo;Senior Backend Engineer&rdquo;, not &ldquo;ENG-L4-BE&rdquo;</TipExample>
            </InfoTip>
          }
          maxLength={TITLE_MAX}
          onChange={(event) => onTitle(event.target.value)}
          placeholder="e.g. Senior Backend Engineer"
          required
          type="text"
          value={title}
        />
      </div>

      <RichTextEditor
        error={descriptionError}
        id="job-description"
        key={editorKey}
        label="About the role"
        labelExtra={
          <InfoTip label="the job description">
            <TipTitle>Public, and read by the AI for context</TipTitle>
            Describe the team, the day-to-day work and the stack. It appears on the apply page.
            The AI reads it to understand the role, but scores the resume against your
            requirements.
            <span className="mt-2 block">
              Don&apos;t mention age, gender, religion, nationality, marital status or similar.
              The description is checked and blocked if it does.
            </span>
          </InfoTip>
        }
        onChange={onDescription}
        placeholder="Describe the team, mission, daily responsibilities and technical stack…"
        required
        value={description}
      />

      <RequirementsEditor
        error={requirementsError}
        id="job-requirements"
        items={requirementItems}
        label={
          <>
            Requirements <span className="text-error" aria-hidden>*</span>
            <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-secondary-fixed px-2 py-0.5 text-label-sm font-semibold text-on-secondary-fixed">
              <span className="size-1.5 rounded-full bg-secondary" />
              Used for scoring
            </span>
            <InfoTip label="requirements">
              <TipTitle>What the AI checks every resume for</TipTitle>
              One requirement per line. The AI looks for evidence of each in the resume and
              scores the match. Be specific and checkable, and put the most important first.
              <TipExample>
                ✓ &ldquo;3+ years building REST APIs in Python&rdquo;
                <br />✗ &ldquo;Strong backend skills&rdquo;
              </TipExample>
              <span className="mt-2 block">
                Candidates see this list on the apply page. Deal-breakers the candidate can answer
                directly (location, work permit) work better as job conditions in the next step.
              </span>
            </InfoTip>
          </>
        }
        onChange={onRequirements}
      />
    </>
  );
}

function CopyFromJob({ dirty, onCopy }: { dirty: boolean; onCopy: (job: JobListItem) => void }) {
  const jobsQuery = useJobs();
  const [pending, setPending] = useState<JobListItem | null>(null);
  const jobs = jobsQuery.data ?? [];
  if (jobs.length === 0) {
    return null;
  }

  function choose(id: string) {
    const job = jobs.find((item) => item.id === id);
    if (!job) {
      return;
    }
    if (dirty) {
      setPending(job);
    } else {
      onCopy(job);
    }
  }

  return (
    <div className="rounded-lg border border-outline-variant bg-surface-container-low p-3">
      <label className="flex flex-wrap items-center gap-2 text-label-md text-on-surface">
        <Icon className="text-[18px] text-secondary" name="content_copy" />
        Start from a previous job
        <InfoTip label="starting from a previous job">
          Copies the title, description, requirements, conditions and questions from a job you
          posted before. Everything stays editable, and the original job isn&apos;t changed.
        </InfoTip>
        <select
          className="min-w-0 flex-1 rounded-md border border-outline-variant bg-surface-container-lowest px-2 py-1 text-body-sm"
          onChange={(event) => {
            choose(event.target.value);
            event.target.value = "";
          }}
          value=""
        >
          <option value="">Choose a job…</option>
          {jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
              {job.status === "closed" ? " (closed)" : ""}
            </option>
          ))}
        </select>
      </label>
      {pending ? (
        <div className="mt-2 flex flex-wrap items-center gap-2" role="alert">
          <span className="text-body-sm text-on-surface">
            Replace what you&apos;ve entered with &ldquo;{pending.title}&rdquo;?
          </span>
          <Button
            onClick={() => {
              onCopy(pending);
              setPending(null);
            }}
            type="button"
            variant="secondary"
          >
            Replace
          </Button>
          <Button onClick={() => setPending(null)} type="button" variant="outline">
            Cancel
          </Button>
        </div>
      ) : null}
    </div>
  );
}
