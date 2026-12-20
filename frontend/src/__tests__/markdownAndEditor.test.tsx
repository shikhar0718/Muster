import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MarkdownRenderer, {
  extractMarkdownHeadings,
  inspectMarkdownRenderSafety,
  MAX_RICH_RENDER_CHARS,
  MAX_SAFE_LINE_CHARS,
  stripInlineMarkdown,
} from "../components/common/MarkdownRenderer";
import StudyReader from "../views/study/StudyReader";
import StudyView from "../views/StudyView";

describe("Markdown rendering, TOC extraction, and unsaved editor guard", () => {
  it("strips Markdown/LaTeX delimiters cleanly for TOC headings and ignores fenced code", () => {
    expect(stripInlineMarkdown("**Binary** Search with `O(log n)` & [Guide](https://ex.com) #")).toBe(
      "Binary Search with O(log n) & Guide"
    );

    const md = [
      "# Matrix $A$ Eigenvalues",
      "```python",
      "# comment inside code block",
      "x = 1",
      "```",
      "## **Step 1**: [Overview](https://example.com) & `code`",
    ].join("\n");

    const headings = extractMarkdownHeadings(md);
    expect(headings).toEqual([
      { level: 1, text: "Matrix A Eigenvalues", id: "sec-1-matrix-a-eigenvalues" },
      { level: 2, text: "Step 1: Overview & code", id: "sec-2-step-1-overview-code" },
    ]);
  });

  it("renders KaTeX math, syntax-highlighted code, safe local images, and blocks javascript: URLs", () => {
    const md = [
      "For matrix $A$, vector $v \\neq 0$.",
      "",
      "```python",
      "def solve(x):",
      "    return x + 1",
      "```",
      "",
      "![PCA diagram](/api/notes/assets/Math/pca.png)",
      "",
      "[Evil Link](javascript:alert(1))",
    ].join("\n");

    const { container } = render(<MarkdownRenderer content={md} />);

    expect(container.querySelector(".katex")).not.toBeNull();
    expect(container.querySelector("code.hljs")).not.toBeNull();

    const img = screen.getByRole("img", { name: "PCA diagram" });
    expect(img).toHaveAttribute("src", "/api/notes/assets/Math/pca.png");

    expect(screen.queryByRole("link", { name: "Evil Link" })).not.toBeInTheDocument();
    expect(screen.getByText("Evil Link")).toBeInTheDocument();
  });

  it("tracks dirty state in StudyView editor and triggers onUnsavedChange", async () => {
    const user = userEvent.setup();
    const onUnsavedChange = vi.fn();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 3,
          topic_id: 10,
          subject_id: 1,
          subject_name: "Math",
          subject_color: "#2f6b5d",
          topic_name: "Linear Algebra",
          title: "Eigenvalues",
          note_file: "Math/Linear Algebra/eigenvalues.md",
          abs_path: "/tmp/notes/Math/Linear Algebra/eigenvalues.md",
          content: "# Eigenvalues\nInitial saved note.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(
      <StudyView
        studyKind="concept"
        studyId={3}
        studyMode="edit"
        onChangeMode={vi.fn()}
        onNavigate={vi.fn()}
        onRefresh={vi.fn()}
        showToast={vi.fn()}
        onUnsavedChange={onUnsavedChange}
      />
    );

    const textarea = await screen.findByPlaceholderText(/Write your detailed study notes/i);
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();

    await user.type(textarea, "\nExtra unsaved line");

    expect(screen.getAllByText("Unsaved changes").length).toBeGreaterThan(0);
    const lastArg = onUnsavedChange.mock.calls.at(-1)?.[0];
    expect(lastArg).not.toBeNull();
    expect(lastArg?.label).toContain("Eigenvalues");
  });

  it("switches ultra-long single-line blobs and oversized notes to safe plain-text preview without stalling", async () => {
    const user = userEvent.setup();
    const hydrationDump = `{"auth":"https://chatgpt.com","script":"$RC=1","pad":"${"x".repeat(
      MAX_SAFE_LINE_CHARS + 65_000
    )}"}`;
    const noteWithBlob = `# Express Response\n\nNormal intro paragraph.\n\n${hydrationDump}`;

    expect(inspectMarkdownRenderSafety(noteWithBlob)).toMatchObject({
      unsafe: true,
      reason: "long_line",
    });
    expect(extractMarkdownHeadings(noteWithBlob)).toEqual([]);

    const t0 = performance.now();
    render(<MarkdownRenderer content={noteWithBlob} />);
    expect(performance.now() - t0).toBeLessThan(1000);

    expect(
      screen.getByText(/Safe plain-text view active to keep the browser responsive/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Normal intro paragraph/i)).toBeInTheDocument();

    const expandBtn = screen.getByRole("button", { name: /Show Full Raw Text/i });
    await user.click(expandBtn);
    expect(screen.getByRole("button", { name: /Collapse Raw Text/i })).toBeInTheDocument();

    const hugeMultiLine = `${"# Line\n".repeat(Math.ceil((MAX_RICH_RENDER_CHARS + 1024) / 7))}`;
    expect(inspectMarkdownRenderSafety(hugeMultiLine)).toMatchObject({
      unsafe: true,
      reason: "length",
    });
  });

  it("keeps StudyReader Contents buttons synced with DOM heading IDs even when Setext --- headings exist", async () => {
    const user = userEvent.setup();
    const md = [
      "# Chapter 5 -- The Response",
      "",
      "## 2. `res.status(code)`",
      "",
      "res.status(code) sets status only.",
      "---------------------------------",
      "",
      "## 5. Redirects -- `res.redirect()`",
      "",
      "Redirect details.",
    ].join("\n");

    const scrollSpy = vi.fn();
    const origScroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollSpy;

    try {
      const { container } = render(
        <StudyReader
          doc={{
            id: 3,
            topic_id: 3,
            subject_id: 1,
            subject_name: "Backend",
            subject_color: "#2f6b5d",
            topic_name: "Express",
            title: "Chapter 5",
            note_file: "",
            abs_path: "",
            content: md,
          }}
          headings={extractMarkdownHeadings(md)}
          onStartFromTemplate={vi.fn()}
          onTriggerUpload={vi.fn()}
          onSwitchToEdit={vi.fn()}
        />
      );

      const tocAside = container.querySelector("aside");
      expect(tocAside).not.toBeNull();
      const targetBtn = within(tocAside as HTMLElement).getByRole("button", {
        name: "5. Redirects -- res.redirect()",
      });

      await user.click(targetBtn);

      expect(scrollSpy).toHaveBeenCalledTimes(1);
      expect((scrollSpy.mock.instances[0] as HTMLElement).textContent).toContain("5. Redirects");
      expect(targetBtn).toHaveAttribute("aria-current", "location");
    } finally {
      Element.prototype.scrollIntoView = origScroll;
    }
  });
});
