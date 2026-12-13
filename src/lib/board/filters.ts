import { isBlocked } from "./cycles";
import { dueFilterKey } from "./dates";
import {
  PRIORITIES,
  STATUSES,
  type Filters,
  type Priority,
  type SortKey,
  type SortState,
  type Status,
  type Task,
} from "./types";

const STATUS_RANK: Record<Status, number> = {
  backlog: 0,
  in_progress: 1,
  in_review: 2,
  done: 3,
};

const PRIORITY_RANK: Record<Priority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function foldSearch(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function matchesSearch(task: Task, query: string): boolean {
  const needle = foldSearch(query.trim());
  if (!needle) return true;
  const haystack = foldSearch(
    [task.id, task.title, task.description, task.tags.join(" "), task.assignee ?? ""].join("\n"),
  );
  return haystack.includes(needle);
}

/** AND across filter groups, OR within a group. Blocked is a single on/off group. */
export function matchesFilters(
  task: Task,
  filters: Filters,
  tasks: Task[],
  today: string,
): boolean {
  if (filters.priorities.length > 0 && !filters.priorities.includes(task.priority)) return false;
  if (filters.assignees.length > 0) {
    const key = task.assignee ?? "Unassigned";
    if (!filters.assignees.includes(key)) return false;
  }
  if (filters.tags.length > 0 && !filters.tags.some((tag) => task.tags.includes(tag))) return false;
  if (filters.statuses.length > 0 && !filters.statuses.includes(task.status)) return false;
  if (filters.due.length > 0) {
    const key = dueFilterKey(task, today);
    if (!key || !filters.due.includes(key)) return false;
  }
  if (filters.blocked && !isBlocked(task, tasks)) return false;
  return true;
}

export function activeFilterCount(filters: Filters): number {
  return (
    filters.priorities.length +
    filters.assignees.length +
    filters.tags.length +
    filters.statuses.length +
    filters.due.length +
    (filters.blocked ? 1 : 0)
  );
}

export function subtaskProgress(task: Pick<Task, "subtasks">): {
  done: number;
  total: number;
  label: string;
} {
  const total = task.subtasks.length;
  const done = task.subtasks.filter((item) => item.done).length;
  if (total === 0) return { done: 0, total: 0, label: "No subtasks" };
  return { done, total, label: `${done}/${total}` };
}

export function completionPercent(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((done / total) * 100);
}

export interface Insights {
  total: number;
  open: number;
  inProgress: number;
  inReview: number;
  done: number;
  urgent: number;
  overdue: number;
  blocked: number;
  completion: number;
}

export function insightsFor(tasks: Task[], today: string): Insights {
  const done = tasks.filter((task) => task.status === "done").length;
  const total = tasks.length;
  return {
    total,
    open: tasks.filter((task) => task.status !== "done").length,
    inProgress: tasks.filter((task) => task.status === "in_progress").length,
    inReview: tasks.filter((task) => task.status === "in_review").length,
    done,
    urgent: tasks.filter((task) => task.priority === "urgent").length,
    overdue: tasks.filter((task) => dueFilterKey(task, today) === "overdue").length,
    blocked: tasks.filter((task) => isBlocked(task, tasks)).length,
    completion: completionPercent(done, total),
  };
}

export interface BreakdownRow {
  id: string;
  label: string;
  count: number;
  share: number;
}

export function breakdownBy(
  tasks: Task[],
  key: "status" | "priority" | "assignee",
): BreakdownRow[] {
  const total = tasks.length;
  const rows: { id: string; label: string }[] =
    key === "status"
      ? STATUSES.map((status) => ({
          id: status,
          label:
            status === "backlog"
              ? "Backlog"
              : status === "in_progress"
                ? "In Progress"
                : status === "in_review"
                  ? "In Review"
                  : "Done",
        }))
      : key === "priority"
        ? PRIORITIES.map((priority) => ({
            id: priority,
            label: priority[0]!.toUpperCase() + priority.slice(1),
          }))
        : [
            ...["Jordan Patel", "Elena Morales", "Samir Chen", "Devon Brooks"].map((name) => ({
              id: name,
              label: name,
            })),
            { id: "unassigned", label: "Unassigned" },
          ];

  return rows.map((row) => {
    const count = tasks.filter((task) => {
      if (key === "status") return task.status === row.id;
      if (key === "priority") return task.priority === row.id;
      if (row.id === "unassigned") return task.assignee === null;
      return task.assignee === row.id;
    }).length;
    return { ...row, count, share: completionPercent(count, total) };
  });
}

function idNumber(id: string): number {
  const match = /OPS-(\d+)/.exec(id);
  return match ? Number(match[1]) : 0;
}

function compareNullableString(a: string | null, b: string | null): number | null {
  if (a === null && b === null) return 0;
  if (a === null || b === null) return null;
  return a.localeCompare(b, "en");
}

function compareValues(a: Task, b: Task, key: SortKey): number | null {
  switch (key) {
    case "id":
      return idNumber(a.id) - idNumber(b.id);
    case "title":
      return a.title.localeCompare(b.title, "en");
    case "status":
      return STATUS_RANK[a.status] - STATUS_RANK[b.status];
    case "priority":
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    case "assignee":
      return (a.assignee ?? "\uffff").localeCompare(b.assignee ?? "\uffff", "en");
    case "due":
      return compareNullableString(a.dueDate, b.dueDate);
    case "subtasks": {
      const ratio = (task: Task) =>
        task.subtasks.length === 0
          ? null
          : task.subtasks.filter((item) => item.done).length / task.subtasks.length;
      const left = ratio(a);
      const right = ratio(b);
      if (left === null && right === null) return 0;
      if (left === null || right === null) return null;
      return left - right;
    }
    case "effort":
      if (a.effort === null && b.effort === null) return 0;
      if (a.effort === null || b.effort === null) return null;
      return a.effort - b.effort;
    case "updated":
      return a.updatedAt.localeCompare(b.updatedAt);
    default:
      return 0;
  }
}

export function sortTasks(tasks: Task[], sort: SortState | null): Task[] {
  if (!sort) return [...tasks];
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...tasks].sort((a, b) => {
    const compared = compareValues(a, b, sort.key);
    const aMissing = isMissing(a, sort.key);
    const bMissing = isMissing(b, sort.key);
    if (aMissing !== bMissing) return aMissing ? 1 : -1;
    if (compared === null) return 0;
    if (compared !== 0) return compared * sign;
    return a.id.localeCompare(b.id, "en");
  });
}

