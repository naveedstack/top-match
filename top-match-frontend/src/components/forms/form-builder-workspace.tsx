"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useId, useState, type ReactNode } from "react";

import { FieldEditor, StandardFieldEditor, USAGE_TAG_CLASS } from "@/components/forms/field-editor";
import { FieldNotices, inputClass, IssueNote } from "@/components/forms/form-builder-controls";
import { Icon } from "@/components/icon";
import { InfoTip, TipExample, TipTitle } from "@/components/ui/info-tip";
import { cn } from "@/lib/cn";
import {
  CONDITION_PRESETS,
  FIELD_KINDS,
  PRESET_ORDER,
  USAGE_TAG,
  describeRule,
  fieldIcon,
  finalizeFields,
  isConditionField,
  kindLabel,
  kindOf,
  newConditionField,
  newField,
  settleField,
  usageOf,
  withKind,
  type BuiltInPreset,
  type FieldKind,
  type FieldUsage,
} from "@/lib/condition-presets";
import { fromLayout, itemId, layoutItems, moveItem, type LayoutItem } from "@/lib/form-layout";
import { fieldIssue, type FieldIssue } from "@/lib/form-validation";
import {
  MAX_CONDITIONS,
  MAX_FILE_FIELDS,
  MAX_FORM_FIELDS,
  standardLabel,
  type FormField,
  type FormWarning,
  type GuardrailError,
  type StandardField,
  type StandardFieldConfig,
  type StandardFields,
} from "@/types/forms";

/** The form as it would look with the open editor's unsaved changes, for the live preview. */
export type BuilderDraft = {
  highlightId: string;
  fields: FormField[];
  standard: StandardFields;
};

type OpenEditor =
  | { mode: "new"; field: FormField; fromTemplate: boolean }
  | { mode: "field"; id: string; field: FormField }
  | { mode: "standard"; key: StandardField; config: StandardFieldConfig };

type FormBuilderWorkspaceProps = {
  fields: FormField[];
  onChange: (fields: FormField[]) => void;
  standard: StandardFields;
  onStandardChange: (standard: StandardFields) => void;
  disabled?: boolean;
  // Problems that block saving; null fieldId = a form-wide limit.
  issues?: FieldIssue[];
  // Warnings from the last save or check (age proxies, salary history). They never block.
  warnings?: FormWarning[];
  // Guardrail errors from the last save or check, keyed by field id, "email" or "resume".
  blocked?: GuardrailError[];
  // Called with the unsaved draft while a field editor is open, and null once it closes.
  onDraftChange?: (draft: BuilderDraft | null) => void;
};

const STANDARD_DETAIL: Record<StandardField, { icon: string; detail: string }> = {
  email: { icon: "mail", detail: "Email · identifies the application" },
  resume: { icon: "picture_as_pdf", detail: "PDF only, max 5 MB · the file the AI scores" },
};

/** Marks the open field editor, so a page can scroll to it when the recruiter tries to move on. */
export const OPEN_EDITOR_SELECTOR = "[data-open-editor]";

