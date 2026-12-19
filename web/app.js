(() => {
  "use strict";

  const PALETTE = [
    "#4f46e5", "#0ea5e9", "#10b981", "#f59e0b",
    "#ec4899", "#8b5cf6", "#ef4444", "#14b8a6",
  ];

  const state = {
    view: "dashboard", // dashboard | daily | subjects | subject | topic | search | study
    subjects: [],
    allTopics: [],
    selectedSubjectId: null,
    selectedTopicId: null,
    topicTab: "all", // all | concepts | notes | links | history
    editingTopicNotes: false,
    studyKind: "concept", // concept | topic
    studyId: null,
    studyMode: "read", // read | edit
    selectedDate: localTodayStr(),
    calendarMonth: localTodayStr().slice(0, 7),
    searchQuery: "",
    searchSubjectId: null,
    searchIncludeContent: false,
    activeDaysMap: {},
  };

  // -------------------------------------------------------------------
  // Utilities
  // -------------------------------------------------------------------

  function localTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatDisplayDate(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
    const [y, m, d] = isoDate.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, {
      weekday: "long",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    const trimmed = String(url || "").trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return "";
  }

  function renderInlineMarkdown(escapedText) {
    let out = escapedText;
    // Inline code placeholders so formatting inside `code` is untouched
    const codeTokens = [];
    out = out.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code>${code}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });

    // Links [text](https://...)
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
      const clean = safeUrl(url.replace(/&amp;/g, "&"));
      if (!clean) return label;
      return `<a href="${escapeHtml(clean)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });

    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    out = out.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");

    out = out.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)]);
    return out;
  }

  function headingSlug(text, index) {
    const base = String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    return `sec-${index}-${base || "section"}`;
  }

  function extractMarkdownHeadings(raw) {
    if (!raw) return [];
    const stripped = String(raw).replace(/\r\n/g, "\n").replace(/```[\s\S]*?```/g, "");
    const headings = [];
    let idx = 0;
    for (const line of stripped.split("\n")) {
      const m = line.trim().match(/^(#{1,3})\s+(.+)$/);
      if (m) {
        idx += 1;
        headings.push({
          level: m[1].length,
          text: m[2].trim(),
          id: headingSlug(m[2], idx),
        });
      }
    }
    return headings;
  }

  function splitTableRow(line) {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split("|").map((cell) => cell.trim());
  }

  function isTableSeparator(line) {
    return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(line.trim());
  }

  function renderMarkdown(raw, opts = {}) {
    if (!raw || !String(raw).trim()) {
      return '<p class="muted">No notes yet.</p>';
    }
    const text = String(raw).replace(/\r\n/g, "\n");
    const fencedBlocks = [];
    const withTokens = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code) => {
      const idx = fencedBlocks.length;
      fencedBlocks.push(`<pre><code>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`);
      return `\n\u0000FENCE${idx}\u0000\n`;
    });

    const lines = withTokens.split("\n");
    const html = [];
    let listType = null;
    let paragraph = [];
    let headingIdx = 0;

    const flushParagraph = () => {
      if (paragraph.length) {
        html.push(`<p>${renderInlineMarkdown(escapeHtml(paragraph.join(" ")))}</p>`);
        paragraph = [];
      }
    };

    const closeList = () => {
      if (listType) {
        html.push(`</${listType}>`);
        listType = null;
      }
    };

    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      const fenceMatch = trimmed.match(/^\u0000FENCE(\d+)\u0000$/);
      if (fenceMatch) {
        flushParagraph();
        closeList();
        html.push(fencedBlocks[Number(fenceMatch[1])]);
        continue;
      }
      if (!trimmed) {
        flushParagraph();
        closeList();
        continue;
      }
      if (/^---+$/.test(trimmed)) {
        flushParagraph();
        closeList();
        html.push("<hr />");
        continue;
      }
      if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        flushParagraph();
        closeList();
        const headers = splitTableRow(trimmed);
        i += 1; // skip separator
        const rows = [];
        while (i + 1 < lines.length && lines[i + 1].trim().includes("|") && !lines[i + 1].trim().startsWith("#")) {
          i += 1;
          rows.push(splitTableRow(lines[i]));
        }
        html.push("<table><thead><tr>");
        html.push(headers.map((h) => `<th>${renderInlineMarkdown(escapeHtml(h))}</th>`).join(""));
        html.push("</tr></thead><tbody>");
        for (const row of rows) {
          html.push("<tr>");
          html.push(
            headers
              .map((_, idx) => `<td>${renderInlineMarkdown(escapeHtml(row[idx] ?? ""))}</td>`)
              .join("")
          );
          html.push("</tr>");
        }
        html.push("</tbody></table>");
        continue;
      }
      const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        flushParagraph();
        closeList();
        headingIdx += 1;
        const level = hMatch[1].length;
        const secId = headingSlug(hMatch[2], headingIdx);
        html.push(`<h${level} id="${escapeHtml(secId)}">${renderInlineMarkdown(escapeHtml(hMatch[2]))}</h${level}>`);
        continue;
      }
      if (trimmed.startsWith("> ")) {
        flushParagraph();
        closeList();
        html.push(`<blockquote>${renderInlineMarkdown(escapeHtml(trimmed.slice(2)))}</blockquote>`);
        continue;
      }
      const taskMatch = trimmed.match(/^[-*]\s+\[( |x|X)\]\s+(.+)$/);
      if (taskMatch) {
        flushParagraph();
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          html.push("<ul>");
        }
        const checked = taskMatch[1].toLowerCase() === "x";
        html.push(
          `<li class="task-item"><input type="checkbox" disabled ${checked ? "checked" : ""} style="width:auto;" /> <span>${renderInlineMarkdown(escapeHtml(taskMatch[2]))}</span></li>`
        );
        continue;
      }
      const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        flushParagraph();
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          html.push("<ul>");
        }
        html.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[1]))}</li>`);
        continue;
      }
      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        flushParagraph();
        if (listType !== "ol") {
          closeList();
          listType = "ol";
          html.push("<ol>");
        }
        html.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]))}</li>`);
        continue;
      }
      closeList();
      paragraph.push(trimmed);
    }
    flushParagraph();
    closeList();
    const proseClass = opts.prose ? " study-prose" : "";
    return `<div class="markdown-body${proseClass}">${html.join("")}</div>`;
  }

  function highlightMatch(text, query) {
    const safeText = escapeHtml(text);
    const q = (query || "").trim();
    if (!q) return safeText;
    const escapedRegex = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(${escapedRegex})`, "ig");
    return safeText.replace(regex, "<mark>$1</mark>");
  }

  function showToast(message, isError = false) {
    const container = document.getElementById("toastContainer");
    const el = document.createElement("div");
    el.className = `toast${isError ? " error" : ""}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  let apiBase = window.location.protocol === "file:" ? "http://127.0.0.1:8000" : "";

  function apiUrl(path) {
    if (/^https?:\/\//i.test(path)) return path;
    return `${apiBase}${path}`;
  }

  async function api(url, options = {}) {
    const opts = { ...options };
    if (opts.body && typeof opts.body !== "string") {
      opts.headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
      opts.body = JSON.stringify(opts.body);
    }
    let res = await fetch(apiUrl(url), opts);
    const ctype = res.headers.get("Content-Type") || "";
    if (!ctype.includes("application/json") && apiBase === "" && window.location.port !== "8000") {
      // Fallback when opened through a static dev server (e.g. VS Code Live Server)
      apiBase = "http://127.0.0.1:8000";
      res = await fetch(apiUrl(url), opts);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  // -------------------------------------------------------------------
  // Navigation & Global State
  // -------------------------------------------------------------------

  async function refreshMetadata() {
    const [subjData, topicsData] = await Promise.all([
      api("/api/subjects"),
      api("/api/topics"),
    ]);
    state.subjects = subjData.subjects || [];
    state.allTopics = topicsData.topics || [];
    renderSidebarSubjects();
  }

  function renderSidebarSubjects() {
    const container = document.getElementById("sidebarSubjects");
    if (!state.subjects.length) {
      container.innerHTML = '<div class="muted small" style="padding: 6px 8px;">No subjects yet</div>';
      return;
    }
    container.innerHTML = state.subjects
      .map((s) => {
        const isActive =
          (state.view === "subject" && state.selectedSubjectId === s.id) ||
          ((state.view === "topic" || state.view === "study") &&
            state.allTopics.find((t) => t.id === state.selectedTopicId)?.subject_id === s.id);
        return `
          <button class="sidebar-subject-btn${isActive ? " active" : ""}" data-open-subject="${s.id}">
            <span class="sidebar-subject-left">
              <span class="dot" style="background:${escapeHtml(s.color)}"></span>
              <span class="sidebar-subject-name">${escapeHtml(s.name)}</span>
            </span>
            <span class="count-pill">${s.topic_count}</span>
          </button>
        `;
      })
      .join("");

    container.querySelectorAll("[data-open-subject]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigate("subject", { subjectId: Number(btn.dataset.openSubject) });
      });
    });
  }

  function updateNavHighlight() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      const target = btn.dataset.view;
      const active =
        state.view === target ||
        ((state.view === "subject" || state.view === "topic" || state.view === "study") && target === "subjects");
      btn.classList.toggle("active", active);
    });
    renderSidebarSubjects();
  }

  async function navigate(view, params = {}) {
    state.view = view;
    if (params.subjectId !== undefined) state.selectedSubjectId = params.subjectId;
    if (params.topicId !== undefined) {
      state.selectedTopicId = params.topicId;
      state.editingTopicNotes = false;
    }
    if (params.studyKind !== undefined) state.studyKind = params.studyKind;
    if (params.studyId !== undefined) state.studyId = params.studyId;
    if (params.studyMode !== undefined) state.studyMode = params.studyMode;
    if (params.date !== undefined) {
      state.selectedDate = params.date;
      state.calendarMonth = params.date.slice(0, 7);
    }
    if (params.query !== undefined) state.searchQuery = params.query;
    if (params.tab !== undefined) state.topicTab = params.tab;

    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("globalSearchDropdown").classList.add("hidden");
    updateNavHighlight();
    await renderCurrentView();
  }

  async function renderCurrentView() {
    const main = document.getElementById("mainContent");
    try {
      if (state.view === "dashboard") {
        await renderDashboard(main);
      } else if (state.view === "daily") {
        await renderDailyView(main);
      } else if (state.view === "subjects") {
        await renderSubjectsView(main);
      } else if (state.view === "subject") {
        await renderSubjectDetailView(main, state.selectedSubjectId);
      } else if (state.view === "topic") {
        await renderTopicDetailView(main, state.selectedTopicId);
      } else if (state.view === "study") {
        await renderStudyView(main);
      } else if (state.view === "search") {
        await renderSearchView(main);
      }
    } catch (err) {
      main.innerHTML = `<div class="card"><h3>Unable to load view</h3><p class="muted">${escapeHtml(err.message)}</p></div>`;
    }
  }

  // -------------------------------------------------------------------
  // Dashboard View
  // -------------------------------------------------------------------

  async function renderDashboard(container) {
    const data = await api("/api/dashboard");
    const stats = data.stats;
    const todayOverview = data.today_overview;

    if (stats.subjects === 0 && stats.logs === 0) {
      container.innerHTML = `
        <div class="page-header">
          <div>
            <h1 class="page-title">Welcome to Your Knowledge Base</h1>
            <p class="page-subtitle">Organize subjects, topics, and concepts — and log what you learn every day.</p>
          </div>
        </div>
        <div class="empty-state">
          <h3>Start building your personal knowledge base</h3>
          <p class="muted" style="max-width:560px; margin: 0 auto 18px;">
            Create a subject &amp; topic, register your first daily learning entry, or load sample data to explore how everything connects.
          </p>
          <div class="header-actions" style="justify-content:center;">
            <button class="btn btn-primary" id="emptyLogBtn">＋ Log Today's Learning</button>
            <button class="btn btn-secondary" id="emptySubjectBtn">＋ Create First Subject</button>
            <button class="btn btn-secondary" id="emptySeedBtn">Load Sample Data</button>
          </div>
        </div>
      `;
      document.getElementById("emptyLogBtn").addEventListener("click", () => openLogModal({ date: localTodayStr() }));
      document.getElementById("emptySubjectBtn").addEventListener("click", () => openSubjectModal());
      document.getElementById("emptySeedBtn").addEventListener("click", async () => {
        try {
          await api("/api/seed", { method: "POST" });
          await refreshMetadata();
          showToast("Sample knowledge base loaded!");
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
      return;
    }

    const todayLogsHtml = todayOverview.logs.length
      ? todayOverview.logs.map((log) => renderDailyLogCard(log, { compact: true })).join("")
      : `<p class="muted">Nothing logged yet for today (${escapeHtml(data.today)}). Capture what you learned!</p>`;

    const recentDaysHtml = data.recent_days.length
      ? data.recent_days
          .map(
            (d) => `
          <div class="list-row clickable" data-open-day="${escapeHtml(d.date)}">
            <div>
              <strong class="mono">${escapeHtml(d.date)}</strong>
              <div class="small muted">${escapeHtml(d.topic_names || "")}</div>
            </div>
            <span class="badge">${d.entry_count} ${d.entry_count === 1 ? "entry" : "entries"}</span>
          </div>
        `
          )
          .join("")
      : '<p class="muted">No daily logs yet.</p>';

    const recentTopicsHtml = data.recent_topics.length
      ? data.recent_topics
          .map(
            (t) => `
          <div class="list-row clickable" data-open-topic="${t.id}">
            <div>
              <span class="badge badge-subject" style="background:${escapeHtml(t.subject_color)}">${escapeHtml(t.subject_name)}</span>
              <strong style="margin-left:6px;">${escapeHtml(t.name)}</strong>
            </div>
            <span class="small muted">${t.concept_count} concepts · ${t.log_count} logs</span>
          </div>
        `
          )
          .join("")
      : '<p class="muted">No topics yet.</p>';

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Knowledge Dashboard</h1>
          <p class="page-subtitle">Today is ${escapeHtml(formatDisplayDate(data.today))}</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-secondary" id="dashDailyBtn">View Calendar &amp; Days</button>
          <button class="btn btn-primary" id="dashLogBtn">＋ Log Today's Learning</button>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat-card clickable" id="statSubjects">
          <div class="stat-label">Subjects</div>
          <div class="stat-value">${stats.subjects}</div>
          <div class="stat-foot">Knowledge domains</div>
        </div>
        <div class="stat-card clickable" id="statTopics">
          <div class="stat-label">Topics</div>
          <div class="stat-value">${stats.topics}</div>
          <div class="stat-foot">Searchable by name</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Concepts</div>
          <div class="stat-value">${stats.concepts}</div>
          <div class="stat-foot">${stats.mastered_concepts} mastered</div>
        </div>
        <div class="stat-card clickable" id="statDays">
          <div class="stat-label">Learning Days</div>
          <div class="stat-value">${stats.learning_days}</div>
          <div class="stat-foot">${stats.logs} daily entries</div>
        </div>
      </div>

      <div class="card" style="margin-bottom: 18px;">
        <div class="card-header">
          <h2 class="card-title">Today's Learning (${escapeHtml(data.today)})</h2>
          <button class="btn btn-secondary btn-sm" id="dashTodayAddBtn">＋ Add Entry</button>
        </div>
        <div id="dashTodayList">${todayLogsHtml}</div>
      </div>

      <div class="two-col">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Recent Learning Days</h2>
            <button class="btn btn-ghost btn-sm" id="dashAllDaysBtn">Open Journal →</button>
          </div>
          ${recentDaysHtml}
        </div>
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Recently Active Topics</h2>
            <button class="btn btn-ghost btn-sm" id="dashAllTopicsBtn">Search Topics →</button>
          </div>
          ${recentTopicsHtml}
        </div>
      </div>
    `;

    document.getElementById("dashLogBtn").addEventListener("click", () => openLogModal({ date: data.today }));
    document.getElementById("dashTodayAddBtn").addEventListener("click", () => openLogModal({ date: data.today }));
    document.getElementById("dashDailyBtn").addEventListener("click", () => navigate("daily", { date: data.today }));
    document.getElementById("dashAllDaysBtn").addEventListener("click", () => navigate("daily", { date: data.today }));
    document.getElementById("dashAllTopicsBtn").addEventListener("click", () => navigate("search"));
    document.getElementById("statSubjects").addEventListener("click", () => navigate("subjects"));
    document.getElementById("statTopics").addEventListener("click", () => navigate("search"));
    document.getElementById("statDays").addEventListener("click", () => navigate("daily"));

    bindSharedCardEvents(container);
  }

  // -------------------------------------------------------------------
  // Daily Journal View (View what I learned on a particular day)
  // -------------------------------------------------------------------

  async function renderDailyView(container) {
    const selectedDate = state.selectedDate || localTodayStr();
    const month = state.calendarMonth || selectedDate.slice(0, 7);

    const [overview, monthDays, recentDays] = await Promise.all([
      api(`/api/daily?date=${encodeURIComponent(selectedDate)}`),
      api(`/api/daily/days?month=${encodeURIComponent(month)}&limit=31`),
      api("/api/daily/days?limit=15"),
    ]);

    const activeMap = {};
    for (const d of monthDays.days || []) {
      activeMap[d.date] = d;
    }
    state.activeDaysMap = activeMap;

    const s = overview.summary;
    const logsHtml = overview.logs.length
      ? overview.logs.map((log) => renderDailyLogCard(log)).join("")
      : `
        <div class="empty-state">
          <h3>No learning logged on ${escapeHtml(selectedDate)}</h3>
          <p class="muted">Click below to register what you learned on this day.</p>
          <button class="btn btn-primary" id="emptyDayLogBtn">＋ Log Learning for ${escapeHtml(selectedDate)}</button>
        </div>
      `;

    const standaloneHtml = overview.standalone_concepts.length
      ? `
        <div class="card" style="margin-top: 14px;">
          <div class="card-header">
            <h3 class="card-title">Concepts Added Directly on ${escapeHtml(selectedDate)}</h3>
          </div>
          ${overview.standalone_concepts
            .map(
              (c) => `
            <div class="list-row clickable" data-open-topic="${c.topic_id}">
              <div>
                <span class="badge badge-subject" style="background:${escapeHtml(c.subject_color)}">${escapeHtml(c.subject_name)}</span>
                <strong style="margin-left:6px;">${escapeHtml(c.topic_name)}</strong>
                <span class="muted"> → </span>
                <span>${escapeHtml(c.title)}</span>
              </div>
              <span class="badge badge-${escapeHtml(c.mastery)}">${escapeHtml(c.mastery)}</span>
            </div>
          `
            )
            .join("")}
        </div>
      `
      : "";

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Daily Learning Journal</h1>
          <p class="page-subtitle">Pick any date to review everything you learned that day.</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-primary" id="dailyAddBtn">＋ Log Learning for ${escapeHtml(selectedDate)}</button>
        </div>
      </div>

      <div class="daily-layout">
        <div>
          <div class="card" style="margin-bottom: 14px;">
            <div class="form-group">
              <label for="dailyDatePicker">Jump to exact date</label>
              <input type="date" id="dailyDatePicker" value="${escapeHtml(selectedDate)}" />
            </div>
            ${renderCalendarHtml(month, selectedDate, activeMap)}
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Active Days</h3>
            </div>
            ${
              recentDays.days.length
                ? recentDays.days
                    .map(
                      (d) => `
                  <div class="list-row clickable${d.date === selectedDate ? " active" : ""}" data-select-date="${escapeHtml(d.date)}">
                    <div>
                      <div class="mono small"><strong>${escapeHtml(d.date)}</strong></div>
                      <div class="small muted">${escapeHtml(d.topic_names || "")}</div>
                    </div>
                    <span class="count-pill">${d.entry_count}</span>
                  </div>
                `
                    )
                    .join("")
                : '<p class="muted small">No logged days yet.</p>'
            }
          </div>
        </div>

        <div>
          <div class="card" style="margin-bottom: 14px;">
            <div class="card-header" style="margin-bottom: 8px;">
              <div>
                <h2 class="card-title" style="font-size: 19px;">${escapeHtml(formatDisplayDate(selectedDate))}</h2>
                <div class="small muted mono">${escapeHtml(selectedDate)}</div>
              </div>
              <div class="tags-row">
                <span class="badge">${s.entry_count} ${s.entry_count === 1 ? "entry" : "entries"}</span>
                <span class="badge">${s.topic_count} ${s.topic_count === 1 ? "topic" : "topics"}</span>
                <span class="badge">${s.concept_count} ${s.concept_count === 1 ? "concept" : "concepts"}</span>
                ${s.total_minutes > 0 ? `<span class="badge">${s.total_minutes} min</span>` : ""}
              </div>
            </div>
            ${
              s.subjects.length
                ? `<div class="small muted">Subjects covered: <strong>${escapeHtml(s.subjects.join(", "))}</strong></div>`
                : ""
            }
          </div>

          ${logsHtml}
          ${standaloneHtml}
        </div>
      </div>
    `;

    document.getElementById("dailyAddBtn").addEventListener("click", () => openLogModal({ date: selectedDate }));
    const emptyDayBtn = document.getElementById("emptyDayLogBtn");
    if (emptyDayBtn) {
      emptyDayBtn.addEventListener("click", () => openLogModal({ date: selectedDate }));
    }

    document.getElementById("dailyDatePicker").addEventListener("change", (e) => {
      if (e.target.value) {
        navigate("daily", { date: e.target.value });
      }
    });

    container.querySelectorAll("[data-cal-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const delta = Number(btn.dataset.calNav);
        state.calendarMonth = shiftMonth(month, delta);
        renderCurrentView();
      });
    });

    container.querySelectorAll("[data-cal-today]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigate("daily", { date: localTodayStr() });
      });
    });

    container.querySelectorAll("[data-study-concept]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = topic.concepts.find((x) => x.id === Number(btn.dataset.studyConcept));
        navigate("study", {
          studyKind: "concept",
          studyId: Number(btn.dataset.studyConcept),
          topicId: topic.id,
          studyMode: c && c.has_markdown ? "read" : "edit",
        });
      });
    });

    container.querySelectorAll("[data-study-topic]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigate("study", {
          studyKind: "topic",
          studyId: Number(btn.dataset.studyTopic),
          topicId: topic.id,
          studyMode: topic.note_file || (topic.notes && topic.notes.trim()) ? "read" : "edit",
        });
      });
    });

    container.querySelectorAll("[data-select-date]").forEach((el) => {
      el.addEventListener("click", () => {
        navigate("daily", { date: el.dataset.selectDate });
      });
    });

    bindSharedCardEvents(container);
  }

  function shiftMonth(yyyyMm, delta) {
    const [y, m] = yyyyMm.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function renderCalendarHtml(yyyyMm, selectedDate, activeMap) {
    const [year, monthNum] = yyyyMm.split("-").map(Number);
    const firstDay = new Date(year, monthNum - 1, 1);
    const startWeekday = firstDay.getDay(); // 0=Sun
    const daysInMonth = new Date(year, monthNum, 0).getDate();
    const prevMonthDays = new Date(year, monthNum - 1, 0).getDate();
    const today = localTodayStr();

    const monthLabel = firstDay.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const cells = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      const dayNum = prevMonthDays - i;
      const prevYm = shiftMonth(yyyyMm, -1);
      const dateStr = `${prevYm}-${String(dayNum).padStart(2, "0")}`;
      cells.push(`<button class="cal-day other-month" data-select-date="${dateStr}">${dayNum}</button>`);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${yyyyMm}-${String(d).padStart(2, "0")}`;
      const info = activeMap[dateStr];
      const classes = ["cal-day"];
      if (dateStr === today) classes.push("is-today");
      if (dateStr === selectedDate) classes.push("selected");
      const title = info ? `${info.entry_count} entry(s): ${info.topic_names || ""}` : dateStr;
      cells.push(`
        <button class="${classes.join(" ")}" data-select-date="${dateStr}" title="${escapeHtml(title)}">
          <span>${d}</span>
          ${info ? '<span class="cal-dot"></span>' : ""}
        </button>
      `);
    }

    const totalCells = Math.ceil(cells.length / 7) * 7;
    const nextYm = shiftMonth(yyyyMm, 1);
    for (let d = 1; cells.length < totalCells; d++) {
      const dateStr = `${nextYm}-${String(d).padStart(2, "0")}`;
      cells.push(`<button class="cal-day other-month" data-select-date="${dateStr}">${d}</button>`);
    }

    return `
      <div class="calendar-header">
        <button class="icon-btn" data-cal-nav="-1" title="Previous month">‹</button>
        <strong>${escapeHtml(monthLabel)}</strong>
        <div style="display:flex; gap:4px; align-items:center;">
          <button class="btn btn-ghost btn-sm" data-cal-today="1">Today</button>
          <button class="icon-btn" data-cal-nav="1" title="Next month">›</button>
        </div>
      </div>
      <div class="calendar-weekdays">
        <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
      </div>
      <div class="calendar-grid">${cells.join("")}</div>
    `;
  }

  function renderDailyLogCard(log, opts = {}) {
    const mins = log.duration_minutes != null ? `<span class="badge">${log.duration_minutes} min</span>` : "";
    const linked = (log.linked_concepts || []).length
      ? `
        <div style="margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border);">
          <div class="small muted" style="margin-bottom: 6px; font-weight: 600;">Concepts recorded in this session:</div>
          <div class="tags-row">
            ${log.linked_concepts
              .map(
                (c) => `<span class="badge badge-${escapeHtml(c.mastery)}">${escapeHtml(c.title)}</span>`
              )
              .join("")}
          </div>
        </div>
      `
      : "";

    return `
      <div class="log-card">
        <div class="log-card-top">
          <div class="log-card-meta">
            <span class="badge badge-subject" style="background:${escapeHtml(log.subject_color)}">${escapeHtml(log.subject_name)}</span>
            <button class="btn btn-ghost btn-sm" data-open-topic="${log.topic_id}" style="padding:2px 6px; color:var(--text); font-weight:700;">
              ${escapeHtml(log.topic_name)} →
            </button>
            ${mins}
          </div>
          ${
            opts.compact
              ? `<span class="small mono muted">${escapeHtml(log.learned_date)}</span>`
              : `<div style="display:flex; gap:4px;">
                  <button class="btn btn-ghost btn-sm" data-edit-log="${log.id}">Edit</button>
                  <button class="btn btn-ghost btn-sm" data-delete-log="${log.id}" style="color:var(--danger);">Delete</button>
                </div>`
          }
        </div>
        <h3 style="margin: 0 0 6px; font-size: 16px;">${escapeHtml(log.title)}</h3>
        ${log.notes ? renderMarkdown(log.notes) : ""}
        ${
          log.concepts_summary
            ? `<div class="small muted" style="margin-top:8px;"><strong>Key takeaways / concepts:</strong> ${escapeHtml(log.concepts_summary)}</div>`
            : ""
        }
        ${linked}
      </div>
    `;
  }

  // -------------------------------------------------------------------
  // Subjects & Topics Directory
  // -------------------------------------------------------------------

  async function renderSubjectsView(container) {
    await refreshMetadata();
    const subjects = state.subjects;

    const gridHtml = subjects.length
      ? `
        <div class="cards-grid">
          ${subjects
            .map((s) => {
              const sampleTopics = state.allTopics
                .filter((t) => t.subject_id === s.id)
                .slice(0, 4);
              return `
                <div class="subject-card clickable" data-open-subject="${s.id}">
                  <div class="subject-bar" style="background:${escapeHtml(s.color)}"></div>
                  <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                    <h3 style="margin:0; font-size:17px;">${escapeHtml(s.name)}</h3>
                    <span class="badge">${s.topic_count} topics</span>
                  </div>
                  <p class="muted small" style="margin:0;">${escapeHtml(s.description || "No description")}</p>
                  <div class="tags-row">
                    ${
                      sampleTopics.length
                        ? sampleTopics.map((t) => `<span class="tag-chip">${escapeHtml(t.name)}</span>`).join("")
                        : '<span class="small muted">No topics yet</span>'
                    }
                  </div>
                  <div class="small muted" style="margin-top:auto; padding-top:8px; border-top:1px solid var(--border);">
                    ${s.concept_count} concepts · ${s.log_count} logs
                    ${s.last_learned_date ? `· Last studied ${escapeHtml(s.last_learned_date)}` : ""}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `
      : `
        <div class="empty-state">
          <h3>No subjects yet</h3>
          <p class="muted">Group your knowledge into subjects like Computer Science, Mathematics, Languages, or Finance.</p>
          <button class="btn btn-primary" id="emptyCreateSubjBtn">＋ Create Subject</button>
        </div>
      `;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Subjects &amp; Topics</h1>
          <p class="page-subtitle">Organize all topics and concepts under clear subject areas.</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-secondary" id="dirNewTopicBtn">＋ New Topic</button>
          <button class="btn btn-primary" id="dirNewSubjBtn">＋ New Subject</button>
        </div>
      </div>
      ${gridHtml}
    `;

    document.getElementById("dirNewSubjBtn").addEventListener("click", () => openSubjectModal());
    document.getElementById("dirNewTopicBtn").addEventListener("click", () => openTopicModal());
    const emptyBtn = document.getElementById("emptyCreateSubjBtn");
    if (emptyBtn) emptyBtn.addEventListener("click", () => openSubjectModal());
    bindSharedCardEvents(container);
  }

  async function renderSubjectDetailView(container, subjectId) {
    const subject = await api(`/api/subjects/${subjectId}`);
    const topics = subject.topics || [];

    const topicsHtml = topics.length
      ? `
        <div class="cards-grid">
          ${topics.map((t) => renderTopicCard(t)).join("")}
        </div>
      `
      : `
        <div class="empty-state">
          <h3>No topics in ${escapeHtml(subject.name)} yet</h3>
          <p class="muted">Add a topic to start collecting concepts, notes, and resources.</p>
          <button class="btn btn-primary" id="subjEmptyTopicBtn">＋ Add First Topic</button>
        </div>
      `;

    container.innerHTML = `
      <div class="breadcrumb">
        <a href="#" data-nav="subjects">Subjects</a>
        <span>/</span>
        <span>${escapeHtml(subject.name)}</span>
      </div>
      <div class="page-header">
        <div>
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="dot" style="width:14px; height:14px; background:${escapeHtml(subject.color)}"></span>
            <h1 class="page-title">${escapeHtml(subject.name)}</h1>
          </div>
          <p class="page-subtitle">${escapeHtml(subject.description || "No description")}</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-secondary" id="editSubjBtn">Edit Subject</button>
          <button class="btn btn-danger" id="deleteSubjBtn">Delete</button>
          <button class="btn btn-primary" id="addTopicToSubjBtn">＋ New Topic</button>
        </div>
      </div>

      ${topicsHtml}
    `;

    container.querySelector('[data-nav="subjects"]').addEventListener("click", (e) => {
      e.preventDefault();
      navigate("subjects");
    });
    document.getElementById("addTopicToSubjBtn").addEventListener("click", () => openTopicModal({ subjectId: subject.id }));
    const emptyBtn = document.getElementById("subjEmptyTopicBtn");
    if (emptyBtn) emptyBtn.addEventListener("click", () => openTopicModal({ subjectId: subject.id }));

    document.getElementById("editSubjBtn").addEventListener("click", () => openSubjectModal(subject));
    document.getElementById("deleteSubjBtn").addEventListener("click", async () => {
      if (!confirm(`Delete subject "${subject.name}" and ALL its topics, concepts, and daily logs?`)) return;
      try {
        await api(`/api/subjects/${subject.id}`, { method: "DELETE" });
        await refreshMetadata();
        showToast("Subject deleted");
        navigate("subjects");
      } catch (err) {
        showToast(err.message, true);
      }
    });

    bindSharedCardEvents(container);
  }

  function renderTopicCard(t, highlightQuery = "") {
    const tags = (t.tags || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return `
      <div class="topic-card clickable" data-open-topic="${t.id}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <span class="badge badge-subject" style="background:${escapeHtml(t.subject_color)}">${escapeHtml(t.subject_name)}</span>
          <span class="small muted">${t.last_learned_date ? `Studied ${escapeHtml(t.last_learned_date)}` : "Not logged yet"}</span>
        </div>
        <h3 style="margin:0; font-size:17px;">${highlightQuery ? highlightMatch(t.name, highlightQuery) : escapeHtml(t.name)}</h3>
        <p class="muted small" style="margin:0;">${escapeHtml(t.summary || "No summary")}</p>
        ${
          tags.length
            ? `<div class="tags-row">${tags.map((tg) => `<span class="tag-chip">#${escapeHtml(tg)}</span>`).join("")}</div>`
            : ""
        }
        <div class="small muted" style="margin-top:auto; padding-top:8px; border-top:1px solid var(--border); display:flex; justify-content:space-between;">
          <span>${t.concept_count} concepts (${t.mastered_count} mastered)</span>
          <span>${t.resource_count} links · ${t.log_count} logs</span>
        </div>
      </div>
    `;
  }

  // -------------------------------------------------------------------
  // Topic Detail View (Everything related to a topic)
  // -------------------------------------------------------------------

  async function renderTopicDetailView(container, topicId) {
    const topic = await api(`/api/topics/${topicId}`);
    const tags = (topic.tags || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const tab = state.topicTab || "all";
    const showAll = tab === "all";

    const conceptsSection =
      showAll || tab === "concepts"
        ? `
      <section class="card" style="margin-bottom: 16px;">
        <div class="card-header">
          <h2 class="card-title">Concepts (${topic.concepts.length})</h2>
          <button class="btn btn-primary btn-sm" id="addConceptBtn">＋ Add Concept</button>
        </div>
        ${
          topic.concepts.length
            ? topic.concepts
                .map(
                  (c) => `
              <div class="concept-card">
                <div class="concept-header">
                  <div>
                    <h3 class="concept-title">${escapeHtml(c.title)}</h3>
                    <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:2px;">
                      ${c.log_date ? `<span class="small muted">Learned on <a href="#" data-select-date="${escapeHtml(c.log_date)}">${escapeHtml(c.log_date)}</a></span>` : ""}
                      ${c.note_file ? `<span class="tag-chip mono">${escapeHtml(c.note_file)}</span>` : ""}
                    </div>
                  </div>
                  <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                    <button class="btn ${c.has_markdown ? "btn-primary" : "btn-secondary"} btn-sm" data-study-concept="${c.id}">
                      ${c.has_markdown ? "Open &amp; Study .md" : "＋ Add .md Study Note"}
                    </button>
                    <button class="badge mastery-btn badge-${escapeHtml(c.mastery)}" data-cycle-mastery="${c.id}" data-current-mastery="${escapeHtml(c.mastery)}" title="Click to cycle mastery level">
                      ${escapeHtml(c.mastery)}
                    </button>
                    <button class="btn btn-ghost btn-sm" data-edit-concept="${c.id}">Edit</button>
                    <button class="btn btn-ghost btn-sm" data-delete-concept="${c.id}" style="color:var(--danger);">✕</button>
                  </div>
                </div>
                ${c.explanation ? renderMarkdown(c.explanation) : '<p class="muted small">No explanation added.</p>'}
                ${c.example ? `<pre class="example-block">${escapeHtml(c.example)}</pre>` : ""}
              </div>
            `
                )
                .join("")
            : '<p class="muted">No concepts added to this topic yet.</p>'
        }
      </section>
    `
        : "";

    const notesSection =
      showAll || tab === "notes"
        ? `
      <section class="card" style="margin-bottom: 16px;">
        <div class="card-header">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <h2 class="card-title">Topic Notes &amp; Reference Sheet</h2>
            ${topic.note_file ? `<span class="tag-chip mono">${escapeHtml(topic.note_file)}</span>` : ""}
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-secondary btn-sm" data-study-topic="${topic.id}">
              ${topic.note_file ? "Open &amp; Study .md" : "＋ Save as .md File"}
            </button>
            <button class="btn btn-secondary btn-sm" id="toggleEditNotesBtn">
              ${state.editingTopicNotes ? "Cancel" : "Quick Edit"}
            </button>
          </div>
        </div>
        ${
          state.editingTopicNotes
            ? `
            <div class="form-group">
              <textarea id="topicNotesTextarea" style="min-height: 220px; font-family: ui-monospace, monospace;">${escapeHtml(topic.notes || "")}</textarea>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:8px;">
              <button class="btn btn-primary btn-sm" id="saveTopicNotesBtn">Save Notes</button>
            </div>
          `
            : renderMarkdown(topic.notes)
        }
      </section>
    `
        : "";

    const linksSection =
      showAll || tab === "links"
        ? `
      <div class="two-col" style="margin-bottom: 16px;">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Related Resources (${topic.resources.length})</h2>
            <button class="btn btn-secondary btn-sm" id="addResourceBtn">＋ Add Resource</button>
          </div>
          ${
            topic.resources.length
              ? topic.resources
                  .map((r) => {
                    const url = safeUrl(r.url);
                    return `
                      <div class="list-row">
                        <div style="min-width:0;">
                          <span class="badge">${escapeHtml(r.kind)}</span>
                          ${
                            url
                              ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="margin-left:6px; font-weight:600;">${escapeHtml(r.title)} ↗</a>`
                              : `<strong style="margin-left:6px;">${escapeHtml(r.title)}</strong>`
                          }
                          ${r.notes ? `<div class="small muted" style="margin-top:3px;">${escapeHtml(r.notes)}</div>` : ""}
                        </div>
                        <button class="btn btn-ghost btn-sm" data-delete-resource="${r.id}" style="color:var(--danger);">✕</button>
                      </div>
                    `;
                  })
                  .join("")
              : '<p class="muted">No links, books, or code references attached yet.</p>'
          }
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Related Topics (${topic.related_topics.length})</h2>
            <button class="btn btn-secondary btn-sm" id="linkTopicBtn">＋ Link Topic</button>
          </div>
          ${
            topic.related_topics.length
              ? topic.related_topics
                  .map(
                    (rt) => `
                  <div class="list-row">
                    <div class="clickable" data-open-topic="${rt.id}" style="flex:1;">
                      <span class="badge badge-subject" style="background:${escapeHtml(rt.subject_color)}">${escapeHtml(rt.subject_name)}</span>
                      <strong style="margin-left:6px;">${escapeHtml(rt.name)}</strong>
                      ${rt.relation_note ? `<div class="small muted">${escapeHtml(rt.relation_note)}</div>` : ""}
                    </div>
                    <button class="btn btn-ghost btn-sm" data-unlink-topic="${rt.id}" style="color:var(--danger);">✕</button>
                  </div>
                `
                  )
                  .join("")
              : '<p class="muted">No cross-linked topics yet.</p>'
          }
        </section>
      </div>
    `
        : "";

    const historySection =
      showAll || tab === "history"
        ? `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Daily Learning History (${topic.logs.length})</h2>
          <button class="btn btn-secondary btn-sm" id="topicHistoryLogBtn">＋ Log Session</button>
        </div>
        ${
          topic.logs.length
            ? topic.logs
                .map(
                  (log) => `
                <div class="list-row" style="align-items:flex-start;">
                  <div style="flex:1;">
                    <div style="display:flex; gap:8px; align-items:center; margin-bottom:4px;">
                      <button class="btn btn-secondary btn-sm mono" data-select-date="${escapeHtml(log.learned_date)}">${escapeHtml(log.learned_date)}</button>
                      <strong>${escapeHtml(log.title)}</strong>
                      ${log.duration_minutes != null ? `<span class="badge">${log.duration_minutes} min</span>` : ""}
                    </div>
                    ${log.notes ? `<div class="small muted">${renderMarkdown(log.notes)}</div>` : ""}
                  </div>
                </div>
              `
                )
                .join("")
            : '<p class="muted">No learning sessions logged for this topic yet.</p>'
        }
      </section>
    `
        : "";

    container.innerHTML = `
      <div class="breadcrumb">
        <a href="#" data-nav="subjects">Subjects</a>
        <span>/</span>
        <a href="#" data-open-subject="${topic.subject_id}">${escapeHtml(topic.subject_name)}</a>
        <span>/</span>
        <span>${escapeHtml(topic.name)}</span>
      </div>

      <div class="page-header">
        <div>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <span class="badge badge-subject" style="background:${escapeHtml(topic.subject_color)}">${escapeHtml(topic.subject_name)}</span>
            <h1 class="page-title">${escapeHtml(topic.name)}</h1>
          </div>
          <p class="page-subtitle">${escapeHtml(topic.summary || "No summary yet")}</p>
          ${
            tags.length
              ? `<div class="tags-row" style="margin-top:8px;">${tags.map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join("")}</div>`
              : ""
          }
        </div>
        <div class="header-actions">
          <button class="btn btn-secondary" data-study-topic="${topic.id}">Study .md</button>
          <button class="btn btn-secondary" id="editTopicBtn">Edit Topic</button>
          <button class="btn btn-danger" id="deleteTopicBtn">Delete</button>
          <button class="btn btn-primary" id="logOnTopicBtn">＋ Log Learning</button>
        </div>
      </div>

      <div class="topic-tabs">
        ${[
          ["all", "Everything"],
          ["concepts", `Concepts (${topic.concepts.length})`],
          ["notes", "Notes"],
          ["links", `Resources & Related (${topic.resources.length + topic.related_topics.length})`],
          ["history", `History (${topic.logs.length})`],
        ]
          .map(
            ([id, label]) =>
              `<button class="tab-btn${tab === id ? " active" : ""}" data-topic-tab="${id}">${label}</button>`
          )
          .join("")}
      </div>

      ${conceptsSection}
      ${notesSection}
      ${linksSection}
      ${historySection}
    `;

    container.querySelector('[data-nav="subjects"]').addEventListener("click", (e) => {
      e.preventDefault();
      navigate("subjects");
    });

    container.querySelectorAll("[data-topic-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.topicTab = btn.dataset.topicTab;
        renderCurrentView();
      });
    });

    document.getElementById("logOnTopicBtn").addEventListener("click", () =>
      openLogModal({ date: localTodayStr(), subjectId: topic.subject_id, topicId: topic.id })
    );
    document.getElementById("editTopicBtn").addEventListener("click", () => openTopicModal({ topic }));
    document.getElementById("deleteTopicBtn").addEventListener("click", async () => {
      if (!confirm(`Delete topic "${topic.name}" and its concepts/logs?`)) return;
      try {
        await api(`/api/topics/${topic.id}`, { method: "DELETE" });
        await refreshMetadata();
        showToast("Topic deleted");
        navigate("subject", { subjectId: topic.subject_id });
      } catch (err) {
        showToast(err.message, true);
      }
    });

    const addConceptBtn = document.getElementById("addConceptBtn");
    if (addConceptBtn) addConceptBtn.addEventListener("click", () => openConceptModal(topic.id));

    const toggleNotesBtn = document.getElementById("toggleEditNotesBtn");
    if (toggleNotesBtn) {
      toggleNotesBtn.addEventListener("click", () => {
        state.editingTopicNotes = !state.editingTopicNotes;
        renderCurrentView();
      });
    }
    const saveNotesBtn = document.getElementById("saveTopicNotesBtn");
    if (saveNotesBtn) {
      saveNotesBtn.addEventListener("click", async () => {
        const notes = document.getElementById("topicNotesTextarea").value;
        try {
          await api(`/api/topics/${topic.id}`, { method: "PATCH", body: { notes } });
          state.editingTopicNotes = false;
          showToast("Topic notes saved");
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    const addResBtn = document.getElementById("addResourceBtn");
    if (addResBtn) addResBtn.addEventListener("click", () => openResourceModal(topic.id));

    const linkBtn = document.getElementById("linkTopicBtn");
    if (linkBtn) linkBtn.addEventListener("click", () => openLinkTopicModal(topic));

    const histLogBtn = document.getElementById("topicHistoryLogBtn");
    if (histLogBtn) {
      histLogBtn.addEventListener("click", () =>
        openLogModal({ date: localTodayStr(), subjectId: topic.subject_id, topicId: topic.id })
      );
    }

    container.querySelectorAll("[data-cycle-mastery]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const order = ["learning", "familiar", "mastered"];
        const curr = btn.dataset.currentMastery;
        const next = order[(order.indexOf(curr) + 1) % order.length];
        try {
          await api(`/api/concepts/${btn.dataset.cycleMastery}`, {
            method: "PATCH",
            body: { mastery: next },
          });
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    container.querySelectorAll("[data-edit-concept]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = topic.concepts.find((x) => x.id === Number(btn.dataset.editConcept));
        if (c) openConceptModal(topic.id, c);
      });
    });

    container.querySelectorAll("[data-delete-concept]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this concept?")) return;
        try {
          await api(`/api/concepts/${btn.dataset.deleteConcept}`, { method: "DELETE" });
          await refreshMetadata();
          showToast("Concept deleted");
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    container.querySelectorAll("[data-delete-resource]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await api(`/api/resources/${btn.dataset.deleteResource}`, { method: "DELETE" });
          showToast("Resource removed");
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    container.querySelectorAll("[data-unlink-topic]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await api(`/api/topics/${topic.id}/relations/${btn.dataset.unlinkTopic}`, { method: "DELETE" });
          showToast("Topic unlinked");
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    container.querySelectorAll("[data-study-concept]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = topic.concepts.find((x) => x.id === Number(btn.dataset.studyConcept));
        navigate("study", {
          studyKind: "concept",
          studyId: Number(btn.dataset.studyConcept),
          topicId: topic.id,
          studyMode: c && c.has_markdown ? "read" : "edit",
        });
      });
    });

    container.querySelectorAll("[data-study-topic]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigate("study", {
          studyKind: "topic",
          studyId: Number(btn.dataset.studyTopic),
          topicId: topic.id,
          studyMode: topic.note_file || (topic.notes && topic.notes.trim()) ? "read" : "edit",
        });
      });
    });

    container.querySelectorAll("[data-select-date]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        navigate("daily", { date: el.dataset.selectDate });
      });
    });

    bindSharedCardEvents(container);
  }

  // -------------------------------------------------------------------
  // Dedicated Markdown Study Reader & Editor View
  // -------------------------------------------------------------------

  function defaultStudyTemplate(doc) {
    const title = doc.title || "Study Note";
    const summaryLine = doc.explanation || doc.summary || "Summarize this concept in your own words.";
    return [
      `# ${title}`,
      "",
      "## Overview",
      summaryLine,
      "",
      "## How It Works",
      "- Key mechanism / algorithm steps",
      "- Important edge cases or invariants",
      "",
      "## Trade-offs & Comparison",
      "| Aspect | Pros | Cons |",
      "| --- | --- | --- |",
      "| Scalability | ... | ... |",
      "| Consistency | ... | ... |",
      "",
      "## Real-World Examples & Interview Notes",
      "- Where is this used in production systems?",
      "",
    ].join("\n");
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }

  async function renderStudyView(container) {
    const kind = state.studyKind === "topic" ? "topic" : "concept";
    const id = state.studyId;
    const baseApi = kind === "concept" ? `/api/concepts/${id}/markdown` : `/api/topics/${id}/markdown`;
    const doc = await api(baseApi);
    const isEdit = state.studyMode === "edit";
    const content = doc.content || "";
    const headings = extractMarkdownHeadings(content);

    const breadcrumbTopicLink = `<a href="#" data-open-topic="${doc.topic_id}">${escapeHtml(doc.topic_name || doc.title)}</a>`;
    const breadcrumbHtml =
      kind === "concept"
        ? `
          <a href="#" data-nav="subjects">Subjects</a>
          <span>/</span>
          <a href="#" data-open-subject="${doc.subject_id}">${escapeHtml(doc.subject_name)}</a>
          <span>/</span>
          ${breadcrumbTopicLink}
          <span>/</span>
          <span>${escapeHtml(doc.title)}</span>
        `
        : `
          <a href="#" data-nav="subjects">Subjects</a>
          <span>/</span>
          <a href="#" data-open-subject="${doc.subject_id}">${escapeHtml(doc.subject_name)}</a>
          <span>/</span>
          <a href="#" data-open-topic="${doc.topic_id}">${escapeHtml(doc.title)}</a>
          <span>/</span>
          <span>Study Note (.md)</span>
        `;

    const filePathDisplay = doc.note_file
      ? `notes/${doc.note_file}`
      : "Not saved as a .md file yet — click Save or Upload .md to create it in notes/";

    const bodyHtml = isEdit
      ? `
        <div class="card">
          <div class="form-row" style="align-items:end; margin-bottom:12px;">
            <div class="form-group" style="margin-bottom:0;">
              <label for="studyFilenameInput">Markdown File Path inside <code>notes/</code> (optional)</label>
              <input type="text" id="studyFilenameInput" class="mono" value="${escapeHtml(doc.note_file || "")}" placeholder="Auto: ${escapeHtml(doc.subject_name)}/.../${escapeHtml(doc.title)}.md" />
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="studyUploadBtn">Upload .md File</button>
              <button type="button" class="btn btn-secondary btn-sm" id="studyInsertTplBtn">Insert Study Template</button>
              <button type="button" class="btn btn-primary btn-sm" id="studySaveBtn">Save .md File</button>
            </div>
          </div>
          <div class="study-split">
            <div>
              <label for="studyEditorArea">Markdown Source (Ctrl+S to save)</label>
              <textarea id="studyEditorArea" class="study-editor-area" placeholder="# ${escapeHtml(doc.title)}\n\nWrite your study notes in Markdown...">${escapeHtml(content)}</textarea>
            </div>
            <div>
              <label>Live Study Preview</label>
              <div class="study-preview-pane" id="studyPreviewPane">
                ${renderMarkdown(content, { prose: true })}
              </div>
            </div>
          </div>
        </div>
      `
      : content.trim()
      ? `
        <div class="${headings.length ? "study-layout" : ""}">
          ${
            headings.length
              ? `
              <aside class="study-toc">
                <div class="small muted" style="font-weight:700; text-transform:uppercase; letter-spacing:0.05em; margin-bottom:8px;">
                  Contents
                </div>
                ${headings
                  .map(
                    (h) =>
                      `<a class="toc-link lvl-${h.level}" data-scroll-sec="${escapeHtml(h.id)}">${escapeHtml(h.text)}</a>`
                  )
                  .join("")}
              </aside>
            `
              : ""
          }
          <article class="card">
            ${renderMarkdown(content, { prose: true })}
          </article>
        </div>
      `
      : `
        <div class="empty-state">
          <h3>No Markdown study content yet for "${escapeHtml(doc.title)}"</h3>
          <p class="muted" style="max-width:520px; margin:0 auto 16px;">
            Write study notes right here, start from a structured template, or upload an existing <code>.md</code> file. It will be saved as a real <code>.md</code> file inside <code>notes/</code>.
          </p>
          <div class="header-actions" style="justify-content:center;">
            <button class="btn btn-primary" id="studyStartTemplateBtn">Start from Study Template</button>
            <button class="btn btn-secondary" id="studyUploadEmptyBtn">Upload .md File</button>
            <button class="btn btn-secondary" id="studyWriteBlankBtn">Write Blank Markdown</button>
          </div>
        </div>
      `;

    container.innerHTML = `
      <input type="file" id="studyHiddenFileInput" accept=".md,.markdown,.txt" class="hidden" />
      <div class="breadcrumb">${breadcrumbHtml}</div>

      <div class="page-header">
        <div>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <span class="badge badge-subject" style="background:${escapeHtml(doc.subject_color)}">${escapeHtml(doc.subject_name)}</span>
            <h1 class="page-title">${escapeHtml(doc.title)}</h1>
            ${
              kind === "concept"
                ? `<button class="badge mastery-btn badge-${escapeHtml(doc.mastery)}" id="studyMasteryBtn" data-current-mastery="${escapeHtml(doc.mastery)}" title="Click to update mastery">${escapeHtml(doc.mastery)}</button>`
                : ""
            }
          </div>
          <p class="page-subtitle">
            ${kind === "concept" ? `Study Markdown under Topic: ${escapeHtml(doc.topic_name)}` : escapeHtml(doc.summary || "Topic Markdown Study Note")}
          </p>
        </div>
        <div class="header-actions">
          <button class="btn btn-secondary" data-open-topic="${doc.topic_id}">← Back to Topic</button>
          <button class="btn ${!isEdit ? "btn-primary" : "btn-secondary"}" id="studyModeReadBtn">Read &amp; Study</button>
          <button class="btn ${isEdit ? "btn-primary" : "btn-secondary"}" id="studyModeEditBtn">Edit Markdown</button>
        </div>
      </div>

      <div class="study-file-bar">
        <div class="file-path-pill" title="${escapeHtml(doc.abs_path || filePathDisplay)}">
          <span>📄</span>
          <span>${escapeHtml(doc.abs_path || filePathDisplay)}</span>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" id="studyBarUploadBtn">Upload .md</button>
          ${doc.abs_path ? `<button class="btn btn-secondary btn-sm" id="studyCopyPathBtn">Copy Path</button>` : ""}
          <button class="btn btn-secondary btn-sm" id="studyOpenOsBtn" title="Open the .md file in your system editor / viewer">Open .md File</button>
          <button class="btn btn-secondary btn-sm" id="studyDownloadBtn">Download .md</button>
        </div>
      </div>

      ${bodyHtml}
    `;

    container.querySelector('[data-nav="subjects"]').addEventListener("click", (e) => {
      e.preventDefault();
      navigate("subjects");
    });

    document.getElementById("studyModeReadBtn").addEventListener("click", () => {
      state.studyMode = "read";
      renderCurrentView();
    });
    document.getElementById("studyModeEditBtn").addEventListener("click", () => {
      state.studyMode = "edit";
      renderCurrentView();
    });

    const masteryBtn = document.getElementById("studyMasteryBtn");
    if (masteryBtn) {
      masteryBtn.addEventListener("click", async () => {
        const order = ["learning", "familiar", "mastered"];
        const next = order[(order.indexOf(masteryBtn.dataset.currentMastery) + 1) % order.length];
        try {
          await api(`/api/concepts/${id}`, { method: "PATCH", body: { mastery: next } });
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    const fileInput = document.getElementById("studyHiddenFileInput");
    const triggerFilePick = () => fileInput.click();
    document.getElementById("studyBarUploadBtn").addEventListener("click", triggerFilePick);

    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        if (state.studyMode === "edit" && document.getElementById("studyEditorArea")) {
          document.getElementById("studyEditorArea").value = text;
          document.getElementById("studyPreviewPane").innerHTML = renderMarkdown(text, { prose: true });
          const fnInput = document.getElementById("studyFilenameInput");
          if (fnInput && !fnInput.value.trim()) fnInput.value = file.name;
          showToast(`Loaded "${file.name}" into editor — click Save .md File to persist.`);
        } else {
          const payload = { content: text };
          if (!doc.note_file && file.name) payload.filename = file.name;
          const saved = await api(baseApi, { method: "PUT", body: payload });
          await refreshMetadata();
          showToast(`Saved ${saved.note_file}`);
          state.studyMode = "read";
          renderCurrentView();
        }
      } catch (err) {
        showToast(err.message, true);
      }
      fileInput.value = "";
    });

    const copyBtn = document.getElementById("studyCopyPathBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        try {
          await copyText(doc.abs_path);
          showToast("File path copied to clipboard");
        } catch (_) {
          showToast(doc.abs_path);
        }
      });
    }

    document.getElementById("studyOpenOsBtn").addEventListener("click", async () => {
      try {
        const res = await api(`${baseApi}/open`, { method: "POST", body: {} });
        showToast(`Opened ${res.note_file}`);
        if (!doc.note_file) renderCurrentView();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    document.getElementById("studyDownloadBtn").addEventListener("click", () => {
      window.location.href = apiUrl(`${baseApi}/download`);
    });

    container.querySelectorAll("[data-scroll-sec]").forEach((link) => {
      link.addEventListener("click", () => {
        const target = document.getElementById(link.dataset.scrollSec);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    if (isEdit) {
      const editor = document.getElementById("studyEditorArea");
      const preview = document.getElementById("studyPreviewPane");
      const filenameInput = document.getElementById("studyFilenameInput");

      async function saveEditorMarkdown() {
        try {
          const fn = filenameInput.value.trim();
          const saved = await api(baseApi, {
            method: "PUT",
            body: { content: editor.value, filename: fn || null },
          });
          await refreshMetadata();
          showToast(`Saved to notes/${saved.note_file}`);
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      }

      editor.addEventListener("input", () => {
        preview.innerHTML = renderMarkdown(editor.value, { prose: true });
      });
      editor.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          saveEditorMarkdown();
        }
      });
      document.getElementById("studyUploadBtn").addEventListener("click", triggerFilePick);
      document.getElementById("studyInsertTplBtn").addEventListener("click", () => {
        if (editor.value.trim() && !confirm("Replace current editor text with the study template?")) return;
        editor.value = defaultStudyTemplate(doc);
        preview.innerHTML = renderMarkdown(editor.value, { prose: true });
      });
      document.getElementById("studySaveBtn").addEventListener("click", saveEditorMarkdown);
      editor.focus();
    } else if (!content.trim()) {
      document.getElementById("studyStartTemplateBtn").addEventListener("click", async () => {
        try {
          await api(baseApi, { method: "PUT", body: { content: defaultStudyTemplate(doc) } });
          await refreshMetadata();
          state.studyMode = "edit";
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
      document.getElementById("studyUploadEmptyBtn").addEventListener("click", triggerFilePick);
      document.getElementById("studyWriteBlankBtn").addEventListener("click", () => {
        state.studyMode = "edit";
        renderCurrentView();
      });
    }

    bindSharedCardEvents(container);
  }

  // -------------------------------------------------------------------
  // Search Topics View
  // -------------------------------------------------------------------

  async function renderSearchView(container) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Search Topics</h1>
          <p class="page-subtitle">Find topics immediately by name, or expand to match concepts, tags, and notes.</p>
        </div>
      </div>

      <div class="card" style="margin-bottom: 18px;">
        <div class="form-row" style="align-items:end;">
          <div class="form-group" style="margin-bottom:0;">
            <label for="topicSearchInput">Topic name or keyword</label>
            <input type="search" id="topicSearchInput" value="${escapeHtml(state.searchQuery)}" placeholder="Type a topic name (e.g. Dijkstra, Eigenvalues, Indexing)..." />
          </div>
          <div style="display:flex; align-items:center; gap:10px; height:38px;">
            <label style="display:flex; align-items:center; gap:6px; margin:0; cursor:pointer;">
              <input type="checkbox" id="includeContentCheck" ${state.searchIncludeContent ? "checked" : ""} style="width:auto;" />
              Also search inside concepts, tags &amp; notes
            </label>
          </div>
        </div>

        <div class="filter-pills" style="margin-top: 12px; margin-bottom: 0;">
          <button class="pill-btn${state.searchSubjectId === null ? " active" : ""}" data-filter-subj="">All Subjects</button>
          ${state.subjects
            .map(
              (s) => `
              <button class="pill-btn${state.searchSubjectId === s.id ? " active" : ""}" data-filter-subj="${s.id}">
                <span class="dot" style="display:inline-block; margin-right:5px; background:${escapeHtml(s.color)}"></span>
                ${escapeHtml(s.name)}
              </button>
            `
            )
            .join("")}
        </div>
      </div>

      <div id="searchResultsArea"></div>
    `;

    const input = document.getElementById("topicSearchInput");
    const check = document.getElementById("includeContentCheck");

    async function runTopicSearch() {
      const q = input.value.trim();
      state.searchQuery = input.value;
      state.searchIncludeContent = check.checked;

      const params = new URLSearchParams();
      params.set("q", q);
      if (state.searchSubjectId !== null) params.set("subject_id", String(state.searchSubjectId));
      if (state.searchIncludeContent) params.set("include_content", "true");

      const [topicRes, allRes] = await Promise.all([
        api(`/api/topics/search?${params.toString()}`),
        q ? api(`/api/search?q=${encodeURIComponent(q)}`) : Promise.resolve(null),
      ]);

      const area = document.getElementById("searchResultsArea");
      const topics = topicRes.topics || [];
      let html = `
        <div style="margin-bottom: 10px;" class="small muted">
          Showing ${topics.length} ${topics.length === 1 ? "topic" : "topics"}${q ? ` matching "${escapeHtml(q)}"` : ""}
        </div>
      `;

      if (topics.length) {
        html += `<div class="cards-grid">${topics.map((t) => renderTopicCard(t, q)).join("")}</div>`;
      } else {
        html += `
          <div class="empty-state">
            <h3>No topics found</h3>
            <p class="muted">Try another search term or enable "Also search inside concepts, tags &amp; notes".</p>
          </div>
        `;
      }

      if (allRes && (allRes.concepts.length || allRes.logs.length)) {
        html += '<div class="two-col" style="margin-top: 18px;">';
        html += `
          <div class="card">
            <div class="card-header"><h3 class="card-title">Matching Concepts (${allRes.concepts.length})</h3></div>
            ${
              allRes.concepts.length
                ? allRes.concepts
                    .map(
                      (c) => `
                    <div class="list-row clickable" data-open-topic="${c.topic_id}">
                      <div>
                        <strong>${highlightMatch(c.title, q)}</strong>
                        <div class="small muted">${escapeHtml(c.subject_name)} / ${escapeHtml(c.topic_name)}</div>
                      </div>
                      <span class="badge badge-${escapeHtml(c.mastery)}">${escapeHtml(c.mastery)}</span>
                    </div>
                  `
                    )
                    .join("")
                : '<p class="muted small">None</p>'
            }
          </div>
        `;
        html += `
          <div class="card">
            <div class="card-header"><h3 class="card-title">Matching Daily Logs (${allRes.logs.length})</h3></div>
            ${
              allRes.logs.length
                ? allRes.logs
                    .map(
                      (l) => `
                    <div class="list-row clickable" data-select-date="${escapeHtml(l.learned_date)}">
                      <div>
                        <strong>${highlightMatch(l.title, q)}</strong>
                        <div class="small muted mono">${escapeHtml(l.learned_date)} · ${escapeHtml(l.topic_name)}</div>
                      </div>
                    </div>
                  `
                    )
                    .join("")
                : '<p class="muted small">None</p>'
            }
          </div>
        `;
        html += "</div>";
      }

      area.innerHTML = html;
      bindSharedCardEvents(area);
      area.querySelectorAll("[data-select-date]").forEach((el) => {
        el.addEventListener("click", () => navigate("daily", { date: el.dataset.selectDate }));
      });
    }

    let timer = null;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(runTopicSearch, 120);
    });
    check.addEventListener("change", runTopicSearch);
    container.querySelectorAll("[data-filter-subj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.searchSubjectId = btn.dataset.filterSubj ? Number(btn.dataset.filterSubj) : null;
        renderSearchView(container);
      });
    });

    input.focus();
    await runTopicSearch();
  }

  // -------------------------------------------------------------------
  // Shared Card Bindings
  // -------------------------------------------------------------------

  function bindSharedCardEvents(scope) {
    scope.querySelectorAll("[data-open-topic]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (el.tagName === "A") e.preventDefault();
        navigate("topic", { topicId: Number(el.dataset.openTopic) });
      });
    });
    scope.querySelectorAll("[data-open-subject]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (el.tagName === "A") e.preventDefault();
        navigate("subject", { subjectId: Number(el.dataset.openSubject) });
      });
    });
    scope.querySelectorAll("[data-open-day]").forEach((el) => {
      el.addEventListener("click", () => {
        navigate("daily", { date: el.dataset.openDay });
      });
    });
    scope.querySelectorAll("[data-edit-log]").forEach((btn) => {
      btn.addEventListener("click", () => openEditLogModal(Number(btn.dataset.editLog)));
    });
    scope.querySelectorAll("[data-delete-log]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this daily learning entry? (Any concepts added to the topic will remain.)")) return;
        try {
          await api(`/api/daily/${btn.dataset.deleteLog}`, { method: "DELETE" });
          await refreshMetadata();
          showToast("Learning entry deleted");
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  }

  // -------------------------------------------------------------------
  // Modals
  // -------------------------------------------------------------------

  function showModal(title, htmlContent) {
    document.getElementById("modalTitle").textContent = title;
    document.getElementById("modalBody").innerHTML = htmlContent;
    document.getElementById("modalBackdrop").classList.remove("hidden");
  }

  function closeModal() {
    document.getElementById("modalBackdrop").classList.add("hidden");
    document.getElementById("modalBody").innerHTML = "";
  }

  function openSubjectModal(existing = null) {
    const isEdit = Boolean(existing);
    const chosenColor = existing ? existing.color : PALETTE[state.subjects.length % PALETTE.length];

    showModal(
      isEdit ? "Edit Subject" : "Create New Subject",
      `
      <form id="subjectForm">
        <div class="form-group">
          <label for="subjNameInput">Subject Name *</label>
          <input type="text" id="subjNameInput" required value="${escapeHtml(existing?.name || "")}" placeholder="e.g. Computer Science, Economics, Spanish" />
        </div>
        <div class="form-group">
          <label for="subjDescInput">Description</label>
          <textarea id="subjDescInput" placeholder="What does this subject cover?">${escapeHtml(existing?.description || "")}</textarea>
        </div>
        <div class="form-group">
          <label>Accent Color</label>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${PALETTE.map(
              (c) => `
              <label style="display:inline-flex; align-items:center; gap:4px; cursor:pointer; margin:0;">
                <input type="radio" name="subjColor" value="${c}" ${c === chosenColor ? "checked" : ""} style="width:auto;" />
                <span class="dot" style="width:18px; height:18px; background:${c}"></span>
              </label>
            `
            ).join("")}
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Create Subject"}</button>
        </div>
      </form>
      `
    );

    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
    document.getElementById("subjNameInput").focus();
    document.getElementById("subjectForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("subjNameInput").value;
      const description = document.getElementById("subjDescInput").value;
      const color = document.querySelector('input[name="subjColor"]:checked')?.value || PALETTE[0];
      try {
        const res = await api(isEdit ? `/api/subjects/${existing.id}` : "/api/subjects", {
          method: isEdit ? "PATCH" : "POST",
          body: { name, description, color },
        });
        await refreshMetadata();
        closeModal();
        showToast(isEdit ? "Subject updated" : "Subject created");
        navigate("subject", { subjectId: res.id });
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function openTopicModal(opts = {}) {
    const existing = opts.topic || null;
    const isEdit = Boolean(existing);
    const defaultSubjId = existing ? existing.subject_id : opts.subjectId || state.subjects[0]?.id || "";

    showModal(
      isEdit ? "Edit Topic" : "Create New Topic",
      `
      <form id="topicForm">
        <div class="form-row">
          <div class="form-group">
            <label for="topicSubjSelect">Subject *</label>
            <select id="topicSubjSelect">
              ${state.subjects
                .map(
                  (s) =>
                    `<option value="${s.id}" ${s.id === defaultSubjId ? "selected" : ""}>${escapeHtml(s.name)}</option>`
                )
                .join("")}
              <option value="__new__" ${state.subjects.length === 0 ? "selected" : ""}>＋ New Subject...</option>
            </select>
          </div>
          <div class="form-group ${state.subjects.length === 0 ? "" : "hidden"}" id="topicNewSubjWrap">
            <label for="topicNewSubjInput">New Subject Name *</label>
            <input type="text" id="topicNewSubjInput" placeholder="e.g. Physics" />
          </div>
        </div>
        <div class="form-group">
          <label for="topicNameInput">Topic Name *</label>
          <input type="text" id="topicNameInput" required value="${escapeHtml(existing?.name || "")}" placeholder="e.g. Graph Algorithms" />
        </div>
        <div class="form-group">
          <label for="topicSummaryInput">Summary</label>
          <input type="text" id="topicSummaryInput" value="${escapeHtml(existing?.summary || "")}" placeholder="One-line overview of this topic" />
        </div>
        <div class="form-group">
          <label for="topicTagsInput">Tags (comma-separated)</label>
          <input type="text" id="topicTagsInput" value="${escapeHtml(existing?.tags || "")}" placeholder="algorithms, graphs, interview-prep" />
        </div>
        <div class="form-group">
          <label for="topicNotesInput">Notes (Markdown supported)</label>
          <textarea id="topicNotesInput" placeholder="Key mental models, formulas, or cheat-sheet notes...">${escapeHtml(existing?.notes || "")}</textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Create Topic"}</button>
        </div>
      </form>
      `
    );

    const subjSelect = document.getElementById("topicSubjSelect");
    const newSubjWrap = document.getElementById("topicNewSubjWrap");
    subjSelect.addEventListener("change", () => {
      newSubjWrap.classList.toggle("hidden", subjSelect.value !== "__new__");
    });

    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
    document.getElementById("topicNameInput").focus();
    document.getElementById("topicForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        name: document.getElementById("topicNameInput").value,
        summary: document.getElementById("topicSummaryInput").value,
        tags: document.getElementById("topicTagsInput").value,
        notes: document.getElementById("topicNotesInput").value,
      };
      if (subjSelect.value === "__new__") {
        payload.subject_name = document.getElementById("topicNewSubjInput").value;
      } else {
        payload.subject_id = Number(subjSelect.value);
      }

      try {
        const res = await api(isEdit ? `/api/topics/${existing.id}` : "/api/topics", {
          method: isEdit ? "PATCH" : "POST",
          body: payload,
        });
        await refreshMetadata();
        closeModal();
        showToast(isEdit ? "Topic updated" : "Topic created");
        navigate("topic", { topicId: res.id });
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function openConceptModal(topicId, existing = null) {
    const isEdit = Boolean(existing);
    let uploadedMarkdown = "";
    let uploadedFilename = "";

    showModal(
      isEdit ? "Edit Concept" : "Add Concept",
      `
      <form id="conceptForm">
        <div class="form-row">
          <div class="form-group">
            <label for="conceptTitleInput">Concept Name *</label>
            <input type="text" id="conceptTitleInput" required value="${escapeHtml(existing?.title || "")}" placeholder="e.g. Gossip Protocol" />
          </div>
          <div class="form-group">
            <label for="conceptMasterySelect">Mastery Level</label>
            <select id="conceptMasterySelect">
              ${["learning", "familiar", "mastered"]
                .map(
                  (m) =>
                    `<option value="${m}" ${(existing?.mastery || "learning") === m ? "selected" : ""}>${m}</option>`
                )
                .join("")}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="conceptExplInput">Short Summary / Explanation (Markdown supported)</label>
          <textarea id="conceptExplInput" placeholder="How does this concept work? Why is it important?">${escapeHtml(existing?.explanation || "")}</textarea>
        </div>
        <div class="form-group">
          <label for="conceptExampleInput">Code / Example / Formula</label>
          <textarea id="conceptExampleInput" class="mono" placeholder="Optional code snippet or concrete example...">${escapeHtml(existing?.example || "")}</textarea>
        </div>
        <div class="form-group" style="padding:10px; border:1px dashed var(--border); border-radius:8px; background:var(--bg);">
          <label for="conceptMdFileInput">Study Markdown File (.md) — Optional</label>
          <input type="file" id="conceptMdFileInput" accept=".md,.markdown,.txt" />
          <div id="conceptMdFileStatus" class="small muted" style="margin-top:6px;">
            ${existing?.note_file ? `Linked file: <span class="mono">notes/${escapeHtml(existing.note_file)}</span>` : "Upload an existing .md file, or check below to create one you can open and study."}
          </div>
          ${
            !isEdit
              ? `
            <label style="display:flex; align-items:center; gap:6px; margin:8px 0 0; cursor:pointer; font-weight:500;">
              <input type="checkbox" id="conceptCreateMdCheck" style="width:auto;" />
              Create &amp; open a <code>.md</code> study file right after adding
            </label>
          `
              : ""
          }
        </div>
        <div class="modal-actions">
          ${
            isEdit
              ? `<button type="button" class="btn btn-secondary" id="conceptOpenStudyBtn" style="margin-right:auto;">Open &amp; Study .md</button>`
              : ""
          }
          <button type="button" class="btn btn-secondary" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Add Concept"}</button>
        </div>
      </form>
      `
    );

    const mdInput = document.getElementById("conceptMdFileInput");
    const mdStatus = document.getElementById("conceptMdFileStatus");
    mdInput.addEventListener("change", async () => {
      const file = mdInput.files?.[0];
      if (!file) return;
      uploadedMarkdown = await file.text();
      uploadedFilename = file.name;
      mdStatus.innerHTML = `Ready to attach <strong>${escapeHtml(file.name)}</strong> (${uploadedMarkdown.length} chars).`;
    });

    if (isEdit) {
      document.getElementById("conceptOpenStudyBtn").addEventListener("click", () => {
        closeModal();
        navigate("study", {
          studyKind: "concept",
          studyId: existing.id,
          topicId,
          studyMode: existing.has_markdown ? "read" : "edit",
        });
      });
    }

    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
    document.getElementById("conceptTitleInput").focus();
    document.getElementById("conceptForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const createMdCheck = document.getElementById("conceptCreateMdCheck");
      const wantStudy = Boolean(createMdCheck?.checked);
      const body = {
        title: document.getElementById("conceptTitleInput").value,
        mastery: document.getElementById("conceptMasterySelect").value,
        explanation: document.getElementById("conceptExplInput").value,
        example: document.getElementById("conceptExampleInput").value,
      };
      if (!isEdit && (uploadedMarkdown || wantStudy)) {
        body.study_markdown = uploadedMarkdown;
        body.create_note_file = true;
        if (uploadedFilename) body.note_filename = uploadedFilename;
      }

      try {
        const saved = await api(isEdit ? `/api/concepts/${existing.id}` : `/api/topics/${topicId}/concepts`, {
          method: isEdit ? "PATCH" : "POST",
          body,
        });
        if (isEdit && uploadedMarkdown) {
          await api(`/api/concepts/${existing.id}/markdown`, {
            method: "PUT",
            body: { content: uploadedMarkdown, filename: uploadedFilename || null },
          });
        }
        await refreshMetadata();
        closeModal();
        showToast(isEdit ? "Concept updated" : "Concept added");
        if (!isEdit && wantStudy && !uploadedMarkdown) {
          navigate("study", { studyKind: "concept", studyId: saved.id, topicId, studyMode: "edit" });
        } else {
          renderCurrentView();
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function openResourceModal(topicId) {
    showModal(
      "Add Related Resource",
      `
      <form id="resourceForm">
        <div class="form-row">
          <div class="form-group">
            <label for="resTitleInput">Title *</label>
            <input type="text" id="resTitleInput" required placeholder="e.g. Official Documentation / Chapter 4" />
          </div>
          <div class="form-group">
            <label for="resKindSelect">Type</label>
            <select id="resKindSelect">
              <option value="article">Article</option>
              <option value="video">Video</option>
              <option value="book">Book</option>
              <option value="docs">Docs</option>
              <option value="code">Code</option>
              <option value="note">Note</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="resUrlInput">URL (optional)</label>
          <input type="url" id="resUrlInput" placeholder="https://..." />
        </div>
        <div class="form-group">
          <label for="resNotesInput">Notes (optional)</label>
          <textarea id="resNotesInput" placeholder="Why this resource is helpful..."></textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Add Resource</button>
        </div>
      </form>
      `
    );

    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
    document.getElementById("resTitleInput").focus();
    document.getElementById("resourceForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await api(`/api/topics/${topicId}/resources`, {
          method: "POST",
          body: {
            title: document.getElementById("resTitleInput").value,
            kind: document.getElementById("resKindSelect").value,
            url: document.getElementById("resUrlInput").value,
            notes: document.getElementById("resNotesInput").value,
          },
        });
        closeModal();
        showToast("Resource added");
        renderCurrentView();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function openLinkTopicModal(topic) {
    const existingIds = new Set([topic.id, ...(topic.related_topics || []).map((r) => r.id)]);
    const candidates = state.allTopics.filter((t) => !existingIds.has(t.id));

    if (!candidates.length) {
      showToast("No other unlinked topics available to link yet.", true);
      return;
    }

    showModal(
      `Link Related Topic to "${topic.name}"`,
      `
      <form id="linkTopicForm">
        <div class="form-group">
          <label for="relTopicSelect">Related Topic *</label>
          <select id="relTopicSelect">
            ${candidates
              .map(
                (t) =>
                  `<option value="${t.id}">[${escapeHtml(t.subject_name)}] ${escapeHtml(t.name)}</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="form-group">
          <label for="relNoteInput">Relationship Note (optional)</label>
          <input type="text" id="relNoteInput" placeholder="e.g. Prerequisite, Builds upon, Contrast with..." />
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Link Topic</button>
        </div>
      </form>
      `
    );

    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
    document.getElementById("linkTopicForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await api(`/api/topics/${topic.id}/relations`, {
          method: "POST",
          body: {
            related_topic_id: Number(document.getElementById("relTopicSelect").value),
            relation_note: document.getElementById("relNoteInput").value,
          },
        });
        closeModal();
        showToast("Topics linked");
        renderCurrentView();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  function openLogModal(opts = {}) {
    const defaultDate = opts.date || localTodayStr();
    const defaultSubjId = opts.subjectId || state.subjects[0]?.id || "__new__";

    showModal(
      "Register Daily Learning",
      `
      <form id="dailyLogForm">
        <div class="form-row">
          <div class="form-group">
            <label for="logDateInput">Date *</label>
            <input type="date" id="logDateInput" required value="${escapeHtml(defaultDate)}" />
          </div>
          <div class="form-group">
            <label for="logDurationInput">Time Spent (minutes, optional)</label>
            <input type="number" id="logDurationInput" min="0" placeholder="e.g. 45" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label for="logSubjSelect">Subject *</label>
            <select id="logSubjSelect">
              ${state.subjects
                .map(
                  (s) =>
                    `<option value="${s.id}" ${s.id === defaultSubjId ? "selected" : ""}>${escapeHtml(s.name)}</option>`
                )
                .join("")}
              <option value="__new__" ${defaultSubjId === "__new__" ? "selected" : ""}>＋ Create New Subject...</option>
            </select>
            <input type="text" id="logNewSubjInput" class="${defaultSubjId === "__new__" ? "" : "hidden"}" placeholder="New subject name" style="margin-top:6px;" />
          </div>

          <div class="form-group">
            <label for="logTopicSelect">Topic *</label>
            <select id="logTopicSelect"></select>
            <input type="text" id="logNewTopicInput" class="hidden" placeholder="New topic name" style="margin-top:6px;" />
          </div>
        </div>

        <div class="form-group">
          <label for="logTitleInput">What did you learn? (Headline) *</label>
          <input type="text" id="logTitleInput" required placeholder="e.g. Understood B-Tree splits and composite index ordering" />
        </div>

        <div class="form-group">
          <label for="logNotesInput">Detailed Notes / Takeaways (Markdown)</label>
          <textarea id="logNotesInput" placeholder="Summarize key insights, edge cases, or examples you practiced..."></textarea>
        </div>

        <div class="form-group">
          <label for="logConceptsSummary">Quick Concepts Covered (optional)</label>
          <input type="text" id="logConceptsSummary" placeholder="e.g. Leftmost prefix rule, Covering index" />
        </div>

        <div class="form-group">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <label style="margin:0;">Also save new Concept card(s) to this Topic</label>
            <button type="button" class="btn btn-secondary btn-sm" id="addDraftConceptBtn">＋ Add Concept</button>
          </div>
          <div id="draftConceptsList"></div>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" id="modalCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Daily Entry</button>
        </div>
      </form>
      `
    );

    const subjSelect = document.getElementById("logSubjSelect");
    const newSubjInput = document.getElementById("logNewSubjInput");
    const topicSelect = document.getElementById("logTopicSelect");
    const newTopicInput = document.getElementById("logNewTopicInput");
    const draftList = document.getElementById("draftConceptsList");

    function populateTopicsDropdown(preferredTopicId = null) {
      const val = subjSelect.value;
      const isNewSubj = val === "__new__";
      newSubjInput.classList.toggle("hidden", !isNewSubj);

      const topics = isNewSubj
        ? []
        : state.allTopics.filter((t) => t.subject_id === Number(val));

      topicSelect.innerHTML =
        topics
          .map(
            (t) =>
              `<option value="${t.id}" ${preferredTopicId === t.id ? "selected" : ""}>${escapeHtml(t.name)}</option>`
          )
          .join("") +
        `<option value="__new__" ${topics.length === 0 ? "selected" : ""}>＋ Create New Topic...</option>`;

      toggleNewTopicInput();
    }

    function toggleNewTopicInput() {
      newTopicInput.classList.toggle("hidden", topicSelect.value !== "__new__");
    }

    subjSelect.addEventListener("change", () => populateTopicsDropdown());
    topicSelect.addEventListener("change", toggleNewTopicInput);
    populateTopicsDropdown(opts.topicId || null);

    document.getElementById("addDraftConceptBtn").addEventListener("click", () => {
      const item = document.createElement("div");
      item.className = "concept-draft-item";
      item.dataset.mdContent = "";
      item.dataset.mdFilename = "";
      item.innerHTML = `
        <div style="display:flex; gap:8px; margin-bottom:6px;">
          <input type="text" class="draft-c-title" placeholder="Concept title * (e.g. Gossip Protocol)" style="flex:1;" />
          <select class="draft-c-mastery" style="width:120px;">
            <option value="learning">learning</option>
            <option value="familiar">familiar</option>
            <option value="mastered">mastered</option>
          </select>
          <button type="button" class="btn btn-ghost btn-sm remove-draft-btn" style="color:var(--danger);">✕</button>
        </div>
        <input type="text" class="draft-c-expl" placeholder="Short explanation..." style="margin-bottom:6px;" />
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <label style="display:flex; align-items:center; gap:6px; margin:0; font-weight:500; font-size:12px; cursor:pointer;">
            <input type="checkbox" class="draft-c-create-md" style="width:auto;" />
            Create .md study file
          </label>
          <div style="display:flex; align-items:center; gap:6px;">
            <input type="file" class="draft-c-file hidden" accept=".md,.markdown,.txt" />
            <button type="button" class="btn btn-secondary btn-sm draft-c-upload-btn">Attach .md</button>
            <span class="small muted draft-c-file-label"></span>
          </div>
        </div>
      `;
      const fileInput = item.querySelector(".draft-c-file");
      const fileLabel = item.querySelector(".draft-c-file-label");
      item.querySelector(".draft-c-upload-btn").addEventListener("click", () => fileInput.click());
      fileInput.addEventListener("change", async () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        item.dataset.mdContent = await f.text();
        item.dataset.mdFilename = f.name;
        item.querySelector(".draft-c-create-md").checked = true;
        fileLabel.textContent = f.name;
      });
      item.querySelector(".remove-draft-btn").addEventListener("click", () => item.remove());
      draftList.appendChild(item);
      item.querySelector(".draft-c-title").focus();
    });

    document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
    document.getElementById("logTitleInput").focus();

    document.getElementById("dailyLogForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const newConcepts = Array.from(draftList.querySelectorAll(".concept-draft-item"))
        .map((row) => ({
          title: row.querySelector(".draft-c-title").value.trim(),
          explanation: row.querySelector(".draft-c-expl").value.trim(),
          mastery: row.querySelector(".draft-c-mastery").value,
          create_note_file: row.querySelector(".draft-c-create-md").checked,
          study_markdown: row.dataset.mdContent || "",
          note_filename: row.dataset.mdFilename || null,
        }))
        .filter((c) => c.title);

      const durationRaw = document.getElementById("logDurationInput").value;
      const body = {
        learned_date: document.getElementById("logDateInput").value,
        title: document.getElementById("logTitleInput").value,
        notes: document.getElementById("logNotesInput").value,
        concepts_summary: document.getElementById("logConceptsSummary").value,
        duration_minutes: durationRaw === "" ? null : Number(durationRaw),
        new_concepts: newConcepts,
      };

      if (subjSelect.value === "__new__") {
        body.subject_name = newSubjInput.value;
        body.topic_name = newTopicInput.value;
      } else {
        body.subject_id = Number(subjSelect.value);
        if (topicSelect.value === "__new__") {
          body.topic_name = newTopicInput.value;
        } else {
          body.topic_id = Number(topicSelect.value);
        }
      }

      try {
        const created = await api("/api/daily", { method: "POST", body });
        await refreshMetadata();
        closeModal();
        showToast(`Logged for ${created.learned_date}`);
        if (state.view === "daily") {
          state.selectedDate = created.learned_date;
          state.calendarMonth = created.learned_date.slice(0, 7);
        }
        renderCurrentView();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  async function openEditLogModal(logId) {
    try {
      const log = await api(`/api/daily/${logId}`);

      showModal(
        "Edit Daily Learning Entry",
        `
        <form id="editLogForm">
          <div class="form-row">
            <div class="form-group">
              <label for="editLogDate">Date *</label>
              <input type="date" id="editLogDate" required value="${escapeHtml(log.learned_date)}" />
            </div>
            <div class="form-group">
              <label for="editLogDuration">Duration (minutes)</label>
              <input type="number" id="editLogDuration" min="0" value="${log.duration_minutes != null ? log.duration_minutes : ""}" />
            </div>
          </div>
          <div class="form-group">
            <label for="editLogTopic">Topic *</label>
            <select id="editLogTopic">
              ${state.allTopics
                .map(
                  (t) =>
                    `<option value="${t.id}" ${t.id === log.topic_id ? "selected" : ""}>[${escapeHtml(t.subject_name)}] ${escapeHtml(t.name)}</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="form-group">
            <label for="editLogTitle">Headline *</label>
            <input type="text" id="editLogTitle" required value="${escapeHtml(log.title)}" />
          </div>
          <div class="form-group">
            <label for="editLogNotes">Detailed Notes</label>
            <textarea id="editLogNotes">${escapeHtml(log.notes || "")}</textarea>
          </div>
          <div class="form-group">
            <label for="editLogConceptsSummary">Concepts Covered</label>
            <input type="text" id="editLogConceptsSummary" value="${escapeHtml(log.concepts_summary || "")}" />
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" id="modalCancelBtn">Cancel</button>
            <button type="submit" class="btn btn-primary">Save Changes</button>
          </div>
        </form>
        `
      );

      document.getElementById("modalCancelBtn").addEventListener("click", closeModal);
      document.getElementById("editLogForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const durVal = document.getElementById("editLogDuration").value;
        try {
          const updated = await api(`/api/daily/${log.id}`, {
            method: "PATCH",
            body: {
              learned_date: document.getElementById("editLogDate").value,
              topic_id: Number(document.getElementById("editLogTopic").value),
              title: document.getElementById("editLogTitle").value,
              notes: document.getElementById("editLogNotes").value,
              concepts_summary: document.getElementById("editLogConceptsSummary").value,
              duration_minutes: durVal === "" ? null : Number(durVal),
            },
          });
          await refreshMetadata();
          closeModal();
          showToast("Entry updated");
          state.selectedDate = updated.learned_date;
          state.calendarMonth = updated.learned_date.slice(0, 7);
          renderCurrentView();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // -------------------------------------------------------------------
  // Global Search Bar & Initialization
  // -------------------------------------------------------------------

  function initGlobalSearch() {
    const input = document.getElementById("globalSearchInput");
    const dropdown = document.getElementById("globalSearchDropdown");
    let timer = null;

    async function updateDropdown() {
      const q = input.value.trim();
      if (!q) {
        dropdown.classList.add("hidden");
        dropdown.innerHTML = "";
        return;
      }
      try {
        const res = await api(`/api/search?q=${encodeURIComponent(q)}`);
        const items = [];
        if (res.topics.length) {
          items.push('<div class="dropdown-section-label">Topics by Name</div>');
          for (const t of res.topics.slice(0, 6)) {
            items.push(`
              <button class="dropdown-item" data-dd-topic="${t.id}">
                <span>
                  <span class="badge badge-subject" style="background:${escapeHtml(t.subject_color)}">${escapeHtml(t.subject_name)}</span>
                  <strong style="margin-left:6px;">${highlightMatch(t.name, q)}</strong>
                </span>
                <span class="small muted">${t.concept_count} concepts</span>
              </button>
            `);
          }
        }
        if (res.concepts.length) {
          items.push('<div class="dropdown-section-label">Concepts</div>');
          for (const c of res.concepts.slice(0, 4)) {
            items.push(`
              <button class="dropdown-item" data-dd-topic="${c.topic_id}">
                <span>${highlightMatch(c.title, q)} <span class="muted small">in ${escapeHtml(c.topic_name)}</span></span>
                <span class="badge badge-${escapeHtml(c.mastery)}">${escapeHtml(c.mastery)}</span>
              </button>
            `);
          }
        }
        if (!items.length) {
          items.push(`<div class="small muted" style="padding:10px;">No topics or concepts match "${escapeHtml(q)}"</div>`);
        } else {
          items.push(`
            <button class="dropdown-item" data-dd-fullsearch="1" style="justify-content:center; color:var(--primary); font-weight:600; border-top:1px solid var(--border); margin-top:4px;">
              View all results for "${escapeHtml(q)}" →
            </button>
          `);
        }
        dropdown.innerHTML = items.join("");
        dropdown.classList.remove("hidden");

        dropdown.querySelectorAll("[data-dd-topic]").forEach((btn) => {
          btn.addEventListener("click", () => {
            dropdown.classList.add("hidden");
            navigate("topic", { topicId: Number(btn.dataset.ddTopic) });
          });
        });
        const fullBtn = dropdown.querySelector("[data-dd-fullsearch]");
        if (fullBtn) {
          fullBtn.addEventListener("click", () => {
            dropdown.classList.add("hidden");
            navigate("search", { query: q });
          });
        }
      } catch (_) {
        dropdown.classList.add("hidden");
      }
    }

    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(updateDropdown, 140);
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        dropdown.classList.add("hidden");
        navigate("search", { query: input.value.trim() });
      } else if (e.key === "Escape") {
        dropdown.classList.add("hidden");
        input.blur();
      }
    });

    document.addEventListener("click", (e) => {
      if (!document.getElementById("globalSearchWrap").contains(e.target)) {
        dropdown.classList.add("hidden");
      }
    });
  }

  function initTheme() {
    const saved = localStorage.getItem("kb_theme") || "light";
    document.documentElement.setAttribute("data-theme", saved);
    document.getElementById("themeToggleBtn").addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("kb_theme", next);
    });
  }

  async function init() {
    initTheme();
    initGlobalSearch();

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.dataset.view));
    });

    document.getElementById("brandHomeBtn").addEventListener("click", () => navigate("dashboard"));
    document.getElementById("openLogModalBtn").addEventListener("click", () => {
      const date = state.view === "daily" ? state.selectedDate : localTodayStr();
      openLogModal({ date });
    });
    document.getElementById("sidebarAddSubjectBtn").addEventListener("click", () => openSubjectModal());
    document.getElementById("topbarNewTopicBtn").addEventListener("click", () => openTopicModal());
    document.getElementById("jumpTodayBtn").addEventListener("click", () =>
      navigate("daily", { date: localTodayStr() })
    );

    document.getElementById("openSidebarBtn").addEventListener("click", () => {
      document.getElementById("sidebar").classList.add("open");
    });
    document.getElementById("closeSidebarBtn").addEventListener("click", () => {
      document.getElementById("sidebar").classList.remove("open");
    });

    document.getElementById("modalCloseBtn").addEventListener("click", closeModal);
    document.getElementById("modalBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "modalBackdrop") closeModal();
    });

    document.getElementById("exportMdBtn").addEventListener("click", async () => {
      try {
        const res = await api("/api/export/markdown", { method: "POST" });
        showToast(`Exported ${res.topic_files} topic & ${res.daily_files} daily Markdown files to exports/`);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    document.getElementById("exportJsonBtn").addEventListener("click", () => {
      window.location.href = apiUrl("/api/export/json");
    });

    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      const typing = tag === "input" || tag === "textarea" || tag === "select";
      if (e.key === "/" && !typing) {
        e.preventDefault();
        document.getElementById("globalSearchInput").focus();
      } else if (e.key === "Escape" && !document.getElementById("modalBackdrop").classList.contains("hidden")) {
        closeModal();
      }
    });

    async function bootData() {
      try {
        await refreshMetadata();
        await navigate("dashboard");
      } catch (err) {
        const main = document.getElementById("mainContent");
        main.innerHTML = `
          <div class="card" style="max-width:620px; margin:24px auto;">
            <h2 style="margin-top:0;">Backend server is not running</h2>
            <p class="muted">
              CSS and JS are loaded, but the Python API server could not be reached (${escapeHtml(err.message)}).
            </p>
            <p>Start the Knowledge Base server from the project folder:</p>
            <pre class="example-block">python server.py --open</pre>
            <p class="small muted">Or double-click <code>start.bat</code>, then open <code>http://127.0.0.1:8000</code>.</p>
            <button class="btn btn-primary" id="retryConnectBtn">Retry Connection</button>
          </div>
        `;
        document.getElementById("retryConnectBtn").addEventListener("click", bootData);
      }
    }

    await bootData();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
