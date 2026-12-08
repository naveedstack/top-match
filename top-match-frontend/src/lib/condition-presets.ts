import {
  newFormField,
  type ChoiceFormField,
  type ConditionImportance,
  type ConditionPreset,
  type FormField,
  type JobCondition,
  type NumberFormField,
  type SalaryRange,
} from "@/types/forms";

export type ConditionField = (NumberFormField | ChoiceFormField) & { condition: JobCondition };

export type ScaleDirection = "at_least" | "at_most";

/** Every preset except "custom", which the recruiter builds from scratch. */
export type BuiltInPreset = Exclude<ConditionPreset, "custom">;

/** Question types a custom condition can use. Yes/no is a radio with fixed options. */
export type CustomKind = "yes_no" | "radio" | "dropdown" | "checkboxes" | "number";

export const CUSTOM_KINDS: Array<{ kind: CustomKind; label: string; icon: string; hint: string }> = [
  {
    kind: "yes_no",
    label: "Yes / No",
    icon: "rule",
    hint: "e.g. Do you have a valid driving licence?",
  },
  {
    kind: "radio",
    label: "Single choice",
    icon: "radio_button_checked",
    hint: "Candidate picks one option. You choose which options pass.",
  },
  {
    kind: "dropdown",
    label: "Dropdown",
    icon: "arrow_drop_down_circle",
    hint: "Like single choice, better for long option lists.",
  },
  {
    kind: "checkboxes",
    label: "Multiple choice",
    icon: "check_box",
    hint: "Candidate ticks several. Scored only (Preferred or Info), never a knockout.",
  },
  {
    kind: "number",
    label: "Number",
    icon: "pin",
    hint: "e.g. How many days a week can you come to the office? Pass at least / at most a value.",
  },
];

export const ENGLISH_LEVELS = ["Basic", "Conversational", "Professional", "Fluent"];
export const NOTICE_PERIODS = [
  "Immediately",
  "Within 2 weeks",
  "Within 1 month",
  "Within 2 months",
  "More than 2 months",
];

// Presets whose options are a fixed, ordered scale, and which end of it passes.
export const ORDERED_SCALES: Partial<
  Record<ConditionPreset, { levels: string[]; direction: ScaleDirection; label: string }>
> = {
  english_level: { levels: ENGLISH_LEVELS, direction: "at_least", label: "Minimum level" },
  notice_period: { levels: NOTICE_PERIODS, direction: "at_most", label: "Latest start" },
};

export const IMPORTANCE_LABEL: Record<ConditionImportance, string> = {
  must: "Must",
  preferred: "Preferred",
  info: "Info only",
};

export const IMPORTANCE_HINT: Record<ConditionImportance, string> = {
  must: "Knockout: any other answer stops the application before the resume is scored. You can still move someone forward by hand.",
  preferred: "Adds to the answers score. Nobody is knocked out.",
  info: "Only collected for you to read. No effect on screening.",
};

const YES_NO = ["Yes", "No"];
const DEFAULT_SALARY: SalaryRange = { currency: "PKR", min: 100_000, max: 200_000 };

type PresetTemplate = {
  label: string;
  summary: string;
  reason: string;
  options: string[];
  passing: string[];
};

type PresetDefinition = {
  title: string;
  icon: string;
  // Asked once when the preset is added; written into the question text.
  place?: "Country" | "City";
  template: (place: string) => PresetTemplate;
};

function yesNo(label: string, summary: string, reason: string): PresetTemplate {
  return { label, summary, reason, options: YES_NO, passing: ["Yes"] };
}

function levelsFrom(levels: string[], threshold: string, direction: ScaleDirection): string[] {
  const index = levels.indexOf(threshold);
  return direction === "at_least" ? levels.slice(index) : levels.slice(0, index + 1);
}

