export type MasteryLevel = "learning" | "familiar" | "mastered";

export type ResourceKind = "article" | "video" | "book" | "docs" | "code" | "note" | string;

export type ThemeMode = "light" | "dark";

export type ViewName =
  | "dashboard"
  | "daily"
  | "subjects"
  | "subject"
  | "topic"
  | "study"
  | "search";

export type StudyKind = "concept" | "topic";
export type StudyMode = "read" | "edit";

export type HighlightTargetType = "topic" | "concept";
export type HighlightColor = "amber" | "sage" | "sky" | "rose";

export interface NoteHighlight {
  id: number;
  target_type: HighlightTargetType;
  target_id: number;
  quote_text: string;
  prefix_context: string;
  suffix_context: string;
  start_offset: number;
  end_offset: number;
  color: HighlightColor;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface Subject {
  id: number;
  name: string;
  description?: string;
  color: string;
  topic_count: number;
  concept_count: number;
  learning_count?: number;
  log_count: number;
  total_minutes?: number;
  last_learned_date?: string | null;
}

export interface Topic {
  id: number;
  subject_id: number;
  subject_name: string;
  subject_color: string;
  name: string;
  summary?: string;
  tags?: string;
  notes?: string;
  note_file?: string | null;
  highlights?: NoteHighlight[];
  match_snippet?: string;
  concept_count: number;
  mastered_count: number;
  learning_count?: number;
  resource_count: number;
  log_count: number;
  last_learned_date?: string | null;
}

export interface SubjectDetail extends Subject {
  topics: Topic[];
}

export interface Concept {
  id: number;
  topic_id: number;
  title: string;
  mastery: MasteryLevel;
  explanation?: string;
  example?: string;
  note_file?: string | null;
  study_markdown?: string;
  has_markdown?: boolean;
  highlights?: NoteHighlight[];
  log_date?: string | null;
  topic_name?: string;
  subject_name?: string;
  subject_color?: string;
  match_snippet?: string;
}

export interface Resource {
  id: number;
  topic_id: number;
  title: string;
  kind: ResourceKind;
  url?: string;
  notes?: string;
}

export interface RelatedTopic {
  id: number;
  name: string;
  subject_id?: number;
  subject_name: string;
  subject_color: string;
  relation_note?: string;
}

export interface DailyLog {
  id: number;
  learned_date: string;
  topic_id: number;
  topic_name: string;
  subject_id?: number;
  subject_name: string;
  subject_color: string;
  title: string;
  notes?: string;
  concepts_summary?: string;
  duration_minutes?: number | null;
  linked_concepts?: Concept[];
  match_snippet?: string;
}

export interface TopicDetail extends Topic {
  concepts: Concept[];
  resources: Resource[];
  related_topics: RelatedTopic[];
  logs: DailyLog[];
}

export interface ActivityDay {
  date: string;
  entry_count: number;
  log_count?: number;
  standalone_concept_count?: number;
  topic_names?: string;
  total_minutes?: number;
}

export interface DaySummary {
  entry_count: number;
  standalone_concept_count?: number;
  topic_count: number;
  concept_count: number;
  total_minutes: number;
  subjects?: string[];
}

export interface DayOverview {
  date: string;
  summary: DaySummary;
  logs: DailyLog[];
  standalone_concepts?: Concept[];
}

export interface DashboardData {
  today: string;
  time_verified?: boolean;
  time_error?: string;
  stats: {
    subjects: number;
    topics: number;
    concepts: number;
    mastered_concepts: number;
    needs_review_concepts?: number;
    learning_days: number;
    logs: number;
    streak_days?: number;
    weekly_minutes?: number;
    total_minutes?: number;
  };
  today_overview: DayOverview;
  recent_days: ActivityDay[];
  review_concepts?: Concept[];
  recent_topics: Topic[];
}

export interface SearchResponse {
  mastery?: string;
  topics: Topic[];
  concepts: Concept[];
  logs: DailyLog[];
}

export interface StudyDocument {
  id: number;
  topic_id: number;
  subject_id: number;
  subject_name: string;
  subject_color: string;
  topic_name?: string;
  title: string;
  summary?: string;
  explanation?: string;
  mastery?: MasteryLevel;
  note_file?: string | null;
  abs_path?: string | null;
  content: string;
  highlights?: NoteHighlight[];
}

export interface TimeInfoResponse {
  today: string;
  source?: string;
}

export interface NavigateParams {
  subjectId?: number | null;
  topicId?: number | null;
  date?: string;
  studyKind?: StudyKind;
  studyId?: number | null;
  studyMode?: StudyMode;
  query?: string;
  needsReview?: boolean;
  replace?: boolean;
}

export type NavigateFn = (nextView: ViewName, params?: NavigateParams) => void;
export type ShowToastFn = (message: string, isError?: boolean) => void;

export interface UnsavedEditorState {
  label: string;
  onSave?: () => Promise<boolean>;
  onDiscard?: () => void;
}

export type GuardActionFn = (action: () => void) => void;

export interface LogModalDefaults {
  date?: string;
  subjectId?: number;
  topicId?: number;
}

export type ModalState =
  | { type: "subject"; existing: Subject | null }
  | { type: "topic"; existing: Topic | null; defaultSubjectId?: number }
  | { type: "concept"; topicId: number; existing: Concept | null }
  | { type: "resource"; topicId: number }
  | { type: "linkTopic"; topic: TopicDetail }
  | { type: "log"; defaults?: LogModalDefaults }
  | { type: "editLog"; log: DailyLog }
  | null;

export interface ToastItem {
  id: number;
  message: string;
  isError: boolean;
}