export function FormBuilderWorkspace({
  fields,
  onChange,
  standard,
  onStandardChange,
  disabled = false,
  issues = [],
  warnings = [],
  blocked = [],
  onDraftChange,
}: FormBuilderWorkspaceProps) {
  const [open, setOpenState] = useState<OpenEditor | null>(null);
  const [editorIssue, setEditorIssue] = useState("");
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const items = layoutItems(fields, standard);
  const resumeIndex = items.findIndex((item) => item.kind === "standard" && item.key === "resume");
  const issueById = Object.fromEntries(
    issues.filter((item) => item.fieldId).map((item) => [item.fieldId as string, item.message]),
  );
  const formIssues = issues.filter((item) => !item.fieldId);
  const conditionCount = fields.filter(isConditionField).length;
  const plainCount = fields.length - conditionCount;
  const locked = disabled || open !== null;

  function setOpen(next: OpenEditor | null) {
    setOpenState(next);
    setEditorIssue("");
    onDraftChange?.(next ? draftFor(next) : null);
    if (next && next.mode !== "new") {
      focusOpenEditor();
    }
  }

  function draftFor(next: OpenEditor): BuilderDraft {
    if (next.mode === "new") {
      return { highlightId: next.field.id, fields: [...fields, next.field], standard };
    }
    if (next.mode === "field") {
      return {
        highlightId: next.id,
        fields: fields.map((item) => (item.id === next.id ? next.field : item)),
        standard,
      };
    }
    return { highlightId: next.key, fields, standard: { ...standard, [next.key]: next.config } };
  }

  /** Why each usage is unavailable for `field` because a limit is reached. */
  function limitsFor(selfId: string | null): Partial<Record<FieldUsage, string>> {
    const others = fields.filter((item) => item.id !== selfId);
    const conditions = others.filter(isConditionField).length;
    const plain = others.length - conditions;
    const limits: Partial<Record<FieldUsage, string>> = {};
    if (conditions >= MAX_CONDITIONS) {
      const full = `You've reached ${MAX_CONDITIONS} knock-out and points questions.`;
      limits.knockout = full;
      limits.points = full;
    }
    if (plain >= MAX_FORM_FIELDS) {
      limits.collect = `You've reached ${MAX_FORM_FIELDS} collected fields.`;
    }
    return limits;
  }

  function fileLimitReached(selfId: string | null): boolean {
    return fields.filter((item) => item.type === "file" && item.id !== selfId).length >= MAX_FILE_FIELDS;
  }

  /** The first problem with the field being saved, or "". */
  function checkField(field: FormField, selfId: string | null): string {
    const limit = limitsFor(selfId)[usageOf(field)];
    if (limit) {
      return `${limit} Choose another way to use this answer, or remove one first.`;
    }
    if (field.type === "file" && fileLimitReached(selfId)) {
      return `A form can have at most ${MAX_FILE_FIELDS} file uploads.`;
    }
    return fieldIssue(finalizeFields([settleField(field)])[0]);
  }

  function setItems(next: LayoutItem[]) {
    const layout = fromLayout(next, standard);
    onChange(layout.fields);
    onStandardChange(layout.standard);
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }
    const from = items.findIndex((item) => itemId(item) === active.id);
    const to = items.findIndex((item) => itemId(item) === over.id);
    setItems(moveItem(items, from, to));
  }

  function save() {
    if (!open) {
      return;
    }
    if (open.mode === "standard") {
      onStandardChange({ ...standard, [open.key]: open.config });
      setOpen(null);
      return;
    }
    const message = checkField(open.field, open.mode === "field" ? open.id : null);
    if (message) {
      setEditorIssue(message);
      return;
    }
    const settled = settleField(open.field);
    if (open.mode === "new") {
      onChange([...fields, settled]);
      setOpen(null);
      scrollToRow(settled.id);
      return;
    }
    onChange(fields.map((item) => (item.id === open.id ? settled : item)));
    setOpen(null);
  }

  function updateOpen(next: OpenEditor) {
    setOpenState(next);
    setEditorIssue("");
    onDraftChange?.(draftFor(next));
  }

  return (
    <section aria-labelledby="form-heading" className="flex min-w-0 max-w-full flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-headline-md font-bold text-on-surface" id="form-heading">
            Application form
          </h2>
          <InfoTip label="the application form">
            <TipTitle>Everything candidates fill in, in this order</TipTitle>
            Add a question, choose how its answer is used, then drag the{" "}
            <Icon className="align-middle text-[14px]" name="drag_indicator" /> handle to reorder.
            Email and resume are always required, but you can move and reword them.
            <span className="mt-2 block">
              Order is only what candidates see. Knock-out questions are always checked before the
              resume is scored, wherever they sit.
            </span>
            <TipExample>e.g. Work authorization (Knocks out) · Email · Resume · Portfolio link</TipExample>
          </InfoTip>
        </div>
        <p className="mt-0.5 flex flex-wrap gap-x-3 text-body-sm text-on-surface-variant">
          <span>
            {conditionCount} of {MAX_CONDITIONS} knock-out / points
          </span>
          <span>
            {plainCount} of {MAX_FORM_FIELDS} collected
          </span>
        </p>
      </div>

      {formIssues.map((item) => (
        <IssueNote key={item.message} message={item.message} />
      ))}

      {!disabled ? (
        <Composer
          busy={open !== null && open.mode !== "new"}
          fileLimit={fileLimitReached(null)}
          issue={open?.mode === "new" ? editorIssue : ""}
          limits={open?.mode === "new" ? limitsFor(null) : {}}
          onCancel={() => setOpen(null)}
          onChange={(field, fromTemplate) => updateOpen({ mode: "new", field, fromTemplate })}
          onSave={save}
          open={open?.mode === "new" ? open : null}
        />
      ) : null}

      <DndContext collisionDetection={closestCenter} id={dndId} onDragEnd={onDragEnd} sensors={sensors}>
        <SortableContext items={items.map(itemId)} strategy={verticalListSortingStrategy}>
          <ol aria-label="Form fields" className="flex flex-col gap-2">
            {items.map((item, index) => {
              const id = itemId(item);
              const editing =
                open !== null &&
                ((open.mode === "field" && open.id === id) || (open.mode === "standard" && open.key === id));
              const rowBlocked = blocked.filter((entry) => entry.target === id);
              const rowWarnings = warnings.filter((entry) => entry.field_id === id);
              if (item.kind === "standard") {
                const config = open?.mode === "standard" && open.key === item.key ? open.config : null;
                return (
                  <SortableRow
                    blocked={rowBlocked}
                    canEdit={!disabled && open === null}
                    detail={STANDARD_DETAIL[item.key].detail}
                    dragDisabled={locked}
                    editor={
                      config ? (
                        <StandardFieldEditor
                          config={config}
                          fieldKey={item.key}
                          onChange={(next) => updateOpen({ mode: "standard", key: item.key, config: next })}
                        />
                      ) : null
                    }
                    editing={editing}
                    icon={STANDARD_DETAIL[item.key].icon}
                    id={id}
                    key={id}
                    label={standardLabel(standard, item.key)}
                    onCancel={() => setOpen(null)}
                    onEdit={() => setOpen({ mode: "standard", key: item.key, config: { ...standard[item.key] } })}
                    onSave={save}
                    tag={
                      <span className="rounded border border-outline-variant bg-surface-container px-1.5 py-0.5 text-label-sm font-medium text-on-surface-variant">
                        Always required
                      </span>
                    }
                    warnings={[]}
                  />
                );
              }
              const field = item.field;
              const usage = usageOf(field);
              const draft = open?.mode === "field" && open.id === field.id ? open.field : null;
              return (
                <SortableRow
                  blocked={rowBlocked}
                  canEdit={!disabled && open === null}
                  detail={rowDetail(field)}
                  dragDisabled={locked}
                  editor={
                    draft ? (
                      <FieldEditor
                        field={draft}
                        limits={limitsFor(field.id)}
                        onChange={(next) => updateOpen({ mode: "field", id: field.id, field: next })}
                      />
                    ) : null
                  }
                  editing={editing}
                  editorIssue={editing ? editorIssue : ""}
                  hint={
                    usage === "knockout" && resumeIndex >= 0 && index > resumeIndex
                      ? "Sits below the resume upload: people who fail it will have uploaded a resume for nothing. It's still checked before the resume is scored. Drag it higher to save them time."
                      : undefined
                  }
                  icon={fieldIcon(field)}
                  id={id}
                  issue={issueById[field.id]}
                  key={id}
                  label={field.label.trim() || "Untitled question"}
                  onCancel={() => setOpen(null)}
                  onDelete={() => onChange(fields.filter((entry) => entry.id !== field.id))}
                  onEdit={() => setOpen({ mode: "field", id: field.id, field })}
                  onSave={save}
                  tag={
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 text-label-sm font-semibold",
                        USAGE_TAG_CLASS[usage],
                      )}
                    >
                      {USAGE_TAG[usage]}
                    </span>
                  }
                  warnings={rowWarnings}
                />
              );
            })}
            <li className="flex items-center gap-3 rounded-lg border border-dashed border-outline-variant bg-surface-container-low px-3 py-2">
              <Icon className="text-[18px] text-on-surface-variant" name="verified_user" />
              <p className="text-body-sm text-on-surface-variant">
                <span className="font-semibold text-on-surface">Consent checkbox</span> · always last
                and required. Candidates agree to the privacy and AI screening notices.
              </p>
            </li>
          </ol>
        </SortableContext>
      </DndContext>
    </section>
  );
}

