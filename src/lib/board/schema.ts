import { hasDependencyCycle } from "./cycles";
import { isValidDateOnly } from "./dates";
import {
  SCHEMA_VERSION,
  STATUSES,
  isAssignee,
  isPriority,
  isStatus,
  isSwimlane,
  isTag,
  type Activity,
  type BoardData,
  type Comment,
  type Status,
  type Subtask,
  type Task,
} from "./types";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export interface ExportFile {
  version: typeof SCHEMA_VERSION;
  app: "kanquill";
  exportedAt: string;
  board: BoardData;
}

export type ValidateResult = { ok: true; board: BoardData } | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function cleanSubtasks(value: unknown, taskId: string): Subtask[] | string {
  if (!Array.isArray(value)) return "Subtasks must be a list.";
  const items: Subtask[] = [];
  for (const [index, raw] of value.entries()) {
    if (!isRecord(raw)) return `Subtask ${index + 1} on ${taskId} is invalid.`;
    const title = stringField(raw.title)?.trim() ?? "";
    if (!title) return `Subtask ${index + 1} on ${taskId} needs a title.`;
    if (typeof raw.done !== "boolean")
      return `Subtask ${index + 1} on ${taskId} needs a done flag.`;
    const id = stringField(raw.id)?.trim() || `${taskId}-st-${index + 1}`;
    items.push({ id, title, done: raw.done });
  }
  return items;
}

function cleanComments(value: unknown, taskId: string): Comment[] | string {
  if (!Array.isArray(value)) return "Comments must be a list.";
  if (value.length > 200) return `Task ${taskId} has too many comments.`;
  const items: Comment[] = [];
  for (const [index, raw] of value.entries()) {
    if (!isRecord(raw)) return `Comment ${index + 1} on ${taskId} is invalid.`;
    const body = stringField(raw.body)?.trim() ?? "";
    if (!body) return `Comment ${index + 1} on ${taskId} is empty.`;
    if (body.length > 500) return `Comment ${index + 1} on ${taskId} is too long.`;
    const createdAt = stringField(raw.createdAt) ?? new Date(0).toISOString();
    const id = stringField(raw.id)?.trim() || `${taskId}-c-${index + 1}`;
    items.push({ id, body, createdAt });
  }
  return items;
}

function cleanActivity(value: unknown, taskId: string): Activity[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return "Activity must be a list.";
  const items: Activity[] = [];
  for (const raw of value.slice(-50)) {
    if (!isRecord(raw)) continue;
    const message = stringField(raw.message);
    if (!message) continue;
    items.push({
      id: stringField(raw.id) ?? `${taskId}-a-${items.length + 1}`,
      at: stringField(raw.at) ?? new Date(0).toISOString(),
      message,
    });
  }
  return items;
}