function isMissing(task: Task, key: SortKey): boolean {
  if (key === "due") return task.dueDate === null;
  if (key === "effort") return task.effort === null;
  if (key === "subtasks") return task.subtasks.length === 0;
  if (key === "assignee") return task.assignee === null;
  return false;
}

export function cycleSort(current: SortState | null, key: SortKey): SortState | null {
  if (!current || current.key !== key) return { key, dir: "asc" };
  if (current.dir === "asc") return { key, dir: "desc" };
  return null;
}

export function orderedColumnIds(
  columnOrder: Record<Status, string[]>,
  tasks: Task[],
  status: Status,
): string[] {
  const inStatus = new Set(tasks.filter((task) => task.status === status).map((task) => task.id));
  const ordered = columnOrder[status].filter((id) => inStatus.has(id));
  const seen = new Set(ordered);
  for (const task of tasks) {
    if (task.status === status && !seen.has(task.id)) ordered.push(task.id);
  }
  return ordered;
}

export function visibleTasks(
  tasks: Task[],
  filters: Filters,
  search: string,
  today: string,
): Task[] {
  return tasks.filter(
    (task) => matchesSearch(task, search) && matchesFilters(task, filters, tasks, today),
  );
}

export function rangeIds(orderedIds: string[], anchorId: string, currentId: string): string[] {
  const start = orderedIds.indexOf(anchorId);
  const end = orderedIds.indexOf(currentId);
  if (start < 0 || end < 0) return [currentId];
  const [from, to] = start < end ? [start, end] : [end, start];
  return orderedIds.slice(from, to + 1);
}

function hasDisallowedControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x08 || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f))
      return true;
  }
  return false;
}

export function validateTitle(title: string): string | null {
  const trimmed = title.trim();
  if (!trimmed) return "Title is required.";
  if (trimmed.length > 300) return "Title must be 300 characters or fewer.";
  if (hasDisallowedControl(trimmed)) {
    return "Title contains invalid characters.";
  }
  return null;
}

export function containsUnicodeLetter(value: string): boolean {
  return /\p{L}/u.test(value);
}

export function validateEffort(
  value: string,
): { ok: true; effort: number | null } | { ok: false; error: string } {
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, effort: null };
  if (!/^\d+$/.test(trimmed))
    return { ok: false, error: "Effort must be a whole number, 0 or greater." };
  const effort = Number(trimmed);
  if (effort > 999) return { ok: false, error: "Effort must be 999 or less." };
  return { ok: true, effort };
}

export function validateComment(body: string): string | null {
  const trimmed = body.trim();
  if (!trimmed) return "Comment cannot be empty.";
  if (trimmed.length > 500) return "Comment must be 500 characters or fewer.";
  return null;
}