function rowDetail(field: FormField): string {
  const parts = [kindLabel(field)];
  if (isConditionField(field) && usageOf(field) !== "collect") {
    parts.push(
      `${field.condition.importance === "must" ? "Passes" : "Points for"}: ${describeRule(field)}`,
    );
  } else {
    parts.push(field.required ? "Required" : "Optional");
  }
  return parts.join(" · ");
}

/** Put the cursor in the first box of the editor that just opened. */
function focusOpenEditor() {
  window.requestAnimationFrame(() => {
    document
      .querySelector<HTMLInputElement>(`li${OPEN_EDITOR_SELECTOR} input[type=text]`)
      ?.focus({ preventScroll: true });
  });
}

function scrollToRow(id: string) {
  window.requestAnimationFrame(() => {
    document
      .querySelector<HTMLElement>(`[data-field-id="${id}"]`)
      ?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  });
}

function EditorActions({
  onCancel,
  onSave,
  saveLabel,
}: {
  onCancel: () => void;
  onSave: () => void;
  saveLabel: string;
}) {
  return (
    <div className="flex items-center justify-end gap-2 border-t border-surface-container pt-3">
      <button
        className="rounded-lg border border-outline-variant px-3 py-1.5 text-label-md text-on-surface hover:bg-surface-container-low"
        onClick={onCancel}
        type="button"
      >
        Cancel
      </button>
      <button
        className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-3 py-1.5 text-label-md text-on-secondary hover:opacity-90"
        onClick={onSave}
        type="button"
      >
        <Icon className="text-[16px]" name="check" />
        {saveLabel}
      </button>
    </div>
  );
}