function cleanTask(raw: unknown): Task | string {
  if (!isRecord(raw)) return "A task entry is not an object.";
  const id = stringField(raw.id)?.trim() ?? "";
  if (!/^OPS-\d+$/.test(id)) return "Every task needs an id like OPS-101.";
  const title = stringField(raw.title)?.trim() ?? "";
  if (!title) return `Task ${id} is missing a title.`;
  if (title.length > 320) return `Task ${id} title is too long.`;
  const status = stringField(raw.status) ?? "";
  if (!isStatus(status)) return `Task ${id} has an unknown status.`;
  const priority = stringField(raw.priority) ?? "";
  if (!isPriority(priority)) return `Task ${id} has an unknown priority.`;
  let assignee: Task["assignee"] = null;
  if (raw.assignee !== null && raw.assignee !== undefined && raw.assignee !== "") {
    if (typeof raw.assignee !== "string" || !isAssignee(raw.assignee)) {
      return `Task ${id} has an unknown assignee.`;
    }
    assignee = raw.assignee;
  }
  if (!Array.isArray(raw.tags)) return `Task ${id} is missing tags.`;
  const tags: Task["tags"] = [];
  for (const tag of raw.tags) {
    if (typeof tag !== "string" || !isTag(tag)) return `Task ${id} has an unknown tag.`;
    if (!tags.includes(tag)) tags.push(tag);
  }
  let dueDate: string | null = null;
  if (raw.dueDate !== null && raw.dueDate !== undefined && raw.dueDate !== "") {
    if (typeof raw.dueDate !== "string" || !isValidDateOnly(raw.dueDate)) {
      return `Task ${id} has an invalid due date.`;
    }
    dueDate = raw.dueDate;
  }
  let effort: number | null = null;
  if (raw.effort !== null && raw.effort !== undefined && raw.effort !== "") {
    if (typeof raw.effort !== "number" || !Number.isInteger(raw.effort) || raw.effort < 0) {
      return `Task ${id} has an invalid effort.`;
    }
    effort = raw.effort;
  }
  const description = raw.description === undefined ? "" : stringField(raw.description);
  if (description === null) return `Task ${id} has an invalid description.`;
  if (description.length > 20_000) return `Task ${id} description is too long.`;
  const subtasks = cleanSubtasks(raw.subtasks ?? [], id);
  if (typeof subtasks === "string") return subtasks;
  const comments = cleanComments(raw.comments ?? [], id);
  if (typeof comments === "string") return comments;
  const activity = cleanActivity(raw.activity, id);
  if (typeof activity === "string") return activity;
  if (!Array.isArray(raw.blockedBy)) return `Task ${id} is missing blocked-by links.`;
  const blockedBy: string[] = [];
  for (const blocker of raw.blockedBy) {
    if (typeof blocker !== "string" || !/^OPS-\d+$/.test(blocker)) {
      return `Task ${id} has an invalid blocker id.`;
    }
    if (!blockedBy.includes(blocker)) blockedBy.push(blocker);
  }
  const createdAt = stringField(raw.createdAt) ?? new Date(0).toISOString();
  const updatedAt = stringField(raw.updatedAt) ?? createdAt;
  return {
    id,
    title,
    description,
    status,
    priority,
    assignee,
    tags,
    dueDate,
    effort,
    subtasks,
    blockedBy,
    comments,
    activity,
    createdAt,
    updatedAt,
  };
}

function cleanColumnOrder(raw: unknown, tasks: Task[]): Record<Status, string[]> | string {
  if (!isRecord(raw)) return "Column order is missing.";
  const order = {} as Record<Status, string[]>;
  const seen = new Set<string>();
  for (const status of STATUSES) {
    const list = raw[status];
    if (!Array.isArray(list)) return `Column order for ${status} is missing.`;
    order[status] = [];
    for (const id of list) {
      if (typeof id !== "string") return "Column order contains a non-string id.";
      if (seen.has(id)) return `Duplicate task id ${id} in column order.`;
      seen.add(id);
      const task = tasks.find((item) => item.id === id);
      if (!task) return `Column order references missing task ${id}.`;
      if (task.status !== status) return `Task ${id} is listed under the wrong column.`;
      order[status].push(id);
    }
  }
  for (const task of tasks) {
    if (!seen.has(task.id)) return `Task ${task.id} is missing from column order.`;
  }
  return order;
}