export const CONDITION_PRESETS: Record<BuiltInPreset, PresetDefinition> = {
  work_authorization: {
    title: "Work authorization",
    icon: "badge",
    place: "Country",
    template: (country) =>
      yesNo(
        `Can you legally work in ${country}?`,
        `Legally authorized to work in ${country}`,
        `Not authorized to work in ${country}`,
      ),
  },
  location: {
    title: "Location",
    icon: "location_on",
    place: "City",
    template: (city) => ({
      label: `Are you based in ${city} or willing to relocate?`,
      summary: `Based in ${city} or willing to relocate`,
      reason: `Not based in or relocating to ${city}`,
      options: [`Based in ${city}`, `Willing to relocate to ${city}`, "Neither"],
      passing: [`Based in ${city}`, `Willing to relocate to ${city}`],
    }),
  },
  work_mode: {
    title: "Work mode",
    icon: "apartment",
    template: () => ({
      label: "Which work arrangement can you commit to?",
      summary: "Able to work onsite",
      reason: "Cannot work onsite",
      options: ["Onsite", "Hybrid", "Remote"],
      passing: ["Onsite"],
    }),
  },
  working_hours: {
    title: "Working hours",
    icon: "schedule",
    template: () =>
      yesNo(
        "Can you work USA/UK shift hours?",
        "Available for USA/UK shift hours",
        "Not available for USA/UK shift hours",
      ),
  },
  english_level: {
    title: "English level",
    icon: "translate",
    template: () => ({
      label: "What is your English level?",
      summary: "Professional English or better",
      reason: "English level below Professional",
      options: ENGLISH_LEVELS,
      passing: levelsFrom(ENGLISH_LEVELS, "Professional", "at_least"),
    }),
  },
  notice_period: {
    title: "Notice period",
    icon: "event_available",
    template: () => ({
      label: "When could you start?",
      summary: "Able to start within 1 month",
      reason: "Cannot start within 1 month",
      options: NOTICE_PERIODS,
      passing: levelsFrom(NOTICE_PERIODS, "Within 1 month", "at_most"),
    }),
  },
  expected_salary: {
    title: "Expected salary",
    icon: "payments",
    template: () => ({
      label: "What is your expected monthly salary?",
      summary: "Expected salary within the role's range",
      reason: "Expected salary above the range",
      options: [],
      passing: [],
    }),
  },
  credential: {
    title: "Degree, license or certification",
    icon: "workspace_premium",
    template: () =>
      yesNo(
        "Do you hold the required degree, license or certification?",
        "Holds the required degree, license or certification",
        "Missing the required degree, license or certification",
      ),
  },
  travel: {
    title: "Travel",
    icon: "flight",
    template: () =>
      yesNo(
        "Are you able to travel for this role?",
        "Able to travel for work",
        "Unable to travel for work",
      ),
  },
};

export const PRESET_ORDER = Object.keys(CONDITION_PRESETS) as BuiltInPreset[];

const CUSTOM_TITLE = "Custom condition";

/** Display name for a condition's card and messages. */
export function conditionTitle(field: ConditionField): string {
  const preset = field.condition.preset;
  return preset === "custom" ? CUSTOM_TITLE : CONDITION_PRESETS[preset].title;
}

export function conditionIcon(field: ConditionField): string {
  const preset = field.condition.preset;
  if (preset !== "custom") {
    return CONDITION_PRESETS[preset].icon;
  }
  return field.type === "number" ? "pin" : field.type === "checkboxes" ? "check_box" : "tune";
}

export function isConditionField(field: FormField): field is ConditionField {
  return (
    (field.type === "number" ||
      field.type === "dropdown" ||
      field.type === "radio" ||
      field.type === "checkboxes") &&
    field.condition != null
  );
}

/** A blank condition the recruiter builds: their question, their options, their passing answers. */
export function newCustomCondition(kind: CustomKind): ConditionField {
  const base = { id: crypto.randomUUID(), label: "", help_text: "", required: true };
  if (kind === "number") {
    return {
      ...base,
      type: "number",
      min: null,
      max: null,
      integer_only: false,
      condition: { preset: "custom", importance: "must", summary: "" },
      knockout: { reason: "", min: 1 },
      scoring: null,
    };
  }
  if (kind === "checkboxes") {
    const options = ["Option 1", "Option 2", "Option 3"];
    return {
      ...base,
      type: "checkboxes",
      options,
      condition: { preset: "custom", importance: "preferred", summary: "" },
      knockout: null,
      scoring: { weight: 1, option_scores: { [options[0]]: 1 } },
    };
  }
  const options = kind === "yes_no" ? [...YES_NO] : ["Option 1", "Option 2"];
  return {
    ...base,
    type: kind === "dropdown" ? "dropdown" : "radio",
    options,
    condition: { preset: "custom", importance: "must", summary: "" },
    knockout: { reason: "", allowed_values: [options[0]] },
    scoring: null,
  };
}