function Composer({
  open,
  busy,
  issue,
  limits,
  fileLimit,
  onChange,
  onCancel,
  onSave,
}: {
  open: Extract<OpenEditor, { mode: "new" }> | null;
  // Another field is being edited.
  busy: boolean;
  issue: string;
  limits: Partial<Record<FieldUsage, string>>;
  fileLimit: boolean;
  onChange: (field: FormField, fromTemplate: boolean) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const [pending, setPending] = useState<BuiltInPreset | null>(null);
  const [place, setPlace] = useState("");
  const templateId = useId();
  const kind = open ? kindOf(open.field) : "";

  function chooseKind(value: FieldKind) {
    setPending(null);
    onChange(open ? withKind(open.field, value) : newField(value), false);
  }

  function chooseTemplate(preset: BuiltInPreset) {
    if (CONDITION_PRESETS[preset].place) {
      setPending(preset);
      setPlace("");
      return;
    }
    setPending(null);
    onChange(newConditionField(preset), true);
  }

  function applyPlace() {
    if (pending && place.trim()) {
      onChange(newConditionField(pending, place), true);
      setPending(null);
    }
  }

  const pendingPlace = pending ? CONDITION_PRESETS[pending].place : undefined;

  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-xl border bg-surface-bright p-4",
        open ? "border-secondary shadow-sm" : "border-dashed border-outline-variant",
        busy ? "opacity-60" : null,
      )}
      data-open-editor={open ? "" : undefined}
    >
      <div className="flex flex-wrap items-end gap-3">
        <p className="flex w-full items-center gap-1.5 text-label-sm font-bold tracking-wider text-on-surface uppercase">
          <Icon className="text-[16px] text-secondary" name="add_circle" />
          Add a field
        </p>
        <label className="block min-w-40 flex-1">
          <span className="mb-1 block text-label-sm font-semibold text-on-surface">Field type</span>
          <select
            className={inputClass}
            disabled={busy}
            onChange={(event) => chooseKind(event.target.value as FieldKind)}
            value={kind}
          >
            <option disabled value="">
              Choose a type…
            </option>
            {FIELD_KINDS.map((item) => (
              <option disabled={item.kind === "file" && fileLimit} key={item.kind} value={item.kind}>
                {item.label}
                {item.kind === "file" && fileLimit ? ` (max ${MAX_FILE_FIELDS})` : ""}
              </option>
            ))}
          </select>
        </label>
        <span className="pb-2 text-label-sm text-on-surface-variant">or</span>
        <div className="block min-w-40 flex-1">
          <span className="mb-1 flex items-center gap-1 text-label-sm font-semibold text-on-surface">
            <label htmlFor={templateId}>Use a template</label>
            <InfoTip label="templates">
              Common screening questions with the wording, options and passing answers filled in.
              Everything stays editable before you add it.
            </InfoTip>
          </span>
          <select
            className={inputClass}
            id={templateId}
            disabled={busy}
            onChange={(event) => chooseTemplate(event.target.value as BuiltInPreset)}
            value={pending ?? (open?.fromTemplate && isConditionField(open.field) ? open.field.condition.preset : "")}
          >
            <option disabled value="">
              Choose a template…
            </option>
            {PRESET_ORDER.map((preset) => (
              <option key={preset} value={preset}>
                {CONDITION_PRESETS[preset].title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {pending && pendingPlace ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="block min-w-0 flex-1">
            <span className="mb-1 block text-label-sm font-semibold text-on-surface">
              {pendingPlace} for {CONDITION_PRESETS[pending].title.toLowerCase()}
            </span>
            <input
              autoFocus
              className={inputClass}
              onChange={(event) => setPlace(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyPlace();
                }
              }}
              placeholder={pendingPlace === "Country" ? "e.g. Pakistan" : "e.g. Lahore"}
              type="text"
              value={place}
            />
          </label>
          <button
            className="rounded-lg bg-secondary px-3 py-1.5 text-label-md text-on-secondary disabled:opacity-50"
            disabled={!place.trim()}
            onClick={applyPlace}
            type="button"
          >
            Use template
          </button>
          <button
            className="rounded-lg border border-outline-variant px-3 py-1.5 text-label-md text-on-surface"
            onClick={() => setPending(null)}
            type="button"
          >
            Cancel
          </button>
        </div>
      ) : null}

      {open && !pending ? (
        <>
          <FieldEditor
            field={open.field}
            fromTemplate={open.fromTemplate}
            limits={limits}
            onChange={(field) => onChange(field, open.fromTemplate)}
          />
          <IssueNote message={issue} />
          <EditorActions onCancel={onCancel} onSave={onSave} saveLabel="Add field" />
        </>
      ) : null}
    </div>
  );
}

