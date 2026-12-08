import { describe, expect, it } from "vitest";

import { parseRequirements, serializeRequirements } from "@/components/jobs/requirements-editor";
import {
  CUSTOM_KINDS,
  describeRule,
  finalizeFields,
  isConditionField,
  newConditionField,
  newCustomCondition,
  normalizeLegacyFields,
  newField,
  numberRule,
  passingAnswers,
  renameOption,
  settleField,
  usageOf,
  withImportance,
  withKind,
  withNumberRule,
  withUsage,
  type ConditionField,
} from "@/lib/condition-presets";
import { fromLayout, layoutItems, moveItem } from "@/lib/form-layout";
import { formFieldIssues } from "@/lib/form-validation";
import {
  newFormField,
  type ChoiceFormField,
  type FormField,
  type StandardFields,
} from "@/types/forms";

function labelled<T extends FormField>(field: T, label = "A question"): T {
  return { ...field, label };
}

function order(items: ReturnType<typeof layoutItems>): string[] {
  return items.map((item) => (item.kind === "standard" ? item.key : item.field.label));
}

describe("custom conditions", () => {
  it.each(CUSTOM_KINDS.map((item) => item.kind))("a new %s condition is valid once it has a question", (kind) => {
    const field = labelled(newCustomCondition(kind), "Do you have a driving licence?");

    expect(isConditionField(field)).toBe(true);
    expect(formFieldIssues(finalizeFields([field]))).toEqual([]);
  });

  it("asks for the question before anything else", () => {
    const [issue] = formFieldIssues(finalizeFields([newCustomCondition("yes_no")]));

    expect(issue.message).toBe("Write the question candidates will answer");
  });

  it("fills a blank candidate summary and knockout reason from the question", () => {
    const [field] = finalizeFields([labelled(newCustomCondition("yes_no"), "Can you drive?")]) as ConditionField[];

    expect(field.condition.summary).toBe("Can you drive?");
    expect(field.knockout?.reason).toBe("Does not meet: Can you drive?");
  });

  it("keeps a number condition's rule across importance changes", () => {
    const must = withNumberRule(newCustomCondition("number"), { direction: "at_most", value: 3 });
    const preferred = withImportance(must, "preferred");
    const back = withImportance(preferred, "must");

    expect(must.type === "number" && must.knockout).toEqual({ reason: "", max: 3 });
    expect(preferred.type === "number" && preferred.scoring).toEqual({
      weight: 1,
      target: 3,
      direction: "at_most",
    });
    expect(back.type === "number" && numberRule(back)).toEqual({ direction: "at_most", value: 3 });
  });

  it("never makes multiple choice a knockout", () => {
    const field = withImportance(newCustomCondition("checkboxes"), "must");

    expect(field.condition.importance).toBe("preferred");
    expect(field.knockout).toBeNull();
  });

  it("describes rules in plain words", () => {
    expect(describeRule(newConditionField("work_mode"))).toBe("Onsite");
    expect(describeRule(newConditionField("english_level"))).toBe("Professional or better");
    expect(describeRule(newConditionField("expected_salary"))).toBe("Expected salary up to PKR 200,000");
    expect(describeRule(withNumberRule(newCustomCondition("number"), { direction: "at_least", value: 3 }))).toBe(
      "At least 3",
    );
  });
});

describe("renaming options", () => {
  it("keeps a passing option passing under its new text", () => {
    const field = newCustomCondition("radio") as ChoiceFormField & ConditionField;
    const renamed = renameOption(renameOption(field, 0, "Yes, I"), 0, "Yes, I can");

    expect(passingAnswers(renamed)).toEqual(["Yes, I can"]);
  });

  it("keeps a scored option's points under its new text", () => {
    const field = newCustomCondition("checkboxes") as ChoiceFormField & ConditionField;
    const renamed = renameOption(field, 0, "Figma");

    expect(renamed.scoring?.option_scores).toEqual({ Figma: 1 });
  });
});

describe("legacy fields", () => {
  it("become custom conditions where they screen, in their stored order", () => {
    const text = labelled(newFormField("text"), "Portfolio");
    const knockout = {
      ...(labelled(newFormField("radio"), "Can you relocate?") as ChoiceFormField),
      knockout: { reason: "Will not relocate", allowed_values: ["Option 1"] },
    };
    const scored = {
      ...(labelled(newFormField("checkboxes"), "Tools") as ChoiceFormField),
      scoring: { weight: 2, option_scores: { "Option 1": 1 } },
    };

    const [first, second, third] = normalizeLegacyFields([text, knockout, scored]);

    expect(first).toBe(text);
    expect(isConditionField(second) && second.condition).toEqual({
      preset: "custom",
      importance: "must",
      summary: "Can you relocate?",
    });
    expect(isConditionField(third) && third.condition.importance).toBe("preferred");
  });

  it("turn info-only conditions into plain collected fields", () => {
    const info = withImportance(newConditionField("work_mode"), "info");

    const [field] = normalizeLegacyFields([info]);

    expect(isConditionField(field)).toBe(false);
    expect(usageOf(field)).toBe("collect");
    expect(field.label).toBe(info.label);
  });
});

