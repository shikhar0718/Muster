import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import JournalDateCalendar from "../components/common/JournalDateCalendar";
import LogDailyModal from "../components/modals/LogDailyModal";
import EditDailyModal from "../components/modals/EditDailyModal";
import { parseOptionalDurationMinutes } from "../lib/date";
import type { DailyLog, Subject, Topic } from "../types";

const SAMPLE_SUBJECT: Subject = {
  id: 1,
  name: "Computer Science",
  color: "#2f6b5d",
  topic_count: 1,
  concept_count: 0,
  log_count: 0,
};

const SAMPLE_TOPIC: Topic = {
  id: 10,
  subject_id: 1,
  subject_name: "Computer Science",
  subject_color: "#2f6b5d",
  name: "Graph Theory",
  concept_count: 0,
  mastered_count: 0,
  resource_count: 0,
  log_count: 0,
};

describe("Calendar future-date disabling and duration validation", () => {
  it("disables days after serverToday in JournalDateCalendar and allows selecting valid days", async () => {
    const user = userEvent.setup();
    const onSelectDate = vi.fn();
    const onMonthChange = vi.fn();

    render(
      <JournalDateCalendar
        value="2026-12-19"
        serverToday="2026-12-19"
        activeMap={{
          "2026-12-18": { date: "2026-12-18", entry_count: 1, topic_names: "Graph Theory" },
        }}
        themeMode="light"
        onSelectDate={onSelectDate}
        onMonthChange={onMonthChange}
      />
    );

    const day18 = screen.getByRole("gridcell", { name: "18" });
    const day20 = screen.getByRole("gridcell", { name: "20" });

    expect(day20).toBeDisabled();
    expect(day18).not.toBeDisabled();

    await user.click(day18);
    expect(onSelectDate).toHaveBeenCalledWith("2026-12-18");

    expect(screen.getByRole("button", { name: /next month/i })).toBeDisabled();
  });

  it("strictly validates whole-number duration strings without JS NaN coercion", () => {
    expect(parseOptionalDurationMinutes("")).toEqual({ valid: true, value: null });
    expect(parseOptionalDurationMinutes("0")).toEqual({ valid: true, value: 0 });
    expect(parseOptionalDurationMinutes("45")).toEqual({ valid: true, value: 45 });
    expect(parseOptionalDurationMinutes("12.5").valid).toBe(false);
    expect(parseOptionalDurationMinutes("-3").valid).toBe(false);
    expect(parseOptionalDurationMinutes("45min").valid).toBe(false);
  });

  it("blocks invalid durations in LogDailyModal and submits valid whole integers via JournalDateField", async () => {
    const user = userEvent.setup();
    const showToast = vi.fn();
    const onSaved = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/daily/days")) {
        return new Response(JSON.stringify({ days: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          id: 99,
          learned_date: "2026-12-18",
          topic_id: 10,
          topic_name: "Graph Theory",
          subject_name: "Computer Science",
          subject_color: "#2f6b5d",
          title: "BFS Session",
          duration_minutes: 45,
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    });

    render(
      <LogDailyModal
        subjects={[SAMPLE_SUBJECT]}
        allTopics={[SAMPLE_TOPIC]}
        serverToday="2026-12-19"
        theme="dark"
        onClose={vi.fn()}
        onSaved={onSaved}
        showToast={showToast}
      />
    );

    // Date field opens custom calendar popover cleanly and Escape closes only the popover first
    await user.click(screen.getByRole("button", { name: /select learning date/i }));
    expect(screen.getByRole("dialog", { name: /date picker calendar/i })).toBeInTheDocument();
    await user.click(screen.getByRole("gridcell", { name: "18" }));
    expect(screen.queryByRole("dialog", { name: /date picker calendar/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /select learning date/i })).toHaveTextContent("2026-12-18");

    await user.type(screen.getByPlaceholderText(/gossip protocol/i), "BFS Session");
    const durationInput = screen.getByPlaceholderText("e.g. 45");
    fireEvent.change(durationInput, { target: { value: "12.5" } });
    fireEvent.submit(durationInput.closest("form")!);

    expect(screen.getByText(/whole number of minutes/i)).toBeInTheDocument();
    expect(fetchSpy.mock.calls.filter(([u]) => String(u).endsWith("/api/daily"))).toHaveLength(0);

    fireEvent.change(durationInput, { target: { value: "45" } });
    fireEvent.submit(durationInput.closest("form")!);

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const postCall = fetchSpy.mock.calls.find(([url]) => String(url).endsWith("/api/daily"));
    expect(postCall).toBeDefined();
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({
      learned_date: "2026-12-18",
      duration_minutes: 45,
    });
  });

  it("blocks invalid integer durations in EditDailyModal", async () => {
    const showToast = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const existingLog: DailyLog = {
      id: 5,
      learned_date: "2026-12-19",
      topic_id: 10,
      topic_name: "Graph Theory",
      subject_name: "Computer Science",
      subject_color: "#2f6b5d",
      title: "Studied DFS",
      duration_minutes: 30,
    };

    render(
      <EditDailyModal
        log={existingLog}
        allTopics={[SAMPLE_TOPIC]}
        serverToday="2026-12-19"
        theme="light"
        onClose={vi.fn()}
        onSaved={vi.fn()}
        showToast={showToast}
      />
    );

    const durInput = screen.getByDisplayValue("30");
    fireEvent.change(durInput, { target: { value: "-10" } });
    fireEvent.submit(durInput.closest("form")!);

    expect(screen.getByText(/whole number of minutes/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