/** A new must condition from a preset. `place` fills the country or city, when the preset has one. */
export function newConditionField(preset: BuiltInPreset, place = ""): ConditionField {
  const template = CONDITION_PRESETS[preset].template(place.trim());
  const base = { id: crypto.randomUUID(), label: template.label, help_text: "", required: true };
  const condition: JobCondition = { preset, importance: "must", summary: template.summary };
  if (preset === "expected_salary") {
    return {
      ...base,
      type: "number",
      min: 0,
      max: null,
      integer_only: true,
      condition: { ...condition, salary: DEFAULT_SALARY },
      knockout: { reason: template.reason, max: DEFAULT_SALARY.max },
    };
  }
  return {
    ...base,
    type: preset in ORDERED_SCALES ? "dropdown" : "radio",
    options: [...template.options],
    condition,
    knockout: { reason: template.reason, allowed_values: [...template.passing] },
  };
}

/** Answers that meet a choice condition, read from its knockout or scoring. */
export function passingAnswers(field: ChoiceFormField): string[] {
  if (field.knockout) {
    return field.knockout.allowed_values;
  }
  if (field.scoring) {
    return field.options.filter((option) => (field.scoring?.option_scores[option] ?? 0) >= 1);
  }
  return [];
}

function defaultPassing(field: ChoiceFormField): string[] {
  const scale = field.condition ? ORDERED_SCALES[field.condition.preset] : undefined;
  if (scale) {
    const middle = scale.levels[Math.floor(scale.levels.length / 2)];
    return levelsFrom(scale.levels, middle, scale.direction);
  }
  return field.options.slice(0, 1);
}

function choiceRules(
  field: ChoiceFormField,
  importance: ConditionImportance,
  passing: string[],
  reason: string,
  weight: number,
): Pick<ChoiceFormField, "knockout" | "scoring"> {
  if (importance === "must") {
    return { knockout: { reason, allowed_values: passing }, scoring: null };
  }
  if (importance === "preferred") {
    const optionScores = Object.fromEntries(field.options.map((option) => [option, passing.includes(option) ? 1 : 0]));
    return { knockout: null, scoring: { weight, option_scores: optionScores } };
  }
  return { knockout: null, scoring: null };
}

function numberRules(
  importance: ConditionImportance,
  salary: SalaryRange,
  reason: string,
  weight: number,
): Pick<NumberFormField, "knockout" | "scoring"> {
  if (importance === "must") {
    return { knockout: { reason, max: salary.max }, scoring: null };
  }
  if (importance === "preferred") {
    return { knockout: null, scoring: { weight, target: salary.max, direction: "at_most" } };
  }
  return { knockout: null, scoring: null };
}

export type NumberRule = { direction: ScaleDirection; value: number };

const DEFAULT_NUMBER_RULE: NumberRule = { direction: "at_least", value: 1 };

/** The pass rule of a custom number condition, read from its knockout or scoring. */
export function numberRule(field: NumberFormField): NumberRule {
  if (field.knockout) {
    if (field.knockout.min != null) {
      return { direction: "at_least", value: field.knockout.min };
    }
    if (field.knockout.max != null) {
      return { direction: "at_most", value: field.knockout.max };
    }
  }
  if (field.scoring) {
    return { direction: field.scoring.direction ?? "at_least", value: field.scoring.target };
  }
  return DEFAULT_NUMBER_RULE;
}

function customNumberRules(
  importance: ConditionImportance,
  rule: NumberRule,
  reason: string,
  weight: number,
): Pick<NumberFormField, "knockout" | "scoring"> {
  if (importance === "must") {
    const limit = rule.direction === "at_least" ? { min: rule.value } : { max: rule.value };
    return { knockout: { reason, ...limit }, scoring: null };
  }
  if (importance === "preferred") {
    return { knockout: null, scoring: { weight, target: rule.value, direction: rule.direction } };
  }
  return { knockout: null, scoring: null };
}

function rebuild(
  field: ConditionField,
  importance: ConditionImportance,
  passing: string[] | null,
  salary: SalaryRange | null,
  rule: NumberRule | null = null,
): ConditionField {
  const summary = field.condition.summary.trim();
  const reason = field.knockout?.reason || (summary ? `Does not meet: ${summary}` : "");
  const weight = field.scoring?.weight ?? 1;
  // Multiple choice is scored, never a knockout.
  const level = field.type === "checkboxes" && importance === "must" ? "preferred" : importance;
  const condition = { ...field.condition, importance: level };
  if (field.type === "number" && field.condition.preset !== "expected_salary") {
    return {
      ...field,
      required: true,
      condition,
      ...customNumberRules(level, rule ?? numberRule(field), reason, weight),
    };
  }
  if (field.type === "number") {
    const range = salary ?? field.condition.salary ?? DEFAULT_SALARY;
    return {
      ...field,
      required: true,
      condition: { ...condition, salary: range },
      ...numberRules(level, range, reason, weight),
    };
  }
  const current = passingAnswers(field);
  const answers = passing ?? (current.length > 0 ? current : defaultPassing(field));
  return {
    ...field,
    required: true,
    condition,
    ...choiceRules(field, level, answers, reason, weight),
  };
}

