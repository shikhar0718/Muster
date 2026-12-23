import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MarkdownRenderer, {
  extractMarkdownHeadings,
  stripInlineMarkdown,
} from "../components/common/MarkdownRenderer";
import {
  applyHighlightsToContainer,
  captureSelectionHighlight,
  clearHighlightsFromContainer,
  resolveHighlightOffsets,
} from "../lib/highlights";
import StudyReader from "../views/study/StudyReader";
import type { NoteHighlight } from "../types";

function makeHighlight(overrides: Partial<NoteHighlight> = {}): NoteHighlight {
  return {
    id: 1,
    target_type: "topic",
    target_id: 1,
    quote_text: "res.status(code) sets the HTTP status code",
    prefix_context: "",
    suffix_context: "",
    start_offset: -1,
    end_offset: -1,
    color: "amber",
    note: "",
    created_at: "2026-12-22T10:00:00Z",
    updated_at: "2026-12-22T10:00:00Z",
    ...overrides,
  };
}

describe("Markdown portable highlights and interactive note highlighting", () => {
  it("renders ==highlight== in prose while ignoring code blocks, equality checks, math, and === dividers", () => {
    const md = [
      "# ==Key== Concepts",
      "",
      "Always ==validate request status== before continuing.",
      "",
      "Do not turn `==inside inline code==` or a == b or Keep ===== inside prose into highlights.",
      "",
      "Section Divider",
      "=======",
      "",
      "```js",
      "if (a == b) return '==nope==';",
      "```",
    ].join("\n");

    expect(stripInlineMarkdown("==Key== Concepts")).toBe("Key Concepts");
    expect(extractMarkdownHeadings(md)).toEqual([
      { level: 1, text: "Key Concepts", id: "sec-1-key-concepts" },
    ]);

    const { container } = render(<MarkdownRenderer content={md} />);
    const marks = Array.from(container.querySelectorAll("mark.kb-md-mark"));
    expect(marks.map((m) => m.textContent)).toEqual(["Key", "validate request status"]);
    expect(container.querySelector("h1[id='sec-2-section-divider']")?.textContent).toBe("Section Divider");
    expect(container.querySelector("code mark")).toBeNull();
    expect(container.querySelector("pre mark")).toBeNull();
  });

  it("anchors highlights across inline markup & multiple lines, disambiguates duplicates, and unwraps without React errors", () => {
    const md = [
      "First `200 OK` means normal success.",
      "",
      "- **Line A:** `res.status(code)` sets the HTTP status code.",
      "- **Line B:** It returns the response object so you can chain.",
      "",
      "Later `200 OK` should never return for failures.",
    ].join("\n");

    // Context disambiguation chooses the SECOND "200 OK", not the first
    const secondOccurrence = makeHighlight({
      id: 42,
      quote_text: "200 OK",
      prefix_context: "Later ",
      suffix_context: " should never",
      color: "rose",
    });

    const multiLineHl = makeHighlight({
      id: 7,
      quote_text: "Line A: res.status(code) sets the HTTP status code.\nLine B: It returns the response object",
      color: "sage",
      note: "Remember chaining!",
    });

    const { container, rerender, unmount } = render(
      <MarkdownRenderer content={md} highlights={[multiLineHl, secondOccurrence]} />
    );

    const sageMarks = container.querySelectorAll('mark[data-kb-highlight-id="7"]');
    expect(sageMarks.length).toBeGreaterThan(2); // spans strong + code + plain text across bullets
    expect(
      Array.from(sageMarks)
        .map((m) => m.textContent)
        .join("")
    ).toContain("res.status(code)");

    const roseMarks = container.querySelectorAll('mark[data-kb-highlight-id="42"]');
    expect(roseMarks).toHaveLength(1);
    expect(roseMarks[0].closest("p")?.textContent).toContain("Later 200 OK");

    // Rapid update -> recolor -> remove -> change Markdown content -> unmount must not throw React DOM errors
    rerender(
      <MarkdownRenderer
        content={md}
        highlights={[{ ...multiLineHl, color: "sky" }]}
      />
    );
    expect(container.querySelectorAll('mark[data-kb-highlight-id="42"]')).toHaveLength(0);
    expect(container.querySelectorAll("mark.kb-highlight-sky").length).toBeGreaterThan(0);

    rerender(<MarkdownRenderer content="# Fresh note\n\nCompletely different text." highlights={[]} />);
    expect(screen.getByText(/Fresh note/i)).toBeInTheDocument();
    unmount();
  });

  it("captures DOM Range selections accurately and lets users highlight and manage marks in StudyReader", async () => {
    const user = userEvent.setup();
    const md = [
      "# Express Responses",
      "",
      "## Status Codes",
      "",
      "Important: res.status() does not send or finish the response by itself.",
    ].join("\n");

    const savedHighlights: NoteHighlight[] = [];
    const onCreateHighlight = vi.fn(async (draft) => {
      const created = makeHighlight({
        id: 101,
        ...draft,
        color: draft.color || "amber",
        note: draft.note || "",
      });
      savedHighlights.push(created);
      return created;
    });
    const onDeleteHighlight = vi.fn(async () => undefined);
    const scrollSpy = vi.fn();
    const origScroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollSpy;

    try {
      const { container, rerender } = render(
        <StudyReader
          doc={{
            id: 5,
            topic_id: 5,
            subject_id: 1,
            subject_name: "Backend",
            subject_color: "#2f6b5d",
            title: "Express Responses",
            note_file: "",
            abs_path: "",
            content: md,
          }}
          headings={extractMarkdownHeadings(md)}
          highlights={[]}
          onCreateHighlight={onCreateHighlight}
          onUpdateHighlight={vi.fn()}
          onDeleteHighlight={onDeleteHighlight}
          onStartFromTemplate={vi.fn()}
          onTriggerUpload={vi.fn()}
          onSwitchToEdit={vi.fn()}
        />
      );

      // Select text range inside the paragraph
      const article = container.querySelector("article") as HTMLElement;
      const para = Array.from(article.querySelectorAll("p")).find((p) =>
        p.textContent?.includes("res.status() does not send")
      ) as HTMLElement;
      const textNode = para.firstChild as Text;
      const start = textNode.data.indexOf("res.status()");
      const end = textNode.data.indexOf("by itself.") + "by itself.".length;

      const range = document.createRange();
      range.setStart(textNode, start);
      range.setEnd(textNode, end);
      range.getBoundingClientRect = () =>
        ({ left: 100, top: 220, right: 320, bottom: 240, width: 220, height: 20 } as DOMRect);

      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);

      fireEvent.mouseUp(para);

      const toolbar = await screen.findByRole("toolbar", { name: /Text highlight toolbar/i });
      const sageBtn = within(toolbar).getByRole("button", { name: /Highlight in Mint/i });
      await user.click(sageBtn);

      expect(onCreateHighlight).toHaveBeenCalledTimes(1);
      expect(onCreateHighlight.mock.calls[0][0].quote_text).toBe(
        "res.status() does not send or finish the response by itself."
      );
      expect(onCreateHighlight.mock.calls[0][0].color).toBe("sage");

      // Re-render StudyReader with persisted highlight and verify Marks sidebar jump & delete
      rerender(
        <StudyReader
          doc={{
            id: 5,
            topic_id: 5,
            subject_id: 1,
            subject_name: "Backend",
            subject_color: "#2f6b5d",
            title: "Express Responses",
            note_file: "",
            abs_path: "",
            content: md,
          }}
          headings={extractMarkdownHeadings(md)}
          highlights={[savedHighlights[0]]}
          onCreateHighlight={onCreateHighlight}
          onUpdateHighlight={vi.fn()}
          onDeleteHighlight={onDeleteHighlight}
          onStartFromTemplate={vi.fn()}
          onTriggerUpload={vi.fn()}
          onSwitchToEdit={vi.fn()}
        />
      );

      expect(container.querySelector("mark.kb-highlight-sage")).not.toBeNull();
      const aside = container.querySelector("aside") as HTMLElement;
      await user.click(within(aside).getByRole("button", { name: /Marks \(1\)/i }));

      const jumpBtn = within(aside).getByRole("button", {
        name: /res\.status\(\) does not send/i,
      });
      await user.click(jumpBtn);
      expect(scrollSpy).toHaveBeenCalledTimes(1);

      const removeBtn = within(aside).getByRole("button", { name: /Remove highlight/i });
      await user.click(removeBtn);
      expect(onDeleteHighlight).toHaveBeenCalledWith(101);
    } finally {
      window.getSelection()?.removeAllRanges();
      Element.prototype.scrollIntoView = origScroll;
    }
  });

  it("handles resolveHighlightOffsets and clearHighlightsFromContainer directly cleanly", () => {
    const offsets = resolveHighlightOffsets("abc target def target ghi", {
      quote_text: "target",
      prefix_context: "def ",
      suffix_context: " ghi",
      start_offset: 0,
      end_offset: 6,
    });
    expect(offsets).toEqual({ start: 15, end: 21 });

    const host = document.createElement("div");
    host.innerHTML = "<p>Alpha beta gamma delta</p>";
    const unmatched = applyHighlightsToContainer(host, [
      makeHighlight({ id: 1, quote_text: "beta gamma", color: "sky" }),
      makeHighlight({ id: 2, quote_text: "nonexistent text", color: "amber" }),
    ]);
    expect(unmatched).toEqual([2]);
    expect(host.querySelectorAll("mark.kb-highlight-sky")).toHaveLength(1);
    expect(captureSelectionHighlight(host, null)).toBeNull();

    clearHighlightsFromContainer(host);
    expect(host.querySelectorAll("mark")).toHaveLength(0);
    expect(host.firstChild?.textContent).toBe("Alpha beta gamma delta");
  });
});