function SortableRow({
  id,
  icon,
  label,
  detail,
  tag,
  hint,
  issue,
  blocked,
  warnings,
  editing,
  editor,
  editorIssue = "",
  canEdit,
  dragDisabled,
  onEdit,
  onDelete,
  onSave,
  onCancel,
}: {
  id: string;
  icon: string;
  label: string;
  detail: string;
  tag: ReactNode;
  hint?: string;
  issue?: string;
  blocked: GuardrailError[];
  warnings: FormWarning[];
  editing: boolean;
  editor: ReactNode;
  editorIssue?: string;
  canEdit: boolean;
  dragDisabled: boolean;
  onEdit: () => void;
  onDelete?: () => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id, disabled: dragDisabled });
  const hasProblem = Boolean(issue) || blocked.length > 0;
  return (
    <li
      className={cn(
        "min-w-0 rounded-lg border bg-surface-container-lowest transition-shadow",
        editing ? "border-secondary shadow-md" : hasProblem ? "border-error" : "border-outline-variant",
        isDragging ? "relative z-10 shadow-lg" : null,
      )}
      data-field-id={id}
      data-open-editor={editing ? "" : undefined}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <div className="flex items-center gap-2 p-2.5">
        <button
          aria-label={`Reorder ${label}`}
          className={cn(
            "flex shrink-0 touch-none items-center rounded p-1 text-on-surface-variant",
            dragDisabled ? "cursor-not-allowed opacity-30" : "cursor-grab hover:bg-surface-container-low active:cursor-grabbing",
          )}
          disabled={dragDisabled}
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
        >
          <Icon className="text-[20px]" name="drag_indicator" />
        </button>
        <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-container text-secondary">
          <Icon className="text-[18px]" name={icon} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-label-lg font-semibold text-on-surface">{label}</p>
          <p className="truncate text-body-sm text-on-surface-variant">{detail}</p>
        </div>
        <div className="hidden shrink-0 sm:block">{tag}</div>
        {!editing ? (
          <div className="flex shrink-0 items-center">
            <button
              aria-label={`Edit ${label}`}
              className="rounded p-1 text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface disabled:opacity-30"
              disabled={!canEdit}
              onClick={onEdit}
              type="button"
            >
              <Icon className="text-[18px]" name="edit" />
            </button>
            {onDelete ? (
              <button
                aria-label={`Delete ${label}`}
                className="rounded p-1 text-on-surface-variant hover:bg-error-container/40 hover:text-error disabled:opacity-30"
                disabled={!canEdit}
                onClick={onDelete}
                type="button"
              >
                <Icon className="text-[18px]" name="delete_outline" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {editing ? (
        <div className="flex flex-col gap-3 border-t border-surface-container p-4">
          {editor}
          <IssueNote message={editorIssue} />
          <EditorActions onCancel={onCancel} onSave={onSave} saveLabel="Done" />
        </div>
      ) : (
        <>
          {hint ? (
            <p className="mx-2.5 mb-2.5 flex items-start gap-1.5 rounded-md bg-status-knocked-out-container px-2.5 py-1.5 text-body-sm text-status-knocked-out">
              <Icon className="mt-0.5 shrink-0 text-[15px]" name="info" />
              {hint}
            </p>
          ) : null}
          {hasProblem || warnings.length > 0 ? (
            <div className="px-2.5 pb-2.5 [&>*:first-child]:mt-0">
              <IssueNote message={issue} />
              <FieldNotices blocked={blocked} warnings={warnings} />
            </div>
          ) : null}
        </>
      )}
    </li>
  );
}
