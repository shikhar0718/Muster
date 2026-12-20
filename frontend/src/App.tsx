import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { api, apiUrl, errorMessage } from "./lib/api";
import {
  buildDocumentTitle,
  buildRouteUrl,
  parseRoute,
  type RouteState,
} from "./lib/routes";
import BootErrorCard from "./components/layout/BootErrorCard";
import Sidebar from "./components/layout/Sidebar";
import ToastContainer from "./components/layout/ToastContainer";
import Topbar from "./components/layout/Topbar";
import CommandSearchModal from "./components/common/CommandSearchModal";
import ConfirmModal from "./components/common/ConfirmModal";
import ModalHost from "./components/modals/ModalHost";
import UnsavedChangesModal from "./components/modals/UnsavedChangesModal";
import DashboardView from "./views/DashboardView";

const DailyJournalView = lazy(() => import("./views/DailyJournalView"));
const SearchView = lazy(() => import("./views/SearchView"));
const StudyView = lazy(() => import("./views/StudyView"));
const SubjectDetailView = lazy(() => import("./views/SubjectDetailView"));
const SubjectsView = lazy(() => import("./views/SubjectsView"));
const TopicDetailView = lazy(() => import("./views/TopicDetailView"));
import type {
  ModalState,
  LogModalDefaults,
  NavigateFn,
  NavigateParams,
  ShowToastFn,
  Subject,
  ThemeMode,
  TimeInfoResponse,
  ToastItem,
  Topic,
  UnsavedEditorState,
  ViewName,
} from "./types";

