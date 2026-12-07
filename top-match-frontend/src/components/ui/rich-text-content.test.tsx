import { cleanup, render } from "@testing-library/react";
import { Profiler, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { RichTextContent } from "@/components/ui/rich-text-content";

afterEach(cleanup);

describe("RichTextContent", () => {
  it("renders sanitized HTML", () => {
    const { container } = render(
      <RichTextContent html={'<p onclick="steal()">Hi <strong>there</strong></p><script>x()</script>'} />,
    );

    expect(container.innerHTML).toContain("<p>Hi <strong>there</strong></p>");
    expect(container.innerHTML).not.toContain("onclick");
    expect(container.innerHTML).not.toContain("script");
  });

  it("renders plain text as text", () => {
    const { container } = render(<RichTextContent html={"Line one\nLine two"} />);

    expect(container.querySelector("p")?.textContent).toBe("Line one\nLine two");
  });

  it("shows a new value in a single commit", () => {
    // The live job preview re-renders this on every keystroke. A second, effect-driven commit
    // per change is what piled up into "Maximum update depth exceeded" while typing.
    const commits: string[] = [];
    const tree = (html: string): ReactNode => (
      <Profiler id="content" onRender={(_id, phase) => commits.push(phase)}>
        <RichTextContent html={html} />
      </Profiler>
    );
    const { container, rerender } = render(tree("<p>One</p>"));
    commits.length = 0;

    rerender(tree("<p>Two</p>"));

    expect(commits).toEqual(["update"]);
    expect(container.innerHTML).toContain("<p>Two</p>");
  });
});
