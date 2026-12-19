import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Menu, Plus, Search } from "lucide-react";
import { PALETTE, api, apiUrl, errorMessage } from "./api";
import Sidebar from "./components/Sidebar";
import CommandSearchModal from "./components/CommandSearchModal";
import DashboardView from "./components/DashboardView";
import DailyJournalView from "./components/DailyJournalView";
import SubjectsView from "./components/SubjectsView";
import SubjectDetailView from "./components/SubjectDetailView";
import TopicDetailView from "./components/TopicDetailView";
import StudyView from "./components/StudyView";
import SearchView from "./components/SearchView";
import {
  ConceptModal,
  EditDailyModal,
  LinkTopicModal,
  LogDailyModal,
  ResourceModal,
  SubjectModal,
  TopicModal,
} from "./components/Modals";
import type {
  ModalState,
  NavigateFn,
  NavigateParams,
  ShowToastFn,
  StudyKind,
  StudyMode,
  Subject,
  ThemeMode,
  TimeInfoResponse,
  ToastItem,
  Topic,
  ViewName,
} from "./types";

export default function App() {
  const [view, setView] = useState<ViewName>("dashboard");
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(null);
  const [serverToday, setServerToday] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [studyKind, setStudyKind] = useState<StudyKind>("concept");
  const [studyId, setStudyId] = useState<number | null>(null);
  const [studyMode, setStudyMode] = useState<StudyMode>("read");
  const [searchQuery, setSearchQuery] = useState("");

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [allTopics, setAllTopics] = useState<Topic[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [bootError, setBootError] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [theme, setTheme] = useState<ThemeMode>(() =>
    localStorage.getItem("kb_theme") === "dark" ? "dark" : "light"
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("kb_theme", theme);
  }, [theme]);

  const showToast = useCallback<ShowToastFn>((message, isError = false) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, isError }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const loadMetadata = useCallback(async () => {
    try {
      const [timeRes, sRes, tRes] = await Promise.all([
        api<TimeInfoResponse>("/api/time"),
        api<{ subjects?: Subject[] }>("/api/subjects"),
        api<{ topics?: Topic[] }>("/api/topics"),
      ]);
      const verifiedToday = timeRes.today || "";
      setServerToday(verifiedToday);
      setSelectedDate((prev) => prev || verifiedToday);
      setSubjects(sRes.subjects || []);
      setAllTopics(tRes.topics || []);
      setBootError("");
    } catch (err) {
      setBootError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata, refreshKey]);

  const bumpRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const navigate = useCallback<NavigateFn>((nextView: ViewName, params: NavigateParams = {}) => {
    setView(nextView);
    if (params.subjectId !== undefined) setSelectedSubjectId(params.subjectId);
    if (params.topicId !== undefined) setSelectedTopicId(params.topicId);
    if (params.date !== undefined) setSelectedDate(params.date);
    if (params.studyKind !== undefined) setStudyKind(params.studyKind);
    if (params.studyId !== undefined) setStudyId(params.studyId);
    if (params.studyMode !== undefined) setStudyMode(params.studyMode);
    if (params.query !== undefined) setSearchQuery(params.query);
    setMobileMenuOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      const typing = tag === "input" || tag === "textarea" || tag === "select";
      if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        setCmdOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleDeleteSubject = async (subj: Subject) => {
    if (!confirm(`Delete subject "${subj.name}" and ALL its topics, concepts, and daily logs?`)) return;
    try {
      await api(`/api/subjects/${subj.id}`, { method: "DELETE" });
      showToast("Subject deleted");
      bumpRefresh();
      navigate("subjects");
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  const handleDeleteTopic = async (topic: Topic) => {
    if (!confirm(`Delete topic "${topic.name}" and its concepts/logs?`)) return;
    try {
      await api(`/api/topics/${topic.id}`, { method: "DELETE" });
      showToast("Topic deleted");
      bumpRefresh();
      navigate("subject", { subjectId: topic.subject_id });
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  const handleDeleteLog = async (logId: number) => {
    if (!confirm("Delete this daily learning entry? (Any concepts added to the topic will remain.)")) return;
    try {
      await api(`/api/daily/${logId}`, { method: "DELETE" });
      showToast("Learning entry deleted");
      bumpRefresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  const handleExportMd = async () => {
    try {
      const res = await api<{ topic_files: number; daily_files: number }>("/api/export/markdown", {
        method: "POST",
      });
      showToast(`Exported ${res.topic_files} topic & ${res.daily_files} daily Markdown files to exports/`);
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  const handleSeedSample = async () => {
    try {
      await api("/api/seed", { method: "POST" });
      showToast("Sample knowledge base loaded!");
      bumpRefresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  return (
    <div className="flex min-h-screen bg-sand-50 text-stone-900 dark:bg-obsidian-950 dark:text-[#eceae4]">
      <Sidebar
        view={view}
        selectedSubjectId={selectedSubjectId}
        selectedTopicId={selectedTopicId}
        subjects={subjects}
        allTopics={allTopics}
        theme={theme}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={navigate}
        onOpenLogModal={() =>
          setModal({
            type: "log",
            defaults: {
              date:
                view === "daily" && selectedDate && (!serverToday || selectedDate <= serverToday)
                  ? selectedDate
                  : serverToday,
            },
          })
        }
        onOpenSubjectModal={() => setModal({ type: "subject", existing: null })}
        onExportMd={handleExportMd}
        onExportJson={() => {
          window.location.href = apiUrl("/api/export/json");
        }}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-15 items-center justify-between gap-3 border-b border-sand-200 bg-white/90 px-4 backdrop-blur-md dark:border-obsidian-700/80 dark:bg-obsidian-900/90 sm:px-6">
          <div className="flex flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-stone-500 hover:bg-sand-100 dark:text-stone-300 dark:hover:bg-obsidian-800 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="flex h-9 w-full max-w-md items-center justify-between rounded-xl border border-sand-200 bg-sand-50 px-3 text-left text-xs text-stone-500 transition hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-400 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-850"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Search topics by name, concepts, or logs...</span>
              </span>
              <kbd className="hidden rounded border border-sand-300 px-1.5 py-0.5 font-mono text-[10px] dark:border-obsidian-600 dark:text-stone-300 sm:inline">
                / or Ctrl+K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!serverToday}
              onClick={() => navigate("daily", { date: serverToday })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-50 disabled:opacity-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700 dark:hover:border-obsidian-600"
            >
              <CalendarDays className="h-3.5 w-3.5 text-sage-600 dark:text-sage-400" />
              Today
            </button>
            <button
              type="button"
              onClick={() => setModal({ type: "topic", existing: null })}
              className="inline-flex items-center gap-1 rounded-xl border border-sand-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700 dark:hover:border-obsidian-600"
            >
              <Plus className="h-3.5 w-3.5" />
              Topic
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {bootError ? (
            <div className="mx-auto mt-8 max-w-xl rounded-2xl border border-sand-200 bg-white p-6 shadow-sm dark:border-obsidian-700 dark:bg-obsidian-900">
              <h2 className="text-lg font-bold text-stone-900 dark:text-[#f3f1ec]">
                {bootError.includes("/api/time")
                  ? "Stale backend process running on port 8000"
                  : "Backend server error"}
              </h2>
              <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                {bootError.includes("/api/time")
                  ? "An older server.py process is still listening on port 8000 without /api/time. Close the old terminal/python process, then start python server.py again."
                  : `The React UI could not initialize from the Python backend (${bootError}).`}
              </p>
              <pre className="mt-3 rounded-xl border border-obsidian-700 bg-[#0b0d0c] p-3 font-mono text-xs text-[#eaf2ee]">
                python server.py --open
              </pre>
              <button
                type="button"
                onClick={loadMetadata}
                className="mt-4 rounded-xl bg-sage-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sage-700"
              >
                Retry Connection
              </button>
            </div>
          ) : view === "dashboard" ? (
            <DashboardView
              refreshKey={refreshKey}
              onNavigate={navigate}
              onOpenLogModal={(defaults) => setModal({ type: "log", defaults })}
              onOpenSubjectModal={() => setModal({ type: "subject", existing: null })}
              onSeedSample={handleSeedSample}
            />
          ) : view === "daily" ? (
            <DailyJournalView
              selectedDate={selectedDate || serverToday}
              serverToday={serverToday}
              theme={theme}
              refreshKey={refreshKey}
              onSelectDate={(d) => navigate("daily", { date: d })}
              onNavigate={navigate}
              onOpenLogModal={(defaults) => setModal({ type: "log", defaults })}
              onEditLog={(log) => setModal({ type: "editLog", log })}
              onDeleteLog={handleDeleteLog}
              showToast={showToast}
            />
          ) : view === "subjects" ? (
            <SubjectsView
              subjects={subjects}
              allTopics={allTopics}
              onOpenSubject={(sid) => navigate("subject", { subjectId: sid })}
              onCreateSubject={() => setModal({ type: "subject", existing: null })}
              onCreateTopic={() => setModal({ type: "topic", existing: null })}
            />
          ) : view === "subject" ? (
            <SubjectDetailView
              subjectId={selectedSubjectId}
              refreshKey={refreshKey}
              onNavigate={navigate}
              onEditSubject={(subj) => setModal({ type: "subject", existing: subj })}
              onDeleteSubject={handleDeleteSubject}
              onCreateTopic={(opts) => setModal({ type: "topic", existing: null, defaultSubjectId: opts?.subjectId })}
            />
          ) : view === "topic" ? (
            <TopicDetailView
              topicId={selectedTopicId}
              serverToday={serverToday}
              refreshKey={refreshKey}
              onNavigate={navigate}
              onEditTopic={(topic) => setModal({ type: "topic", existing: topic })}
              onDeleteTopic={handleDeleteTopic}
              onOpenLogModal={(defaults) => setModal({ type: "log", defaults })}
              onOpenConceptModal={(tid, existing) => setModal({ type: "concept", topicId: tid, existing })}
              onOpenResourceModal={(tid) => setModal({ type: "resource", topicId: tid })}
              onOpenLinkTopicModal={(topic) => setModal({ type: "linkTopic", topic })}
              onRefresh={bumpRefresh}
              showToast={showToast}
            />
          ) : view === "study" ? (
            <StudyView
              studyKind={studyKind}
              studyId={studyId}
              studyMode={studyMode}
              onChangeMode={setStudyMode}
              onNavigate={navigate}
              onRefresh={bumpRefresh}
              showToast={showToast}
            />
          ) : (
            <SearchView
              subjects={subjects}
              initialQuery={searchQuery}
              onNavigate={navigate}
            />
          )}
        </main>
      </div>

      {/* Command Search Palette */}
      <CommandSearchModal open={cmdOpen} onClose={() => setCmdOpen(false)} onNavigate={navigate} />

      {/* Modals */}
      {modal?.type === "subject" && (
        <SubjectModal
          existing={modal.existing}
          defaultColor={PALETTE[subjects.length % PALETTE.length]}
          onClose={() => setModal(null)}
          onSaved={(res) => {
            setModal(null);
            bumpRefresh();
            navigate("subject", { subjectId: res.id });
          }}
          showToast={showToast}
        />
      )}

      {modal?.type === "topic" && (
        <TopicModal
          subjects={subjects}
          existing={modal.existing}
          defaultSubjectId={modal.defaultSubjectId}
          onClose={() => setModal(null)}
          onSaved={(res) => {
            setModal(null);
            bumpRefresh();
            navigate("topic", { topicId: res.id });
          }}
          showToast={showToast}
        />
      )}

      {modal?.type === "concept" && (
        <ConceptModal
          topicId={modal.topicId}
          existing={modal.existing}
          onClose={() => setModal(null)}
          onOpenStudy={(c) => {
            setModal(null);
            navigate("study", {
              studyKind: "concept",
              studyId: c.id,
              topicId: modal.topicId,
              studyMode: c.has_markdown ? "read" : "edit",
            });
          }}
          onSaved={(saved, openStudy) => {
            setModal(null);
            bumpRefresh();
            if (openStudy) {
              navigate("study", {
                studyKind: "concept",
                studyId: saved.id,
                topicId: modal.topicId,
                studyMode: "edit",
              });
            }
          }}
          showToast={showToast}
        />
      )}

      {modal?.type === "resource" && (
        <ResourceModal
          topicId={modal.topicId}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            bumpRefresh();
          }}
          showToast={showToast}
        />
      )}

      {modal?.type === "linkTopic" && (
        <LinkTopicModal
          topic={modal.topic}
          allTopics={allTopics}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            bumpRefresh();
          }}
          showToast={showToast}
        />
      )}

      {modal?.type === "log" && (
        <LogDailyModal
          subjects={subjects}
          allTopics={allTopics}
          serverToday={serverToday}
          defaults={modal.defaults}
          onClose={() => setModal(null)}
          onSaved={(created) => {
            setModal(null);
            bumpRefresh();
            if (view === "daily") setSelectedDate(created.learned_date);
          }}
          showToast={showToast}
        />
      )}

      {modal?.type === "editLog" && (
        <EditDailyModal
          log={modal.log}
          allTopics={allTopics}
          serverToday={serverToday}
          onClose={() => setModal(null)}
          onSaved={(updated) => {
            setModal(null);
            bumpRefresh();
            setSelectedDate(updated.learned_date);
          }}
          showToast={showToast}
        />
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg ${
              t.isError
                ? "bg-rose-700 text-white"
                : "bg-sage-800 text-sand-50 dark:bg-sand-100 dark:text-stone-900"
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