/** Set a custom number condition's rule: pass at least, or at most, a value. */
export function withNumberRule(field: ConditionField, rule: NumberRule): ConditionField {
  return rebuild(field, field.condition.importance, null, null, rule);
}

/** Switch importance: must is a knockout, preferred is scored, info has neither. */
export function withImportance(field: ConditionField, importance: ConditionImportance): ConditionField {
  return rebuild(field, importance, null, null);
}

/** Set which answers meet a choice condition, keeping its importance. */
export function withPassing(field: ConditionField, passing: string[]): ConditionField {
  return rebuild(field, field.condition.importance, passing, null);
}

/** Set the salary range; the knockout and scoring follow its maximum. */
export function withSalary(field: ConditionField, salary: SalaryRange): ConditionField {
  return rebuild(field, field.condition.importance, null, salary);
}

export function withReason(field: ConditionField, reason: string): ConditionField {
  if (field.type === "number") {
    return field.knockout ? { ...field, knockout: { ...field.knockout, reason } } : field;
  }
  return field.knockout ? { ...field, knockout: { ...field.knockout, reason } } : field;
}

export function withWeight(field: ConditionField, weight: number): ConditionField {
  if (field.type === "number") {
    return field.scoring ? { ...field, scoring: { ...field.scoring, weight } } : field;
  }
  return field.scoring ? { ...field, scoring: { ...field.scoring, weight } } : field;
}

/** Set the minimum (or latest) passing level of an ordered scale. */
export function withThreshold(field: ConditionField, threshold: string): ConditionField {
  const scale = ORDERED_SCALES[field.condition.preset];
  if (!scale) {
    return field;
  }
  return withPassing(field, levelsFrom(scale.levels, threshold, scale.direction));
}

/** The level a scale condition passes from (at_least) or up to (at_most). */
export function thresholdOf(field: ChoiceFormField): string {
  const scale = field.condition ? ORDERED_SCALES[field.condition.preset] : undefined;
  if (!scale) {
    return "";
  }
  const passing = passingAnswers(field);
  const source = passing.length > 0 ? passing : defaultPassing(field);
  const indexes = source.map((item) => scale.levels.indexOf(item)).filter((index) => index >= 0);
  const index = scale.direction === "at_least" ? Math.min(...indexes) : Math.max(...indexes);
  return scale.levels[index] ?? "";
}

/** Candidate-facing summaries of the must conditions, in form order. */
export function beforeYouApply(fields: FormField[]): string[] {
  return fields
    .filter(isConditionField)
    .filter((field) => field.condition.importance === "must")
    // A blank summary is saved as the question, so preview it the same way.
    .map((field) => field.condition.summary.trim() || field.label.trim())
    .filter(Boolean);
}

export function validateCondition(field: ConditionField): string {
  const name = field.label || conditionTitle(field);
  if (!field.condition.summary.trim()) {
    return `${name} needs a summary for candidates`;
  }
  if (field.type === "number" && field.condition.preset === "custom") {
    const rule = numberRule(field);
    if (field.condition.importance === "preferred" && !(rule.value > 0)) {
      return `${name} needs a value above zero to score against`;
    }
  }
  const salary = field.condition.salary;
  if (field.type === "number" && salary) {
    if (!/^[A-Z]{3}$/.test(salary.currency)) {
      return `${name} needs a three-letter currency code, such as PKR`;
    }
    if (!(salary.max > 0) || salary.min < 0 || salary.min > salary.max) {
      return `${name} needs a salary range with min at or below max`;
    }
  }
  if (field.type !== "number" && field.condition.importance !== "info" && passingAnswers(field).length === 0) {
    return `${name} needs at least one answer that meets it`;
  }
  return "";
}

