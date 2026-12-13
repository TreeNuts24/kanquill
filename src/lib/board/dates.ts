import type { DueFilter, DueKind, Status } from "./types";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local calendar date `YYYY-MM-DD`. Never uses UTC parsing of date-only strings. */
export function formatISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso: string): Date | null {
  const match = DATE_RE.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

export function isValidDateOnly(iso: string): boolean {
  return parseISODate(iso) !== null;
}

export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso);
  if (!date) throw new Error(`Invalid date: ${iso}`);
  date.setDate(date.getDate() + days);
  return formatISODate(date);
}

export function daysBetween(from: string, to: string): number {
  const a = parseISODate(from);
  const b = parseISODate(to);
  if (!a || !b) throw new Error("Invalid date");
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export function dueKind(task: { dueDate: string | null; status: Status }, today: string): DueKind {
  if (!task.dueDate) return "none";
  if (task.status === "done" && task.dueDate < today) return "done";
  if (task.dueDate < today) return "overdue";
  if (task.dueDate === today) return "today";
  const ahead = daysBetween(today, task.dueDate);
  if (ahead <= 3) return "soon";
  return "upcoming";
}

export function isOverdue(
  task: { dueDate: string | null; status: Status },
  today: string,
): boolean {
  return task.status !== "done" && !!task.dueDate && task.dueDate < today;
}

/** Filter bucket. Done tasks are never overdue. Upcoming dates match none of the due filters. */
export function dueFilterKey(
  task: { dueDate: string | null; status: Status },
  today: string,
): DueFilter | null {
  const kind = dueKind(task, today);
  if (kind === "overdue" || kind === "today" || kind === "soon" || kind === "none") return kind;
  return null;
}

export function dueLabel(kind: DueKind, dueDate: string | null): string {
  if (kind === "none" || !dueDate) return "No due date";
  const pretty = prettyDate(dueDate);
  if (kind === "overdue") return `Overdue · ${pretty}`;
  if (kind === "today") return "Due today";
  if (kind === "soon") return `Due soon · ${pretty}`;
  if (kind === "done") return `Done · ${pretty}`;
  return `Due ${pretty}`;
}

export function prettyDate(iso: string): string {
  const date = parseISODate(iso);
  if (!date) return iso;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function monthLabel(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

export function shiftMonth(
  cursor: { year: number; month: number },
  delta: number,
): { year: number; month: number } {
  const date = new Date(cursor.year, cursor.month + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() };
}

/** Sunday-first month grid. `null` cells are leading/trailing blanks. */
export function monthGrid(year: number, monthIndex: number): Array<string | null> {
  const first = new Date(year, monthIndex, 1);
  const count = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<string | null> = [];
  for (let i = 0; i < first.getDay(); i += 1) cells.push(null);
  for (let day = 1; day <= count; day += 1) {
    cells.push(formatISODate(new Date(year, monthIndex, day)));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
