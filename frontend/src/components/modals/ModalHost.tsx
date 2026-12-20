import { Suspense, lazy } from "react";
import { PALETTE } from "../../lib/api";
import type { ModalState, NavigateFn, ShowToastFn, Subject, ThemeMode, Topic, ViewName } from "../../types";
import ConceptModal from "./ConceptModal";
import LinkTopicModal from "./LinkTopicModal";
import ResourceModal from "./ResourceModal";
import SubjectModal from "./SubjectModal";
import TopicModal from "./TopicModal";

const EditDailyModal = lazy(() => import("./EditDailyModal"));
const LogDailyModal = lazy(() => import("./LogDailyModal"));

export interface ModalHostProps {
  modal: ModalState;
  subjects: Subject[];
  allTopics: Topic[];
  serverToday: string;
  theme: ThemeMode;
  view: ViewName;
  onClose: () => void;
  onRefresh: () => void;
  onNavigate: NavigateFn;
  onSelectDate: (date: string) => void;
  showToast: ShowToastFn;
}

export default function ModalHost({
  modal,
  subjects,
  allTopics,
  serverToday,
  theme,
  view,
  onClose,
  onRefresh,
  onNavigate,
  onSelectDate,
  showToast,
}: ModalHostProps) {
  if (!modal) return null;

  switch (modal.type) {
    case "subject":
      return (
        <SubjectModal
          existing={modal.existing}
          defaultColor={PALETTE[subjects.length % PALETTE.length]}
          onClose={onClose}
          onSaved={(res) => {
            onClose();
            onRefresh();
            onNavigate("subject", { subjectId: res.id });
          }}
          showToast={showToast}
        />
      );
    case "topic":
      return (
        <TopicModal
          subjects={subjects}
          existing={modal.existing}
          defaultSubjectId={modal.defaultSubjectId}
          onClose={onClose}
          onSaved={(res) => {
            onClose();
            onRefresh();
            onNavigate("topic", { topicId: res.id });
          }}
          showToast={showToast}
        />
      );
    case "concept":
      return (
        <ConceptModal
          topicId={modal.topicId}
          existing={modal.existing}
          onClose={onClose}
          onOpenStudy={(c) => {
            onClose();
            onNavigate("study", {
              studyKind: "concept",
              studyId: c.id,
              topicId: modal.topicId,
              studyMode: c.has_markdown ? "read" : "edit",
            });
          }}
          onSaved={(saved, openStudy) => {
            onClose();
            onRefresh();
            if (openStudy) {
              onNavigate("study", {
                studyKind: "concept",
                studyId: saved.id,
                topicId: modal.topicId,
                studyMode: "edit",
              });
            }
          }}
          showToast={showToast}
        />
      );
    case "resource":
      return (
        <ResourceModal
          topicId={modal.topicId}
          onClose={onClose}
          onSaved={() => {
            onClose();
            onRefresh();
          }}
          showToast={showToast}
        />
      );
    case "linkTopic":
      return (
        <LinkTopicModal
          topic={modal.topic}
          allTopics={allTopics}
          onClose={onClose}
          onSaved={() => {
            onClose();
            onRefresh();
          }}
          showToast={showToast}
        />
      );
    case "log":
      return (
        <Suspense fallback={null}>
          <LogDailyModal
            subjects={subjects}
            allTopics={allTopics}
            serverToday={serverToday}
            theme={theme}
            defaults={modal.defaults}
            onClose={onClose}
            onSaved={(created) => {
              onClose();
              onRefresh();
              if (view === "daily") onSelectDate(created.learned_date);
            }}
            showToast={showToast}
          />
        </Suspense>
      );
    case "editLog":
      return (
        <Suspense fallback={null}>
          <EditDailyModal
            log={modal.log}
            allTopics={allTopics}
            serverToday={serverToday}
            theme={theme}
            onClose={onClose}
            onSaved={(updated) => {
              onClose();
              onRefresh();
              onSelectDate(updated.learned_date);
            }}
            showToast={showToast}
          />
        </Suspense>
      );
  }
}
