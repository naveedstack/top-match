import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { FormBuilderWorkspace, type BuilderDraft } from "@/components/forms/form-builder-workspace";
import { RequirementsEditor } from "@/components/jobs/requirements-editor";
import { NumberInput } from "@/components/ui/number-input";
import {
  isConditionField,
  newConditionField,
  passingAnswers,
  usageOf,
} from "@/lib/condition-presets";
import {
  DEFAULT_STANDARD_FIELDS,
  newFormField,
  type FormField,
  type StandardFields,
} from "@/types/forms";

afterEach(cleanup);

describe("NumberInput", () => {
  function Harness({ allowEmpty = false }: { allowEmpty?: boolean }) {
    const [value, setValue] = useState<number | null>(1);
    return (
      <>
        <NumberInput aria-label="n" allowEmpty={allowEmpty} max={10} min={0.5} onChange={setValue} value={value} />
        <output>{String(value)}</output>
      </>
    );
  }

  it("lets the box be cleared and retyped without snapping back", () => {
    render(<Harness />);
    const input = screen.getByLabelText("n");

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "" } });
    expect((input as HTMLInputElement).value).toBe("");
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.change(input, { target: { value: "0." } });
    fireEvent.change(input, { target: { value: "0.5" } });

    expect((input as HTMLInputElement).value).toBe("0.5");
    expect(screen.getByRole("status").textContent).toBe("0.5");
  });

  it("clamps to the range and shows the committed value on blur", () => {
    render(<Harness />);
    const input = screen.getByLabelText("n");

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "25" } });
    fireEvent.blur(input);

    expect((input as HTMLInputElement).value).toBe("10");
  });
});

describe("RequirementsEditor", () => {
  function Harness() {
    const [items, setItems] = useState<string[]>([""]);
    return (
      <>
        <RequirementsEditor id="req" items={items} label="Requirements" onChange={setItems} />
        <output>{JSON.stringify(items)}</output>
      </>
    );
  }

  it("adds a row on Enter and splits a pasted list into rows", () => {
    render(<Harness />);
    const first = screen.getByLabelText("Requirement 1");

    fireEvent.change(first, { target: { value: "Python" } });
    fireEvent.keyDown(first, { key: "Enter" });
    fireEvent.paste(screen.getByLabelText("Requirement 2"), {
      clipboardData: { getData: () => "- FastAPI\n- PostgreSQL" },
    });

    expect(JSON.parse(screen.getByRole("status").textContent ?? "")).toEqual([
      "Python",
      "FastAPI",
      "PostgreSQL",
    ]);
  });
});

describe("FormBuilderWorkspace", () => {
  const state: { fields: FormField[]; standard: StandardFields; draft: BuilderDraft | null } = {
    fields: [],
    standard: DEFAULT_STANDARD_FIELDS,
    draft: null,
  };

  function Harness({
    initial = [{ ...newFormField("text"), label: "Portfolio" }],
    standard: initialStandard = DEFAULT_STANDARD_FIELDS,
  }: {
    initial?: FormField[];
    standard?: StandardFields;
  }) {
    const [fields, setFields] = useState<FormField[]>(initial);
    const [standard, setStandard] = useState<StandardFields>(initialStandard);
    state.fields = fields;
    state.standard = standard;
    return (
      <FormBuilderWorkspace
        fields={fields}
        onChange={setFields}
        onDraftChange={(draft) => {
          state.draft = draft;
        }}
        onStandardChange={setStandard}
        standard={standard}
      />
    );
  }

  function list() {
    return screen.getByRole("list", { name: "Form fields" });
  }

  it("composes a knock-out question, then lists it as a row", () => {
    render(<Harness />);

    fireEvent.change(screen.getByLabelText("Field type"), { target: { value: "radio" } });
    fireEvent.click(screen.getByRole("radio", { name: "Knock out" }));
    fireEvent.change(screen.getByPlaceholderText(/driving licence/), {
      target: { value: "Which city are you in?" },
    });
    fireEvent.change(screen.getByLabelText("Option 1"), { target: { value: "Lahore" } });
    fireEvent.click(screen.getByLabelText("Option 2 passes"));
    expect(state.draft?.highlightId).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add field" }));

    const field = state.fields[1];
    expect(isConditionField(field) && field.condition.preset).toBe("custom");
    expect(field.type !== "number" && field.type !== "text" && field.type !== "file" && passingAnswers(field)).toEqual([
      "Lahore",
      "Option 2",
    ]);
    expect(within(list()).getByText("Which city are you in?")).toBeTruthy();
    expect(within(list()).getByText("Knocks out")).toBeTruthy();
    expect(state.draft).toBeNull();
  });

  it("checks the field before adding it", () => {
    render(<Harness />);

    fireEvent.change(screen.getByLabelText("Field type"), { target: { value: "yes_no" } });
    fireEvent.click(screen.getByRole("button", { name: "Add field" }));

    expect(screen.getByRole("alert").textContent).toContain("Every field needs a label");
    expect(state.fields).toHaveLength(1);
  });

  it("offers only the uses a type supports", () => {
    render(<Harness />);

    fireEvent.change(screen.getByLabelText("Field type"), { target: { value: "checkboxes" } });
    expect(screen.getByRole("radio", { name: "Knock out" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("radio", { name: "Add points" })).toHaveProperty("disabled", false);

    fireEvent.change(screen.getByLabelText("Field type"), { target: { value: "text" } });
    expect(screen.getByRole("radio", { name: "Knock out" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("radio", { name: "Add points" })).toHaveProperty("disabled", true);
  });

  it("asks the recruiter to check a template's passing answers", () => {
    render(<Harness />);

    fireEvent.change(screen.getByLabelText(/Use a template/), { target: { value: "work_mode" } });

    expect(screen.getByText(/Check the passing answers/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add field" }));
    expect(usageOf(state.fields[1])).toBe("knockout");
  });

  it("edits a row in place and locks the others meanwhile", () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Edit Portfolio" }));
    expect(screen.getByRole("button", { name: "Edit Email address" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Reorder Email address" })).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByDisplayValue("Portfolio"), { target: { value: "Portfolio link" } });
    expect(state.fields[0].label).toBe("Portfolio");
    expect(state.draft?.fields[0].label).toBe("Portfolio link");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(state.fields[0].label).toBe("Portfolio link");
    expect(screen.getByRole("button", { name: "Edit Email address" })).toHaveProperty("disabled", false);
  });

  it("discards changes on cancel", () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Edit Portfolio" }));
    fireEvent.change(screen.getByDisplayValue("Portfolio"), { target: { value: "Something else" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(state.fields[0].label).toBe("Portfolio");
    expect(state.draft).toBeNull();
  });

  it("rewords email and resume but keeps them required", () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Edit Resume" }));
    fireEvent.change(screen.getByPlaceholderText("Resume"), { target: { value: "Your CV" } });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(state.standard.resume).toEqual({ position: 1, label: "Your CV" });
    expect(within(list()).getByText("Your CV")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete Your CV" })).toBeNull();
  });

  it("hints when a knock-out question sits below the resume", () => {
    const knockout = newConditionField("work_mode");
    render(<Harness initial={[knockout]} standard={{ email: { position: 0 }, resume: { position: 1 } }} />);

    expect(screen.getByText(/Sits below the resume upload/)).toBeTruthy();
  });
});
