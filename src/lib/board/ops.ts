import { dependencyError } from "./cycles";
import {
  DEFAULT_WIP,
  SCHEMA_VERSION,
  STATUSES,
  STATUS_LABEL,
  type AssigneeName,
  type BoardData,
  type Priority,
  type Status,
  type TagName,
  type Task,
} from "./types";

export interface TaskDraft {
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  assignee: AssigneeName | null;
  tags: TagName[];
  dueDate: string | null;
  effort: number | null;
  subtasks: Task["subtasks"];
  blockedBy: string[];
}

export interface TaskInput {
  title: string;
  description?: string;
  status?: Status;
  priority?: Priority;
  assignee?: AssigneeName | null;
  tags?: TagName[];
  dueDate?: string | null;
  effort?: number | null;
  subtasks?: { title: string; done?: boolean }[];
  blockedBy?: string[];
}

export interface BulkPatch {
  status?: Status;
  priority?: Priority;
  assignee?: AssigneeName | null;
  addTag?: TagName;
  removeTag?: TagName;
}

export type OpResult = { ok: true; board: BoardData; id?: string } | { ok: false; error: string };

let nonce = 0;

function nid(prefix: string): string {
  nonce += 1;
  return `${prefix}-${nonce.toString(36)}`;
}

export function emptyBoard(): BoardData {
  return {
    version: SCHEMA_VERSION,
    nextSeq: 101,
    tasks: [],
    columnOrder: { backlog: [], in_progress: [], in_review: [], done: [] },
    wipLimits: { ...DEFAULT_WIP },
    collapsedColumns: [],
    swimlane: "none",
    collapsedLanes: [],
  };
}

export function allocId(board: BoardData): { id: string; nextSeq: number } {
  const used = new Set(board.tasks.map((task) => task.id));
  let seq = Math.max(1, board.nextSeq);
  let id = `OPS-${seq}`;
  while (used.has(id)) {
    seq += 1;
    id = `OPS-${seq}`;
  }
  return { id, nextSeq: seq + 1 };
}

function withActivity(task: Task, now: string, message: string): Task {
  return {
    ...task,
    updatedAt: now,
    activity: [...task.activity, { id: nid("act"), at: now, message }].slice(-50),
  };
}

function insertId(
  order: Record<Status, string[]>,
  status: Status,
  id: string,
  index: number,
): Record<Status, string[]> {
  const next = {} as Record<Status, string[]>;
  for (const column of STATUSES) {
    next[column] = order[column].filter((item) => item !== id);
  }
  const dest = [...next[status]];
  const clamped = Math.max(0, Math.min(index, dest.length));
  dest.splice(clamped, 0, id);
  next[status] = dest;
  return next;
}

export function draftFromTask(task: Task): TaskDraft {
  return {
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    assignee: task.assignee,
    tags: [...task.tags],
    dueDate: task.dueDate,
    effort: task.effort,
    subtasks: task.subtasks.map((item) => ({ ...item })),
    blockedBy: [...task.blockedBy],
  };
}

export function createTask(board: BoardData, input: TaskInput, now: string): BoardData {
  const { id, nextSeq } = allocId(board);
  const status = input.status ?? "backlog";
  const blockedBy = [...new Set(input.blockedBy ?? [])].filter((blocker) => blocker !== id);
  const task: Task = {
    id,
    title: input.title.trim(),
    description: input.description ?? "",
    status,
    priority: input.priority ?? "medium",
    assignee: input.assignee ?? null,
    tags: [...new Set(input.tags ?? [])],
    dueDate: input.dueDate ?? null,
    effort: input.effort ?? null,
    subtasks: (input.subtasks ?? []).map((item, index) => ({
      id: `${id}-st-${index + 1}`,
      title: item.title,
      done: Boolean(item.done),
    })),
    blockedBy,
    comments: [],
    activity: [{ id: nid("act"), at: now, message: "Created task" }],
    createdAt: now,
    updatedAt: now,
  };
  return {
    ...board,
    nextSeq,
    tasks: [...board.tasks, task],
    columnOrder: insertId(board.columnOrder, status, id, 0),
  };
}

function changedBits(before: Task, after: TaskDraft): string[] {
  const bits: string[] = [];
  if (before.title !== after.title.trim()) bits.push("title");
  if (before.description !== after.description) bits.push("description");
  if (before.status !== after.status) {
    bits.push(`status (${STATUS_LABEL[before.status]} → ${STATUS_LABEL[after.status]})`);
  }
  if (before.priority !== after.priority) bits.push("priority");
  if (before.assignee !== after.assignee) bits.push("assignee");
  if (JSON.stringify(before.tags) !== JSON.stringify(after.tags)) bits.push("tags");
  if (before.dueDate !== after.dueDate) bits.push("due date");
  if (before.effort !== after.effort) bits.push("effort");
  if (JSON.stringify(before.subtasks) !== JSON.stringify(after.subtasks)) bits.push("subtasks");
  if (JSON.stringify(before.blockedBy) !== JSON.stringify(after.blockedBy))
    bits.push("dependencies");
  return bits;
}

