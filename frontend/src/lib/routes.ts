import type { StudyKind, StudyMode, ViewName } from "../types";

export interface RouteState {
  view: ViewName;
  subjectId: number | null;
  topicId: number | null;
  date: string;
  studyKind: StudyKind;
  studyId: number | null;
  studyMode: StudyMode;
  query: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parsePositiveId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function defaultRouteState(): RouteState {
  return {
    view: "dashboard",
    subjectId: null,
    topicId: null,
    date: "",
    studyKind: "concept",
    studyId: null,
    studyMode: "read",
    query: "",
  };
}

/** Parse a browser pathname and query string into normalized SPA route state. */
export function parseRoute(pathname: string, search = ""): RouteState {
  const base = defaultRouteState();
  const cleanPath = (pathname || "/").replace(/\/+$/, "") || "/";
  const parts = cleanPath.split("/").filter(Boolean);
  const params = new URLSearchParams(search || "");

  if (parts.length === 0) {
    return base;
  }

  if (parts[0] === "daily") {
    const maybeDate = parts[1];
    return {
      ...base,
      view: "daily",
      date: maybeDate && DATE_RE.test(maybeDate) ? maybeDate : "",
    };
  }

  if (parts[0] === "subjects") {
    const subjectId = parsePositiveId(parts[1]);
    if (parts.length === 1 || subjectId === null) {
      return { ...base, view: "subjects" };
    }
    return { ...base, view: "subject", subjectId };
  }

  if (parts[0] === "topics") {
    const topicId = parsePositiveId(parts[1]);
    if (topicId === null) {
      return { ...base, view: "subjects" };
    }
    return { ...base, view: "topic", topicId };
  }

  if (parts[0] === "study") {
    const rawKind = parts[1];
    const studyId = parsePositiveId(parts[2]);
    if ((rawKind === "concept" || rawKind === "topic") && studyId !== null) {
      return {
        ...base,
        view: "study",
        studyKind: rawKind,
        studyId,
        studyMode: params.get("mode") === "edit" ? "edit" : "read",
      };
    }
    return base;
  }

  if (parts[0] === "search") {
    return {
      ...base,
      view: "search",
      query: params.get("q") || "",
    };
  }

  return base;
}

/** Build a clean, bookmarkable URL path + search string for a route state. */
export function buildRouteUrl(state: RouteState): string {
  switch (state.view) {
    case "dashboard":
      return "/";
    case "daily":
      return state.date && DATE_RE.test(state.date) ? `/daily/${state.date}` : "/daily";
    case "subjects":
      return "/subjects";
    case "subject":
      return state.subjectId != null ? `/subjects/${state.subjectId}` : "/subjects";
    case "topic":
      return state.topicId != null ? `/topics/${state.topicId}` : "/subjects";
    case "study": {
      if (state.studyId == null) return "/subjects";
      const suffix = state.studyMode === "edit" ? "?mode=edit" : "";
      return `/study/${state.studyKind}/${state.studyId}${suffix}`;
    }
    case "search": {
      const q = state.query;
      return q.trim() ? `/search?q=${encodeURIComponent(q)}` : "/search";
    }
  }
}

/** Compute a human-friendly browser tab title matching the active view and item. */
export function buildDocumentTitle(
  state: RouteState,
  labels: { subjectName?: string; topicName?: string; studyTitle?: string } = {}
): string {
  switch (state.view) {
    case "dashboard":
      return "Muster · Dashboard";
    case "daily":
      return state.date ? `Muster · Daily (${state.date})` : "Muster · Daily Journal";
    case "subjects":
      return "Muster · Subjects";
    case "subject":
      return labels.subjectName ? `Muster · ${labels.subjectName}` : "Muster · Subject";
    case "topic":
      return labels.topicName ? `Muster · ${labels.topicName}` : "Muster · Topic";
    case "study": {
      const itemLabel = labels.studyTitle || (state.studyKind === "topic" ? "Topic Notes" : "Concept Study");
      return state.studyMode === "edit"
        ? `Muster · Editing ${itemLabel}`
        : `Muster · ${itemLabel}`;
    }
    case "search":
      return state.query.trim() ? `Muster · Search: ${state.query.trim()}` : "Muster · Search";
  }
}
