import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";
import CommandSearchModal from "../components/common/CommandSearchModal";
import { buildDocumentTitle, buildRouteUrl, parseRoute } from "../lib/routes";

function jsonResp(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Theme switching, keyboard navigation, and SPA URL routing", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    window.history.replaceState(null, "", "/");
  });

  it("round-trips SPA routes and Needs Review flags cleanly", () => {
    const daily = parseRoute("/daily/2026-12-19");
    expect(daily).toMatchObject({ view: "daily", date: "2026-12-19" });
    expect(buildRouteUrl(daily)).toBe("/daily/2026-12-19");
    expect(buildDocumentTitle(daily)).toBe("Muster · Daily (2026-12-19)");

    const reviewSearch = parseRoute("/search", "?q=eigen&review=1");
    expect(reviewSearch).toMatchObject({ view: "search", query: "eigen", needsReview: true });
    expect(buildRouteUrl(reviewSearch)).toBe("/search?q=eigen&review=1");

    const studyEdit = parseRoute("/study/concept/7", "?mode=edit");
    expect(studyEdit).toMatchObject({
      view: "study",
      studyKind: "concept",
      studyId: 7,
      studyMode: "edit",
    });
    expect(buildRouteUrl(studyEdit)).toBe("/study/concept/7?mode=edit");
  });

  it("navigates CommandSearchModal results with ArrowDown + Enter and closes on Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onNavigate = vi.fn();

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResp({
        topics: [
          {
            id: 42,
            subject_id: 1,
            subject_name: "CS",
            subject_color: "#2f6b5d",
            name: "Dijkstra",
            concept_count: 2,
            mastered_count: 1,
            resource_count: 0,
            log_count: 1,
          },
        ],
        concepts: [],
        logs: [],
      })
    );

    render(<CommandSearchModal open onClose={onClose} onNavigate={onNavigate} />);

    const input = screen.getByLabelText("Search knowledge base");
    await user.type(input, "Dij");

    await screen.findByText(/2 concepts/i);
    await user.keyboard("{ArrowDown}{Enter}");

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith("topic", { topicId: 42 });

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("toggles light/dark theme in App, persists to localStorage, and guards '/' over open modals", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/time")) {
        return jsonResp({ today: "2026-12-19", source: "ntp:mock" });
      }
      if (url.includes("/api/subjects")) {
        return jsonResp({ subjects: [] });
      }
      if (url.includes("/api/topics")) {
        return jsonResp({ topics: [] });
      }
      if (url.includes("/api/dashboard")) {
        return jsonResp({
          today: "2026-12-19",
          time_verified: true,
          stats: {
            subjects: 0,
            topics: 0,
            concepts: 0,
            mastered_concepts: 0,
            needs_review_concepts: 0,
            learning_days: 0,
            logs: 0,
            streak_days: 0,
            weekly_minutes: 0,
            total_minutes: 0,
          },
          today_overview: {
            date: "2026-12-19",
            logs: [],
            standalone_concepts: [],
            summary: {
              entry_count: 0,
              topic_count: 0,
              concept_count: 0,
              total_minutes: 0,
            },
          },
          recent_days: [],
          review_concepts: [],
          recent_topics: [],
        });
      }
      if (url.includes("/api/daily/days")) {
        return jsonResp({ days: [] });
      }
      return jsonResp({});
    });

    render(<App />);

    await screen.findByText(/Build your second brain/i);

    const themeBtn = screen.getByRole("button", { name: /toggle light or dark theme/i });
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    await user.click(themeBtn);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("kb_theme")).toBe("dark");

    // Open New Subject modal, then press '/' -> CommandSearchModal must NOT open on top of the modal
    await user.click(screen.getByRole("button", { name: /Create First Subject/i }));
    expect(screen.getByRole("dialog", { name: /Create New Subject/i })).toBeInTheDocument();

    await user.keyboard("/");
    expect(screen.queryByRole("dialog", { name: "Command search" })).not.toBeInTheDocument();
  });
});