export function saveTask(board: BoardData, id: string, draft: TaskDraft, now: string): OpResult {
  const current = board.tasks.find((task) => task.id === id);
  if (!current) return { ok: false, error: "Task not found." };
  const title = draft.title.trim();
  if (!title) return { ok: false, error: "Title is required." };
  if (draft.subtasks.some((item) => !item.title.trim())) {
    return { ok: false, error: "Each subtask needs a title." };
  }
  const blockedBy = [...new Set(draft.blockedBy)];
  const cycle = dependencyError(board.tasks, id, blockedBy);
  if (cycle) return { ok: false, error: cycle };
  const normalized: TaskDraft = {
    ...draft,
    title,
    blockedBy,
    subtasks: draft.subtasks.map((item) => ({ ...item, title: item.title.trim() })),
    tags: [...new Set(draft.tags)],
  };
  const bits = changedBits(current, normalized);
  if (bits.length === 0) return { ok: true, board, id };
  const updated = withActivity(
    {
      ...current,
      title: normalized.title,
      description: normalized.description,
      status: normalized.status,
      priority: normalized.priority,
      assignee: normalized.assignee,
      tags: normalized.tags,
      dueDate: normalized.dueDate,
      effort: normalized.effort,
      subtasks: normalized.subtasks,
      blockedBy: normalized.blockedBy,
    },
    now,
    `Updated ${bits.join(", ")}`,
  );
  const tasks = board.tasks.map((task) => (task.id === id ? updated : task));
  const columnOrder =
    current.status === normalized.status
      ? board.columnOrder
      : insertId(board.columnOrder, normalized.status, id, Number.MAX_SAFE_INTEGER);
  return { ok: true, board: { ...board, tasks, columnOrder }, id };
}

export function moveTask(
  board: BoardData,
  taskId: string,
  status: Status,
  index: number,
  now: string,
): BoardData {
  const task = board.tasks.find((item) => item.id === taskId);
  if (!task) return board;
  const without = {} as Record<Status, string[]>;
  for (const column of STATUSES) {
    without[column] = board.columnOrder[column].filter((id) => id !== taskId);
  }
  const clamped = Math.max(0, Math.min(index, without[status].length));
  if (task.status === status && board.columnOrder[status].indexOf(taskId) === clamped) return board;
  const dest = [...without[status]];
  dest.splice(clamped, 0, taskId);
  const columnOrder = { ...without, [status]: dest };
  const tasks = board.tasks.map((item) => {
    if (item.id !== taskId) return item;
    if (item.status === status) return item;
    const message = `Moved from ${STATUS_LABEL[item.status]} to ${STATUS_LABEL[status]}`;
    return withActivity({ ...item, status }, now, message);
  });
  return { ...board, tasks, columnOrder };
}

export function duplicateTask(board: BoardData, id: string, now: string): BoardData {
  const task = board.tasks.find((item) => item.id === id);
  if (!task) return board;
  const { id: nextId, nextSeq } = allocId(board);
  const copy: Task = {
    ...structuredClone(task),
    id: nextId,
    title: `${task.title} (copy)`,
    subtasks: task.subtasks.map((item, index) => ({
      ...item,
      id: `${nextId}-st-${index + 1}`,
    })),
    comments: [],
    blockedBy: task.blockedBy.filter((blocker) => blocker !== nextId),
    activity: [{ id: nid("act"), at: now, message: `Duplicated from ${task.id}` }],
    createdAt: now,
    updatedAt: now,
  };
  const order = [...board.columnOrder[task.status]];
  const index = order.indexOf(id);
  order.splice(index + 1, 0, nextId);
  return {
    ...board,
    nextSeq,
    tasks: [...board.tasks, copy],
    columnOrder: { ...board.columnOrder, [task.status]: order },
  };
}

export function deleteTasks(board: BoardData, ids: string[], now: string): BoardData {
  const removing = new Set(ids);
  const tasks = board.tasks
    .filter((task) => !removing.has(task.id))
    .map((task) => {
      const blockedBy = task.blockedBy.filter((blocker) => !removing.has(blocker));
      if (blockedBy.length === task.blockedBy.length) return task;
      const removed = task.blockedBy.filter((blocker) => removing.has(blocker));
      return withActivity(
        { ...task, blockedBy },
        now,
        `Removed deleted blocker ${removed.join(", ")}`,
      );
    });
  const columnOrder = {} as Record<Status, string[]>;
  for (const status of STATUSES) {
    columnOrder[status] = board.columnOrder[status].filter((id) => !removing.has(id));
  }
  return { ...board, tasks, columnOrder };
}