export default function App() {
  const [route, setRoute] = useState<RouteState>(() =>
    parseRoute(window.location.pathname, window.location.search)
  );
  const routeRef = useRef<RouteState>(route);
  routeRef.current = route;

  const {
    view,
    subjectId: selectedSubjectId,
    topicId: selectedTopicId,
    date: selectedDate,
    studyKind,
    studyId,
    studyMode,
    query: searchQuery,
    needsReview,
  } = route;

  const [serverToday, setServerToday] = useState("");
  const [studyTitle, setStudyTitle] = useState("");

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
  const unsavedRef = useRef<UnsavedEditorState | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingGuard, setPendingGuard] = useState<{
    editor: UnsavedEditorState;
    run: () => void;
  } | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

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
            setRoute((prev) => {
              if (prev.date !== prevToday) return prev;
              const next = { ...prev, date: verifiedToday };
              routeRef.current = next;
              if (prev.view === "daily") {
                window.history.replaceState(next, "", buildRouteUrl(next));
              }
              return next;
            });
            setRefreshKey((k) => k + 1);
          }
          return verifiedToday;
        });
        setRoute((prev) => {
          if (prev.date) return prev;
          const next = { ...prev, date: verifiedToday };
          routeRef.current = next;
          if (prev.view === "daily") {
            window.history.replaceState(next, "", buildRouteUrl(next));
          }
          return next;
        });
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

  const handleUnsavedChange = useCallback((state: UnsavedEditorState | null) => {
    unsavedRef.current = state;
    setHasUnsavedChanges(Boolean(state));
  }, []);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);

  const guardAction = useCallback((action: () => void) => {
    if (unsavedRef.current) {
      setPendingGuard({ editor: unsavedRef.current, run: action });
      return;
    }
    action();
  }, []);

  const performNavigate = useCallback((next: RouteState, isNewStudyTarget: boolean, replace = false) => {
    if (next.view !== "study" || isNewStudyTarget) {
      setStudyTitle("");
    }

    routeRef.current = next;
    setRoute(next);
    setMobileMenuOpen(false);

    const nextUrl = buildRouteUrl(next);
    const currentUrl = window.location.pathname + window.location.search;
    if (nextUrl !== currentUrl) {
      if (replace) {
        window.history.replaceState(next, "", nextUrl);
      } else {
        window.history.pushState(next, "", nextUrl);
      }
    }
  }, []);

  const navigate = useCallback<NavigateFn>(
    (nextView: ViewName, params: NavigateParams = {}) => {
      const prev = routeRef.current;
      const isNewStudyTarget =
        nextView === "study" &&
        ((params.studyKind !== undefined && params.studyKind !== prev.studyKind) ||
          (params.studyId !== undefined && params.studyId !== prev.studyId));

      const next: RouteState = {
        view: nextView,
        subjectId: params.subjectId !== undefined ? params.subjectId : prev.subjectId,
        topicId: params.topicId !== undefined ? params.topicId : prev.topicId,
        date: params.date !== undefined ? params.date : prev.date,
        studyKind: params.studyKind !== undefined ? params.studyKind : prev.studyKind,
        studyId: params.studyId !== undefined ? params.studyId : prev.studyId,
        studyMode:
          params.studyMode !== undefined
            ? params.studyMode
            : isNewStudyTarget
            ? "read"
            : prev.studyMode,
        query: params.query !== undefined ? params.query : prev.query,
        needsReview:
          params.needsReview !== undefined
            ? params.needsReview
            : nextView === prev.view
            ? prev.needsReview
            : false,
      };

      const leavesStudy =
        prev.view === "study" &&
        (next.view !== "study" ||
          isNewStudyTarget ||
          (prev.studyMode === "edit" && next.studyMode === "read"));
      const leavesTopic =
        prev.view === "topic" &&
        (next.view !== "topic" || next.topicId !== prev.topicId);

      if (unsavedRef.current && (leavesStudy || leavesTopic)) {
        setPendingGuard({
          editor: unsavedRef.current,
          run: () => performNavigate(next, isNewStudyTarget, Boolean(params.replace)),
        });
        return;
      }

      performNavigate(next, isNewStudyTarget, Boolean(params.replace));
    },
    [performNavigate]
  );

  useEffect(() => {
    const normalized = buildRouteUrl(routeRef.current);
    const current = window.location.pathname + window.location.search;
    if (normalized !== current) {
      window.history.replaceState(routeRef.current, "", normalized);
    }
  }, []);

  useEffect(() => {
    const applyPopRoute = (parsed: RouteState) => {
      const next: RouteState = {
        ...parsed,
        date: parsed.date || routeRef.current.date || serverToday,
      };
      routeRef.current = next;
      setRoute(next);
      if (next.view !== "study") {
        setStudyTitle("");
      }
      setMobileMenuOpen(false);
      setModal(null);
      setCmdOpen(false);
    };

    const onPopState = () => {
      const parsed = parseRoute(window.location.pathname, window.location.search);
      if (unsavedRef.current) {
        window.history.pushState(routeRef.current, "", buildRouteUrl(routeRef.current));
        setPendingGuard({
          editor: unsavedRef.current,
          run: () => {
            applyPopRoute(parsed);
            window.history.replaceState(routeRef.current, "", buildRouteUrl(routeRef.current));
          },
        });
        return;
      }
      applyPopRoute(parsed);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [serverToday]);

  useEffect(() => {
    const subjectName = subjects.find((s) => s.id === route.subjectId)?.name;
    const topicName = allTopics.find((t) => t.id === route.topicId)?.name;
    const fallbackStudyTitle =
      route.view === "study" && route.studyKind === "topic" && route.studyId != null
        ? allTopics.find((t) => t.id === route.studyId)?.name
        : undefined;
    document.title = buildDocumentTitle(route, {
      subjectName,
      topicName,
      studyTitle: studyTitle || fallbackStudyTitle,
    });
  }, [route, subjects, allTopics, studyTitle]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modal !== null || pendingGuard !== null || confirmState !== null) return;
      const target = e.target as HTMLElement | null;
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName?.toLowerCase();
      const typing =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(activeEl?.isContentEditable) ||
        Boolean(target?.closest('[role="dialog"]'));
      if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        setCmdOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal, pendingGuard, confirmState]);

  const handleDeleteSubject = (subj: Subject) => {
    setConfirmState({
      title: "Delete Subject",
      message: `Delete subject "${subj.name}" and ALL its topics, concepts, and daily logs?`,
      confirmLabel: "Delete Subject",
      destructive: true,
      onConfirm: async () => {
        try {
          await api(`/api/subjects/${subj.id}`, { method: "DELETE" });
          showToast("Subject deleted");
          setConfirmState(null);
          bumpRefresh();
          navigate("subjects");
        } catch (err) {
          showToast(errorMessage(err), true);
        }
      },
    });
  };

  const handleDeleteTopic = (topic: Topic) => {
    setConfirmState({
      title: "Delete Topic",
      message: `Delete topic "${topic.name}" and its concepts and logs?`,
      confirmLabel: "Delete Topic",
      destructive: true,
      onConfirm: async () => {
        try {
          await api(`/api/topics/${topic.id}`, { method: "DELETE" });
          showToast("Topic deleted");
          setConfirmState(null);
          bumpRefresh();
          navigate("subject", { subjectId: topic.subject_id });
        } catch (err) {
          showToast(errorMessage(err), true);
        }
      },
    });
  };

  const handleDeleteLog = (logId: number) => {
    setConfirmState({
      title: "Delete Daily Log",
      message: "Delete this daily learning entry? (Any concepts added to the topic will remain.)",
      confirmLabel: "Delete Entry",
      destructive: true,
      onConfirm: async () => {
        try {
          await api(`/api/daily/${logId}`, { method: "DELETE" });
          showToast("Learning entry deleted");
          setConfirmState(null);
          bumpRefresh();
        } catch (err) {
          showToast(errorMessage(err), true);
        }
      },
    });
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

  const handleScanMarkdown = async () => {
    try {
      const res = await api<{
        topics_imported: number;
        concepts_imported: number;
        synced_existing: number;
        skipped_existing: number;
      }>("/api/import/markdown", { method: "POST", body: {} });
      showToast(
        `Scanned notes/: imported ${res.topics_imported} topics, ${res.concepts_imported} concepts (${res.synced_existing} synced).`
      );
      bumpRefresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  const handleImportJsonFile = async (file: File) => {
    let parsed: Record<string, unknown>;
    try {
      const raw = await file.text();
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
        throw new Error("Backup file must contain a JSON object.");
      }
      parsed = obj as Record<string, unknown>;
    } catch (err) {
      showToast(errorMessage(err), true);
      return;
    }

    const subjCount = Array.isArray(parsed.subjects) ? parsed.subjects.length : 0;
    const topicCount = Array.isArray(parsed.topics) ? parsed.topics.length : 0;
    const dayCount = Array.isArray(parsed.daily_logs) ? parsed.daily_logs.length : 0;

    setConfirmState({
      title: "Restore JSON Backup",
      message: `Merge "${file.name}" (${subjCount} subjects, ${topicCount} topics, ${dayCount} days) into your current knowledge base? Existing items are preserved.`,
      confirmLabel: "Import Backup",
      onConfirm: async () => {
        try {
          const res = await api<{
            subjects_added: number;
            topics_added: number;
            concepts_added: number;
            logs_added: number;
          }>("/api/import/json", { method: "POST", body: { data: parsed } });
          showToast(
            `Restored ${res.subjects_added} subjects, ${res.topics_added} topics, ${res.concepts_added} concepts, ${res.logs_added} logs.`
          );
          setConfirmState(null);
          bumpRefresh();
        } catch (err) {
          showToast(errorMessage(err), true);
        }
      },
    });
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
        onImportJsonFile={handleImportJsonFile}
        onScanMarkdown={handleScanMarkdown}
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
          ) : (
            <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-sand-200/70 dark:bg-obsidian-800" />}>
              {view === "daily" ? (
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
                  needsReviewOnly={needsReview}
                  onToggleNeedsReview={(val) => navigate("subjects", { needsReview: val })}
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
                  onUnsavedChange={handleUnsavedChange}
                  onGuardAction={guardAction}
                />
              ) : view === "study" ? (
                <StudyView
                  studyKind={studyKind}
                  studyId={studyId}
                  studyMode={studyMode}
                  onChangeMode={(mode) => navigate("study", { studyMode: mode })}
                  onNavigate={navigate}
                  onRefresh={bumpRefresh}
                  showToast={showToast}
                  onDocTitleChange={setStudyTitle}
                  onUnsavedChange={handleUnsavedChange}
                  onGuardAction={guardAction}
                />
              ) : (
                <SearchView
                  subjects={subjects}
                  initialQuery={searchQuery}
                  initialNeedsReview={needsReview}
                  onNavigate={navigate}
                />
              )}
            </Suspense>
          )}
        </main>
      </div>

      <CommandSearchModal open={cmdOpen} onClose={() => setCmdOpen(false)} onNavigate={navigate} />

      <ModalHost
        modal={modal}
        subjects={subjects}
        allTopics={allTopics}
        serverToday={serverToday}
        theme={theme}
        view={view}
        onClose={() => setModal(null)}
        onRefresh={bumpRefresh}
        onNavigate={navigate}
        onSelectDate={(d) => {
          setRoute((prev) => {
            const next = { ...prev, date: d };
            routeRef.current = next;
            if (prev.view === "daily") {
              window.history.replaceState(next, "", buildRouteUrl(next));
            }
            return next;
          });
        }}
        showToast={showToast}
      />

      {pendingGuard && (
        <UnsavedChangesModal
          editorLabel={pendingGuard.editor.label}
          canSave={Boolean(pendingGuard.editor.onSave)}
          onKeepEditing={() => setPendingGuard(null)}
          onDiscardAndContinue={() => {
            const { editor, run } = pendingGuard;
            editor.onDiscard?.();
            unsavedRef.current = null;
            setHasUnsavedChanges(false);
            setPendingGuard(null);
            run();
          }}
          onSaveAndContinue={async () => {
            const { editor, run } = pendingGuard;
            if (!editor.onSave) return;
            const ok = await editor.onSave();
            if (!ok) {
              setPendingGuard(null);
              return;
            }
            unsavedRef.current = null;
            setHasUnsavedChanges(false);
            setPendingGuard(null);
            run();
          }}
        />
      )}

      {confirmState && (
        <ConfirmModal
          open
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          destructive={confirmState.destructive}
          onConfirm={confirmState.onConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}

      <ToastContainer toasts={toasts} />
    </div>
  );
}
