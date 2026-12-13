import { STATUS_LABEL, PRIORITY_LABEL, type Task } from "./types";

export const CSV_HEADERS = [
  "ID",
  "Title",
  "Description",
  "Status",
  "Priority",
  "Assignee",
  "Tags",
  "Due Date",
  "Effort",
  "Subtasks",
  "Blocked By",
  "Created",
  "Updated",
] as const;

const FORMULA_PREFIX = /^[=+\-@]/;

/** Quote CSV fields and neutralize spreadsheet formula injection. */
export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function formatSubtasks(task: Pick<Task, "subtasks">): string {
  return task.subtasks.map((item) => `${item.done ? "done" : "open"}: ${item.title}`).join(" | ");
}

export function tasksToCsv(tasks: Task[]): string {
  const lines = [CSV_HEADERS.join(",")];
  for (const task of tasks) {
    const cells = [
      csvCell(task.id),
      csvCell(task.title),
      csvCell(task.description),
      csvCell(STATUS_LABEL[task.status]),
      csvCell(PRIORITY_LABEL[task.priority]),
      csvCell(task.assignee ?? ""),
      csvCell(task.tags.join("; ")),
      csvCell(task.dueDate ?? ""),
      csvCell(task.effort === null ? "" : task.effort),
      csvCell(formatSubtasks(task)),
      csvCell(task.blockedBy.join("; ")),
      csvCell(task.createdAt),
      csvCell(task.updatedAt),
    ];
    lines.push(cells.join(","));
  }
  return `\uFEFF${lines.join("\n")}`;
}