/** Fill what the recruiter may leave blank: the candidate summary and the knockout reason. */
export function finalizeFields(fields: FormField[]): FormField[] {
  return fields.map((field) => {
    if (!isConditionField(field)) {
      return field;
    }
    const summary = field.condition.summary.trim() || field.label.trim();
    const next = { ...field, condition: { ...field.condition, summary } } as ConditionField;
    if (next.knockout && !next.knockout.reason.trim()) {
      return { ...next, knockout: { ...next.knockout, reason: `Does not meet: ${summary}` } } as ConditionField;
    }
    return next;
  });
}

/** Strip a condition back to a plain field that is only collected. */
function plainField(field: FormField): FormField {
  if (field.type === "text" || field.type === "file") {
    return field;
  }
  return { ...field, condition: null, knockout: null, scoring: null } as FormField;
}

/**
 * Older jobs could make any question a knockout or scored; those become custom conditions (a
 * knockout is must, scoring is preferred). Info-only conditions become plain fields: in the
 * builder "Just collect it" is a plain field. The stored order is kept.
 */
export function normalizeLegacyFields(fields: FormField[]): FormField[] {
  return fields.map((field): FormField => {
    if (isConditionField(field)) {
      return field.condition.importance === "info" ? plainField(field) : field;
    }
    if (field.type === "text" || field.type === "file") {
      return field;
    }
    const knockout = field.type === "checkboxes" ? null : field.knockout ?? null;
    if (!knockout && !field.scoring) {
      return field;
    }
    const importance: ConditionImportance = knockout ? "must" : "preferred";
    const condition: JobCondition = { preset: "custom", importance, summary: field.label };
    return knockout
      ? ({ ...field, required: true, condition, scoring: null } as ConditionField)
      : ({ ...field, required: true, condition, knockout: null } as ConditionField);
  });
}

// --- how a field's answer is used ---------------------------------------------------------

/** Knock out = must condition, add points = preferred condition, collect = plain field. */
export type FieldUsage = "knockout" | "points" | "collect";

export const USAGE_LABEL: Record<FieldUsage, string> = {
  knockout: "Knock out",
  points: "Add points",
  collect: "Just collect it",
};

export const USAGE_TAG: Record<FieldUsage, string> = {
  knockout: "Knocks out",
  points: "Adds points",
  collect: "Collected",
};

export const USAGE_HINT: Record<FieldUsage, string> = {
  knockout:
    "Anyone whose answer doesn't pass is stopped before the resume is scored. You can still move them forward by hand.",
  points: "A good answer adds to the answers score. Nobody is knocked out.",
  collect: "Saved for you to read on the candidate's page. No effect on screening.",
};

export function usageOf(field: FormField): FieldUsage {
  if (!isConditionField(field)) {
    return "collect";
  }
  const importance = field.condition.importance;
  return importance === "must" ? "knockout" : importance === "preferred" ? "points" : "collect";
}

/** Why a field type cannot be used this way, or "" when it can. */
export function usageBlockedReason(type: FormField["type"], usage: FieldUsage): string {
  if (usage === "collect") {
    return "";
  }
  if (type === "text" || type === "file") {
    return "Text and file answers can't be checked automatically, so they are only collected.";
  }
  if (type === "checkboxes" && usage === "knockout") {
    return "Multiple choice can add points but can't knock anyone out.";
  }
  return "";
}

/**
 * Switch how a field is used. Collect keeps the condition as info-only while editing, so the
 * passing answers and template come back if the recruiter switches again; `settleField` drops it.
 */
export function withUsage(field: FormField, usage: FieldUsage): FormField {
  if (usageBlockedReason(field.type, usage) || field.type === "text" || field.type === "file") {
    return field;
  }
  if (usage === "collect") {
    return isConditionField(field) ? withImportance(field, "info") : field;
  }
  const base: ConditionField = isConditionField(field)
    ? field
    : ({
        ...field,
        condition: { preset: "custom", importance: "info", summary: "" },
        knockout: null,
        scoring: null,
      } as ConditionField);
  return withImportance(base, usage === "knockout" ? "must" : "preferred");
}

/** The field as it is saved: a "Just collect it" field has no condition. */
export function settleField(field: FormField): FormField {
  return usageOf(field) === "collect" ? plainField(field) : field;
}

/** Field kinds the builder offers. Yes / No is single choice with fixed options. */
export type FieldKind = CustomKind | "text" | "file";

