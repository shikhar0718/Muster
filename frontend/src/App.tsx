import { useCallback, useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { api, apiUrl, errorMessage } from "./lib/api";
import BootErrorCard from "./components/layout/BootErrorCard";
import Sidebar from "./components/layout/Sidebar";
import ToastContainer from "./components/layout/ToastContainer";
import Topbar from "./components/layout/Topbar";
import CommandSearchModal from "./components/common/CommandSearchModal";
import ModalHost from "./components/modals/ModalHost";
import DailyJournalView from "./views/DailyJournalView";
import DashboardView from "./views/DashboardView";
import SearchView from "./views/SearchView";
import StudyView from "./views/StudyView";
import SubjectDetailView from "./views/SubjectDetailView";
import SubjectsView from "./views/SubjectsView";
import TopicDetailView from "./views/TopicDetailView";
import type {
  ModalState,
  LogModalDefaults,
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
  const [timeError, setTimeError] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const lastTimeCheckRef = useRef(0);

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

  const verifyExternalTime = useCallback(async (force = false) => {
    lastTimeCheckRef.current = Date.now();
    try {
      const timeRes = await api<TimeInfoResponse>(force ? "/api/time?refresh=1" : "/api/time");
      const verifiedToday = timeRes.today || "";
      if (verifiedToday) {
        setServerToday((prevToday) => {
          if (prevToday && prevToday !== verifiedToday) {
            setSelectedDate((prevDate) => (prevDate === prevToday ? verifiedToday : prevDate));
            setRefreshKey((k) => k + 1);
          }
          return verifiedToday;
        });
        setSelectedDate((prev) => prev || verifiedToday);
      }
      setTimeError("");
    } catch (err) {
      setTimeError(errorMessage(err));
    }
  }, []);

  const loadMetadata = useCallback(async () => {
    const timePromise = verifyExternalTime();
    try {
      const [sRes, tRes] = await Promise.all([
        api<{ subjects?: Subject[] }>("/api/subjects"),
        api<{ topics?: Topic[] }>("/api/topics"),
      ]);
      setSubjects(sRes.subjects || []);
      setAllTopics(tRes.topics || []);
      setBootError("");
    } catch (err) {
      setBootError(errorMessage(err));
    }
    await timePromise;
  }, [verifyExternalTime]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata, refreshKey]);

  useEffect(() => {
    const maybeRefresh = () => {
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastTimeCheckRef.current >= 60_000) {
        verifyExternalTime();
      }
    };
    window.addEventListener("focus", maybeRefresh);
    document.addEventListener("visibilitychange", maybeRefresh);

    const nowDate = new Date();
    const nextMidnight = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() + 1,
      0,
      0,
      2,
      0
    );
    const msUntilMidnight = Math.max(5_000, Math.min(nextMidnight.getTime() - nowDate.getTime(), 86_400_000));
    const midnightTimer = window.setTimeout(() => {
      verifyExternalTime(true);
    }, msUntilMidnight);

    return () => {
      window.removeEventListener("focus", maybeRefresh);
      document.removeEventListener("visibilitychange", maybeRefresh);
      window.clearTimeout(midnightTimer);
    };
  }, [verifyExternalTime, serverToday]);

  const openLogModal = useCallback(
    (defaults?: LogModalDefaults) => {
      if (!serverToday) {
        showToast("Offline mode: verify external time when online to log daily entries.", true);
        return;
      }
      setModal({ type: "log", defaults });
    },
    [serverToday, showToast]
  );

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
          openLogModal({
            date:
              view === "daily" && selectedDate && (!serverToday || selectedDate <= serverToday)
                ? selectedDate
                : serverToday,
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
        <Topbar
          serverToday={serverToday}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenSearch={() => setCmdOpen(true)}
          onGoToday={() => navigate("daily", { date: serverToday })}
          onNewTopic={() => setModal({ type: "topic", existing: null })}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {!bootError && timeError && !serverToday && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">
              <div className="flex min-w-0 items-center gap-2">
                <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Offline study mode: external clock is unverified ({timeError}). Reading, searching,
                  and editing <code className="font-mono">.md</code> notes still work; daily logging
                  is paused until online.
                </span>
              </div>
              <button
                type="button"
                onClick={() => verifyExternalTime(true)}
                className="shrink-0 rounded-lg border border-amber-400/70 bg-white px-3 py-1 font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-400/40 dark:bg-obsidian-900 dark:text-amber-200 dark:hover:bg-obsidian-800"
              >
                Retry Verification
              </button>
            </div>
          )}
          {bootError ? (
            <BootErrorCard error={bootError} onRetry={loadMetadata} />
          ) : view === "dashboard" ? (
            <DashboardView
              refreshKey={refreshKey}
              onNavigate={navigate}
              onOpenLogModal={openLogModal}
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
              onOpenLogModal={openLogModal}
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
              onOpenLogModal={openLogModal}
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

      <CommandSearchModal open={cmdOpen} onClose={() => setCmdOpen(false)} onNavigate={navigate} />

      <ModalHost
        modal={modal}
        subjects={subjects}
        allTopics={allTopics}
        serverToday={serverToday}
        view={view}
        onClose={() => setModal(null)}
        onRefresh={bumpRefresh}
        onNavigate={navigate}
        onSelectDate={setSelectedDate}
        showToast={showToast}
      />

      <ToastContainer toasts={toasts} />
    </div>
  );
}
