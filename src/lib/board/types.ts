export const SCHEMA_VERSION = 1 as const;

export const STATUSES = ["backlog", "in_progress", "in_review", "done"] as const;
export type Status = (typeof STATUSES)[number];

export const PRIORITIES = ["urgent", "high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ASSIGNEES = ["Jordan Patel", "Elena Morales", "Samir Chen", "Devon Brooks"] as const;
export type AssigneeName = (typeof ASSIGNEES)[number];

export const TAGS = ["Frontend", "Ops", "Bug", "Infra", "Docs"] as const;
export type TagName = (typeof TAGS)[number];

export const VIEWS = ["board", "list", "calendar", "insights"] as const;
export type ViewId = (typeof VIEWS)[number];

export const SWIMLANES = ["none", "priority", "assignee", "tag"] as const;
export type Swimlane = (typeof SWIMLANES)[number];

export const DUE_FILTERS = ["overdue", "today", "soon", "none"] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];

export type DueKind = "overdue" | "today" | "soon" | "upcoming" | "none" | "done";

export const UNASSIGNED = "Unassigned";
export const NO_TAG = "No tag";

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Comment {
  id: string;
  body: string;
  createdAt: string;
}

export interface Activity {
  id: string;
  at: string;
  message: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  assignee: AssigneeName | null;
  tags: TagName[];
  dueDate: string | null;
  effort: number | null;
  subtasks: Subtask[];
  blockedBy: string[];
  comments: Comment[];
  activity: Activity[];
  createdAt: string;
  updatedAt: string;
}

export interface BoardData {
  version: typeof SCHEMA_VERSION;
  nextSeq: number;
  tasks: Task[];
  columnOrder: Record<Status, string[]>;
  wipLimits: Record<Status, number | null>;
  collapsedColumns: Status[];
  swimlane: Swimlane;
  collapsedLanes: string[];
}

export interface CardFields {
  tags: boolean;
  due: boolean;
  assignee: boolean;
  subtasks: boolean;
  effort: boolean;
  priority: boolean;
  blocked: boolean;
  id: boolean;
}

export interface Filters {
  priorities: Priority[];
  assignees: string[];
  tags: TagName[];
  statuses: Status[];
  due: DueFilter[];
  blocked: boolean;
}

export type SortKey =
  "id" | "title" | "status" | "priority" | "assignee" | "due" | "subtasks" | "effort" | "updated";

export interface SortState {
  key: SortKey;
  dir: "asc" | "desc";
}

export interface SavedView {
  id: string;
  name: string;
  builtin: boolean;
  search: string;
  filters: Filters;
  sort: SortState | null;
  view: ViewId;
}

export interface Prefs {
  theme: "light" | "dark";
  view: ViewId;
  density: "compact" | "detailed";
  cardFields: CardFields;
  search: string;
  filters: Filters;
  sort: SortState | null;
  savedViews: SavedView[];
  activeSavedViewId: string | null;
  savedViewDirty: boolean;
  myAssignee: AssigneeName;
  insightsOpen: boolean;
}

export interface AppState {
  board: BoardData;
  prefs: Prefs;
}

export const DEFAULT_WIP: Record<Status, number | null> = {
  backlog: null,
  in_progress: 4,
  in_review: 3,
  done: null,
};

export const DEFAULT_CARD_FIELDS: CardFields = {
  tags: false,
  due: false,
  assignee: true,
  subtasks: false,
  effort: false,
  priority: true,
  blocked: false,
  id: true,
};

export function emptyFilters(): Filters {
  return {
    priorities: [],
    assignees: [],
    tags: [],
    statuses: [],
    due: [],
    blocked: false,
  };
}

export function isStatus(value: string): value is Status {
  return (STATUSES as readonly string[]).includes(value);
}

export function isPriority(value: string): value is Priority {
  return (PRIORITIES as readonly string[]).includes(value);
}

export function isAssignee(value: string): value is AssigneeName {
  return (ASSIGNEES as readonly string[]).includes(value);
}

export function isTag(value: string): value is TagName {
  return (TAGS as readonly string[]).includes(value);
}

export function isView(value: string): value is ViewId {
  return (VIEWS as readonly string[]).includes(value);
}

export function isSwimlane(value: string): value is Swimlane {
  return (SWIMLANES as readonly string[]).includes(value);
}

export function isSortKey(value: string): value is SortKey {
  return (
    value === "id" ||
    value === "title" ||
    value === "status" ||
    value === "priority" ||
    value === "assignee" ||
    value === "due" ||
    value === "subtasks" ||
    value === "effort" ||
    value === "updated"
  );
}

export const STATUS_LABEL: Record<Status, string> = {
  backlog: "Backlog",
  in_progress: "In Progress",
  in_review: "In Review",
  done: "Done",
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const VIEW_LABEL: Record<ViewId, string> = {
  board: "Board",
  list: "List",
  calendar: "Calendar",
  insights: "Insights",
};

export const SWIMLANE_LABEL: Record<Swimlane, string> = {
  none: "None",
  priority: "Priority",
  assignee: "Assignee",
  tag: "Tag",
};