export const FIELD_KINDS: Array<{ kind: FieldKind; label: string; icon: string }> = [
  { kind: "yes_no", label: "Yes / No", icon: "rule" },
  { kind: "radio", label: "Single choice", icon: "radio_button_checked" },
  { kind: "dropdown", label: "Dropdown", icon: "arrow_drop_down_circle" },
  { kind: "checkboxes", label: "Multiple choice", icon: "check_box" },
  { kind: "number", label: "Number", icon: "pin" },
  { kind: "text", label: "Text", icon: "title" },
  { kind: "file", label: "File upload", icon: "attach_file" },
];

export function isYesNo(field: FormField): boolean {
  return (
    field.type === "radio" &&
    field.options.length === 2 &&
    field.options[0] === "Yes" &&
    field.options[1] === "No"
  );
}

export function kindOf(field: FormField): FieldKind {
  return isYesNo(field) ? "yes_no" : field.type;
}

export function kindLabel(field: FormField): string {
  const kind = kindOf(field);
  return FIELD_KINDS.find((item) => item.kind === kind)?.label ?? field.type;
}

export function fieldIcon(field: FormField): string {
  if (isConditionField(field) && field.condition.preset !== "custom") {
    return CONDITION_PRESETS[field.condition.preset].icon;
  }
  const kind = kindOf(field);
  return FIELD_KINDS.find((item) => item.kind === kind)?.icon ?? "help";
}

/** A new, blank field the recruiter fills in. It starts as "Just collect it". */
export function newField(kind: FieldKind): FormField {
  if (kind === "yes_no") {
    return { ...(newFormField("radio") as ChoiceFormField), options: [...YES_NO] };
  }
  const field = newFormField(kind);
  return field.type === "checkboxes" ? { ...field, options: ["Option 1", "Option 2", "Option 3"] } : field;
}

/** Change a draft's kind, keeping what the recruiter wrote and, where it fits, how it is used. */
export function withKind(field: FormField, kind: FieldKind): FormField {
  const next = { ...newField(kind), id: field.id, label: field.label, help_text: field.help_text };
  const usage = usageOf(field);
  return usageBlockedReason(next.type, usage) ? next : withUsage(next, usage);
}

/** Keep knockout and scoring pointing at the same options after the option list changes. */
export function withOptions<T extends ChoiceFormField>(field: T, options: string[]): T {
  const next: T = { ...field, options };
  if (field.knockout) {
    next.knockout = {
      ...field.knockout,
      allowed_values: field.knockout.allowed_values.filter((value) => options.includes(value)),
    };
  }
  if (field.scoring) {
    next.scoring = {
      ...field.scoring,
      option_scores: Object.fromEntries(
        Object.entries(field.scoring.option_scores).filter(([option]) => options.includes(option)),
      ),
    };
  }
  return next;
}

/** Rename one option; a passing or scored option stays passing or scored under its new text. */
export function renameOption<T extends ChoiceFormField>(field: T, index: number, value: string): T {
  const previous = field.options[index];
  const next: T = { ...field, options: field.options.map((item, at) => (at === index ? value : item)) };
  if (field.knockout) {
    next.knockout = {
      ...field.knockout,
      allowed_values: field.knockout.allowed_values.map((item) => (item === previous ? value : item)),
    };
  }
  if (field.scoring && previous in field.scoring.option_scores) {
    const scores = { ...field.scoring.option_scores };
    const points = scores[previous];
    delete scores[previous];
    scores[value] = points;
    next.scoring = { ...field.scoring, option_scores: scores };
  }
  return next;
}

/** "Option N" with the smallest N not already used. */
export function nextOptionLabel(options: string[]): string {
  let number = options.length + 1;
  while (options.includes(`Option ${number}`)) {
    number += 1;
  }
  return `Option ${number}`;
}

/** The rule in plain words, for the review step: what passes (must) or earns points (preferred). */
export function describeRule(field: ConditionField): string {
  if (field.type === "number") {
    const salary = field.condition.salary;
    if (salary) {
      return `Expected salary up to ${salary.currency} ${salary.max.toLocaleString("en-US")}`;
    }
    const rule = numberRule(field);
    return `${rule.direction === "at_least" ? "At least" : "At most"} ${rule.value.toLocaleString("en-US")}`;
  }
  const scale = ORDERED_SCALES[field.condition.preset];
  if (scale) {
    return `${thresholdOf(field)} ${scale.direction === "at_least" ? "or better" : "or sooner"}`;
  }
  const passing = passingAnswers(field);
  return passing.length > 0 ? passing.join(" / ") : "No answers ticked";
}