describe("how an answer is used", () => {
  it("turns a plain question into a knockout and back", () => {
    const field = labelled(newField("yes_no"), "Can you drive?");
    const knockout = withUsage(field, "knockout");

    expect(usageOf(knockout)).toBe("knockout");
    expect(knockout.type === "radio" && passingAnswers(knockout)).toEqual(["Yes"]);

    const collected = settleField(withUsage(knockout, "collect"));
    expect(isConditionField(collected)).toBe(false);
    expect(collected.type === "radio" && collected.knockout).toBeNull();
  });

  it("keeps a template's passing answers when switched to collect and back", () => {
    const template = newConditionField("work_mode");
    const back = withUsage(withUsage(template, "collect"), "knockout") as ConditionField;

    expect(back.condition.preset).toBe("work_mode");
    expect(back.type !== "number" && passingAnswers(back)).toEqual(["Onsite"]);
  });

  it("never screens text or file answers, or knocks out on multiple choice", () => {
    expect(usageOf(withUsage(newField("text"), "knockout"))).toBe("collect");
    expect(usageOf(withUsage(newField("file"), "points"))).toBe("collect");
    expect(usageOf(withUsage(newField("checkboxes"), "knockout"))).toBe("collect");
    expect(usageOf(withUsage(newField("checkboxes"), "points"))).toBe("points");
  });

  it("keeps the wording when the type changes", () => {
    const field = withUsage(labelled(newField("radio"), "Which shift?"), "points");
    const changed = withKind(field, "number");

    expect(changed.label).toBe("Which shift?");
    expect(changed.type).toBe("number");
    expect(usageOf(changed)).toBe("points");
    expect(usageOf(withKind(field, "text"))).toBe("collect");
  });
});

describe("issues", () => {
  it("are pinned to the field that has them", () => {
    const good = labelled(newFormField("text"));
    const bad = { ...(labelled(newFormField("radio")) as ChoiceFormField), options: ["Same", "Same"] };

    expect(formFieldIssues([good, bad])).toEqual([
      { fieldId: bad.id, message: "A question has the same option twice" },
    ]);
  });
});

describe("email and resume placement", () => {
  const condition = labelled(newConditionField("work_mode"), "Work mode");
  const fields: FormField[] = [condition, labelled(newFormField("text"), "Portfolio")];
  const at = (email: number, resume: number): StandardFields => ({
    email: { position: email },
    resume: { position: resume, label: "Your CV" },
  });

  it("defaults to email then resume at the top, conditions included in the order", () => {
    expect(order(layoutItems(fields, at(0, 1)))).toEqual(["email", "resume", "Work mode", "Portfolio"]);
  });

  it("can put resume directly above email", () => {
    const moved = moveItem(layoutItems(fields, at(0, 1)), 1, 0);
    const { standard } = fromLayout(moved, at(0, 1));

    expect(standard.email.position).toBe(1);
    expect(standard.resume.position).toBe(0);
    expect(order(layoutItems(fields, standard))).toEqual(["resume", "email", "Work mode", "Portfolio"]);
  });

  it("drags a field anywhere and keeps the wording", () => {
    const items = layoutItems(fields, at(0, 1));
    const moved = moveItem(items, 3, 0);
    const back = fromLayout(moved, at(0, 1));

    expect(order(moved)).toEqual(["Portfolio", "email", "resume", "Work mode"]);
    expect(back.fields.map((field) => field.label)).toEqual(["Portfolio", "Work mode"]);
    expect(back.standard).toEqual({ email: { position: 1 }, resume: { position: 2, label: "Your CV" } });
  });

  it("puts positions past the end last, email first on a tie", () => {
    expect(order(layoutItems(fields, at(9, 9)))).toEqual(["Work mode", "Portfolio", "email", "resume"]);
  });
});

describe("requirements", () => {
  it("parse bullets and numbers, and save as a bullet list", () => {
    const items = parseRequirements("- Python\n* FastAPI\n\n2. PostgreSQL\n• Docker");

    expect(items).toEqual(["Python", "FastAPI", "PostgreSQL", "Docker"]);
    expect(serializeRequirements([...items, "  "])).toBe("- Python\n- FastAPI\n- PostgreSQL\n- Docker");
  });
});