export function validateBoard(raw: unknown): ValidateResult {
  if (!isRecord(raw)) return { ok: false, error: "Board data is missing." };
  if (!Array.isArray(raw.tasks)) return { ok: false, error: "Board tasks are missing." };
  const tasks: Task[] = [];
  const ids = new Set<string>();
  for (const entry of raw.tasks) {
    const task = cleanTask(entry);
    if (typeof task === "string") return { ok: false, error: task };
    if (ids.has(task.id)) return { ok: false, error: `Duplicate task id ${task.id}.` };
    ids.add(task.id);
    tasks.push(task);
  }
  for (const task of tasks) {
    if (task.blockedBy.includes(task.id)) {
      return { ok: false, error: `Task ${task.id} cannot block itself.` };
    }
    for (const blocker of task.blockedBy) {
      if (!ids.has(blocker)) {
        return { ok: false, error: `Task ${task.id} depends on missing task ${blocker}.` };
      }
    }
  }
  if (hasDependencyCycle(tasks)) return { ok: false, error: "Dependency cycle detected." };
  const columnOrder = cleanColumnOrder(raw.columnOrder, tasks);
  if (typeof columnOrder === "string") return { ok: false, error: columnOrder };

  const wipLimits = {} as BoardData["wipLimits"];
  const wipRaw = isRecord(raw.wipLimits) ? raw.wipLimits : {};
  for (const status of STATUSES) {
    const value = wipRaw[status];
    if (value === null || value === undefined) wipLimits[status] = null;
    else if (typeof value === "number" && Number.isInteger(value) && value >= 0)
      wipLimits[status] = value;
    else return { ok: false, error: `WIP limit for ${status} is invalid.` };
  }

  const collapsedColumns: Status[] = [];
  if (raw.collapsedColumns !== undefined) {
    if (!Array.isArray(raw.collapsedColumns))
      return { ok: false, error: "Collapsed columns are invalid." };
    for (const status of raw.collapsedColumns) {
      if (typeof status !== "string" || !isStatus(status)) {
        return { ok: false, error: "Collapsed columns contain an unknown status." };
      }
      if (!collapsedColumns.includes(status)) collapsedColumns.push(status);
    }
  }

  const swimlaneRaw = raw.swimlane === undefined ? "none" : raw.swimlane;
  if (typeof swimlaneRaw !== "string" || !isSwimlane(swimlaneRaw)) {
    return { ok: false, error: "Unknown swimlane setting." };
  }

  const collapsedLanes: string[] = [];
  if (raw.collapsedLanes !== undefined) {
    if (!Array.isArray(raw.collapsedLanes))
      return { ok: false, error: "Collapsed lanes are invalid." };
    for (const lane of raw.collapsedLanes) {
      if (typeof lane !== "string" || lane.length > 80) {
        return { ok: false, error: "Collapsed lanes are invalid." };
      }
      collapsedLanes.push(lane);
    }
  }

  let maxSeq = 100;
  for (const task of tasks) {
    const seq = Number(task.id.slice(4));
    if (seq > maxSeq) maxSeq = seq;
  }
  let nextSeq = maxSeq + 1;
  if (raw.nextSeq !== undefined) {
    if (typeof raw.nextSeq !== "number" || !Number.isInteger(raw.nextSeq) || raw.nextSeq < 1) {
      return { ok: false, error: "Next id sequence is invalid." };
    }
    nextSeq = Math.max(nextSeq, raw.nextSeq);
  }

  return {
    ok: true,
    board: {
      version: SCHEMA_VERSION,
      nextSeq,
      tasks,
      columnOrder,
      wipLimits,
      collapsedColumns,
      swimlane: swimlaneRaw,
      collapsedLanes,
    },
  };
}

export function serializeExport(board: BoardData, exportedAt: string): string {
  const file: ExportFile = {
    version: SCHEMA_VERSION,
    app: "kanquill",
    exportedAt,
    board,
  };
  return JSON.stringify(file, null, 2);
}

export function validateImport(text: string, byteLength?: number): ValidateResult {
  const size = byteLength ?? new TextEncoder().encode(text).length;
  if (size > MAX_IMPORT_BYTES) return { ok: false, error: "File is larger than 2 MB." };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "File is not valid JSON." };
  }
  if (!isRecord(parsed)) return { ok: false, error: "Import file must be a JSON object." };
  if (parsed.version !== SCHEMA_VERSION) {
    return {
      ok: false,
      error:
        parsed.version === undefined ? "Missing schema version." : "Unsupported schema version.",
    };
  }
  if (!("board" in parsed)) return { ok: false, error: "Import file is missing the board." };
  return validateBoard(parsed.board);
}