export function addComment(board: BoardData, id: string, body: string, now: string): OpResult {
  const text = body.trim();
  if (!text) return { ok: false, error: "Comment cannot be empty." };
  if (text.length > 500) return { ok: false, error: "Comment must be 500 characters or fewer." };
  const task = board.tasks.find((item) => item.id === id);
  if (!task) return { ok: false, error: "Task not found." };
  const comment = { id: nid("cmt"), body: text, createdAt: now };
  const updated = withActivity(
    { ...task, comments: [...task.comments, comment] },
    now,
    "Comment added",
  );
  return {
    ok: true,
    id,
    board: {
      ...board,
      tasks: board.tasks.map((item) => (item.id === id ? updated : item)),
    },
  };
}

export function setDueDate(
  board: BoardData,
  id: string,
  dueDate: string | null,
  now: string,
): BoardData {
  const task = board.tasks.find((item) => item.id === id);
  if (!task || task.dueDate === dueDate) return board;
  const updated = withActivity(
    { ...task, dueDate },
    now,
    dueDate ? `Set due date to ${dueDate}` : "Cleared due date",
  );
  return { ...board, tasks: board.tasks.map((item) => (item.id === id ? updated : item)) };
}

export function bulkUpdate(
  board: BoardData,
  ids: string[],
  patch: BulkPatch,
  now: string,
): BoardData {
  const selected = new Set(ids);
  const parts: string[] = [];
  if (patch.status) parts.push("status");
  if (patch.priority) parts.push("priority");
  if ("assignee" in patch) parts.push("assignee");
  if (patch.addTag) parts.push(`added ${patch.addTag}`);
  if (patch.removeTag) parts.push(`removed ${patch.removeTag}`);
  const message = `Bulk update: ${parts.join(", ") || "no changes"}`;
  const moved: string[] = [];
  const tasks = board.tasks.map((task) => {
    if (!selected.has(task.id)) return task;
    let next: Task = task;
    let changed = false;
    if (patch.priority && next.priority !== patch.priority) {
      next = { ...next, priority: patch.priority };
      changed = true;
    }
    if ("assignee" in patch && next.assignee !== patch.assignee) {
      next = { ...next, assignee: patch.assignee ?? null };
      changed = true;
    }
    if (patch.addTag && !next.tags.includes(patch.addTag)) {
      next = { ...next, tags: [...next.tags, patch.addTag] };
      changed = true;
    }
    if (patch.removeTag && next.tags.includes(patch.removeTag)) {
      next = { ...next, tags: next.tags.filter((tag) => tag !== patch.removeTag) };
      changed = true;
    }
    if (patch.status && next.status !== patch.status) {
      moved.push(task.id);
      next = { ...next, status: patch.status };
      changed = true;
    }
    if (!changed) return task;
    return withActivity(next, now, message);
  });
  let columnOrder = board.columnOrder;
  if (patch.status && moved.length > 0) {
    const status = patch.status;
    const nextOrder = {} as Record<Status, string[]>;
    const moving = new Set(moved);
    for (const column of STATUSES) {
      nextOrder[column] = columnOrder[column].filter((id) => !moving.has(id));
    }
    const orderedMoves = STATUSES.flatMap((column) => columnOrder[column]).filter((id) =>
      moving.has(id),
    );
    nextOrder[status] = [...nextOrder[status], ...orderedMoves];
    columnOrder = nextOrder;
  }
  return { ...board, tasks, columnOrder };
}

export function setWipLimit(board: BoardData, status: Status, limit: number | null): BoardData {
  return { ...board, wipLimits: { ...board.wipLimits, [status]: limit } };
}

export function toggleColumn(board: BoardData, status: Status): BoardData {
  const collapsed = board.collapsedColumns.includes(status)
    ? board.collapsedColumns.filter((item) => item !== status)
    : [...board.collapsedColumns, status];
  return { ...board, collapsedColumns: collapsed };
}

export function toggleLane(board: BoardData, laneId: string): BoardData {
  const collapsed = board.collapsedLanes.includes(laneId)
    ? board.collapsedLanes.filter((item) => item !== laneId)
    : [...board.collapsedLanes, laneId];
  return { ...board, collapsedLanes: collapsed };
}

export function setSwimlane(board: BoardData, swimlane: BoardData["swimlane"]): BoardData {
  return { ...board, swimlane };
}

export function boardInvariants(board: BoardData): string[] {
  const errors: string[] = [];
  const ids = board.tasks.map((task) => task.id);
  if (new Set(ids).size !== ids.length) errors.push("duplicate ids");
  const seen = new Set<string>();
  for (const status of STATUSES) {
    for (const id of board.columnOrder[status]) {
      if (seen.has(id)) errors.push(`duplicate order ${id}`);
      seen.add(id);
      const task = board.tasks.find((item) => item.id === id);
      if (!task) errors.push(`dangling ${id}`);
      else if (task.status !== status) errors.push(`status mismatch ${id}`);
    }
  }
  for (const task of board.tasks) {
    if (!board.columnOrder[task.status].includes(task.id)) errors.push(`missing order ${task.id}`);
    if (task.blockedBy.includes(task.id)) errors.push(`self block ${task.id}`);
  }
  return errors;
}
