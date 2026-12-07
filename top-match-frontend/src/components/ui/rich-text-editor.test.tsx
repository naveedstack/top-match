import type { Editor } from "@tiptap/react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RichTextEditor } from "@/components/ui/rich-text-editor";

afterEach(cleanup);

// Holds the value in state and re-renders on every change, like the job forms do.
function Harness({ error }: { error?: string }) {
  const [value, setValue] = useState("<p>Initial</p>");
  return (
    <>
      <RichTextEditor
        error={error}
        id="description"
        label="Job Overview"
        onChange={setValue}
        placeholder="Describe the role"
        value={value}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

async function mountedEditor(): Promise<Editor> {
  // TipTap stores the instance on its contenteditable element.
  const element = await waitFor(() => {
    const node = document.getElementById("description") as (HTMLElement & { editor?: Editor }) | null;
    expect(node?.editor).toBeTruthy();
    return node as HTMLElement & { editor: Editor };
  });
  return element.editor;
}

describe("RichTextEditor", () => {
  it("does not reconfigure the editor when the parent re-renders on each keystroke", async () => {
    render(<Harness />);
    const editor = await mountedEditor();
    const setOptions = vi.spyOn(editor, "setOptions");

    for (const word of [" one", " two", " three"]) {
      act(() => {
        editor.commands.insertContentAt(editor.state.doc.content.size - 1, word);
      });
    }

    expect(screen.getByTestId("value").textContent).toBe("<p>Initial one two three</p>");
    // Reconfiguring flushes pending DOM input into a new transaction, which re-renders the
    // parent again: the "Maximum update depth exceeded" loop while typing.
    expect(setOptions).not.toHaveBeenCalled();
  });

  it("shows the active format on the toolbar", async () => {
    render(<Harness />);
    const editor = await mountedEditor();
    const bold = screen.getByRole("button", { name: "Bold" });
    expect(bold.getAttribute("aria-pressed")).toBe("false");

    act(() => {
      editor.commands.selectAll();
    });
    fireEvent.click(bold);

    await waitFor(() => expect(bold.getAttribute("aria-pressed")).toBe("true"));
    expect(screen.getByTestId("value").textContent).toBe("<p><strong>Initial</strong></p>");
  });

  it("updates the editor attributes when the error changes", async () => {
    const { rerender } = render(<Harness />);
    const editor = await mountedEditor();
    expect(editor.view.dom.getAttribute("aria-invalid")).toBe("false");

    rerender(<Harness error="Required" />);

    await waitFor(() => expect(editor.view.dom.getAttribute("aria-invalid")).toBe("true"));
  });
});
