import { useEffect, useState } from "react";
import { dueKind, dueLabel } from "@/lib/board/dates";
import { isBlocked } from "@/lib/board/cycles";
import { subtaskProgress } from "@/lib/board/filters";
import { draftFromTask } from "@/lib/board/ops";
import {
  PRIORITY_LABEL,
  STATUSES,
  STATUS_LABEL,
  type SortKey,
  type Status,
  type Task,
} from "@/lib/board/types";
import { useKanquill } from "./store";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "id", label: "ID" },
  { key: "title", label: "Title" },
  { key: "status", label: "Status" },
  { key: "priority", label: "Priority" },
  { key: "assignee", label: "Assignee" },
  { key: "due", label: "Due Date" },
  { key: "subtasks", label: "Subtasks" },
  { key: "effort", label: "Effort" },
  { key: "updated", label: "Updated" },
];

export function ListView() {
  const api = useKanquill();
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const apply = () => setWide(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  if (api.tasks.length === 0) {
    return (
      <div data-testid="panel-list" className="px-4 py-6">
        <EmptyBoard />
      </div>
    );
  }
  if (api.visible.length === 0) {
    return (
      <div data-testid="panel-list" className="px-4 py-6">
        <NoResults />
      </div>
    );
  }
  return (
    <div data-testid="panel-list" className="px-3 py-3">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="text-sm text-muted">
          Sort
          <select
            aria-label="Sort tasks"
            className="ml-2 min-h-11 px-2"
            value={api.prefs.sort ? `${api.prefs.sort.key}:${api.prefs.sort.dir}` : ""}
            onChange={(event) => {
              const value = event.target.value;
              if (!value) {
                if (api.prefs.sort) api.cycleColumnSort(api.prefs.sort.key);
                if (api.prefs.sort?.dir === "desc") api.cycleColumnSort(api.prefs.sort.key);
                return;
              }
              const [key, dir] = value.split(":") as [SortKey, "asc" | "desc"];
              if (!api.prefs.sort || api.prefs.sort.key !== key) api.cycleColumnSort(key);
              if (dir === "desc" && api.prefs.sort?.dir !== "desc") api.cycleColumnSort(key);
            }}
          >
            <option value="">Board order</option>
            {COLUMNS.map((column) => (
              <option key={`${column.key}-asc`} value={`${column.key}:asc`}>
                {column.label} ascending
              </option>
            ))}
            {COLUMNS.map((column) => (
              <option key={`${column.key}-desc`} value={`${column.key}:desc`}>
                {column.label} descending
              </option>
            ))}
          </select>
        </label>
      </div>
      {!wide && (
        <div className="flex flex-col gap-2">
          {api.listTasks.map((task) => (
            <TaskRow key={task.id} task={task} stacked />
          ))}
        </div>
      )}
      {wide && (
        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-[64rem] border-collapse text-sm">
            <caption className="sr-only">Tasks</caption>
            <thead>
              <tr>
                <th className="p-2 text-left">Select</th>
                {COLUMNS.map((column) => {
                  const active = api.prefs.sort?.key === column.key ? api.prefs.sort.dir : null;
                  return (
                    <th
                      key={column.key}
                      className="p-2 text-left"
                      aria-sort={
                        active === "asc" ? "ascending" : active === "desc" ? "descending" : "none"
                      }
                    >
                      <button
                        type="button"
                        className="btn-ghost px-2"
                        data-testid={`sort-${column.key}`}
                        onClick={() => api.cycleColumnSort(column.key)}
                      >
                        {column.label}
                        {active === "asc" ? " ↑" : active === "desc" ? " ↓" : ""}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {api.listTasks.map((task) => (
                <TaskRow key={task.id} task={task} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function changePriority(
  api: ReturnType<typeof useKanquill>,
  task: Task,
  priority: Task["priority"],
) {
  api.saveDraft(task.id, { ...draftFromTask(task), priority });
}

function TaskRow({ task, stacked = false }: { task: Task; stacked?: boolean }) {
  const api = useKanquill();
  const progress = subtaskProgress(task);
  const kind = dueKind(task, api.today);

  if (stacked) {
    return (
      <article
        data-testid={`task-${task.id}`}
        data-task-id={task.id}
        data-focus-item="true"
        tabIndex={0}
        className="rounded-md border border-border bg-surface p-3"
        onClick={(event) => {
          if (event.shiftKey) {
            api.selectRange(task.id);
            return;
          }
          const target = event.target as HTMLElement;
          if (target.closest("a, button, input, select, textarea, label")) return;
          api.openTask(task.id);
        }}
      >
        <label className="inline-flex min-h-11 min-w-11 items-center">
          <input
            type="checkbox"
            data-testid={`select-${task.id}`}
            aria-label={`Select ${task.id}`}
            checked={api.selected.includes(task.id)}
            onChange={() => api.anchorToggle(task.id)}
          />
        </label>
        <div className="mt-2 flex flex-col gap-2">
          <span className="font-medium">{task.id}</span>
          <button
            type="button"
            className="inline-flex min-h-11 w-full items-center break-anywhere text-left font-medium"
            data-testid={`open-${task.id}`}
            onClick={() => api.openTask(task.id)}
          >
            {task.title}
          </button>
          <StatusSelect task={task} />
          <PrioritySelect task={task} />
          <span>{task.assignee ?? "Unassigned"}</span>
          <span>{task.dueDate ? dueLabel(kind, task.dueDate) : "No due date"}</span>
          <span>{progress.label}</span>
          <span>{task.effort ?? "—"}</span>
          <span>{task.updatedAt.slice(0, 10)}</span>
        </div>
        {isBlocked(task, api.tasks) && <p className="badge badge-danger mt-2">Blocked</p>}
      </article>
    );
  }

  return (
    <tr
      data-testid={`task-${task.id}`}
      data-task-id={task.id}
      data-focus-item="true"
      tabIndex={0}
      className="border-t border-border"
      onClick={(event) => {
        if (event.shiftKey) api.selectRange(task.id);
      }}
    >
      <td className="p-2">
        <label className="inline-flex min-h-11 min-w-11 items-center">
          <input
            type="checkbox"
            data-testid={`select-${task.id}`}
            aria-label={`Select ${task.id}`}
            checked={api.selected.includes(task.id)}
            onChange={() => api.anchorToggle(task.id)}
          />
        </label>
      </td>
      <td className="p-2 align-top">{task.id}</td>
      <td className="p-2 align-top break-anywhere">
        <button
          type="button"
          className="inline-flex min-h-11 items-center text-left font-medium"
          data-testid={`open-${task.id}`}
          onClick={() => api.openTask(task.id)}
        >
          {task.title}
        </button>
      </td>
      <td className="p-2 align-top">
        <StatusSelect task={task} />
      </td>
      <td className="p-2 align-top">
        <PrioritySelect task={task} />
      </td>
      <td className="p-2 align-top">{task.assignee ?? "Unassigned"}</td>
      <td className="p-2 align-top">
        {task.dueDate ? dueLabel(kind, task.dueDate) : "No due date"}
      </td>
      <td className="p-2 align-top">{progress.label}</td>
      <td className="p-2 align-top">{task.effort ?? "—"}</td>
      <td className="p-2 align-top">{task.updatedAt.slice(0, 10)}</td>
    </tr>
  );
}

function StatusSelect({ task }: { task: Task }) {
  const api = useKanquill();
  return (
    <select
      aria-label={`Status for ${task.id}`}
      className="min-h-11 px-2"
      value={task.status}
      onChange={(event) => api.move(task.id, event.target.value as Status, 9999)}
    >
      {STATUSES.map((status) => (
        <option key={status} value={status}>
          {STATUS_LABEL[status]}
        </option>
      ))}
    </select>
  );
}

function PrioritySelect({ task }: { task: Task }) {
  const api = useKanquill();
  return (
    <select
      aria-label={`Priority for ${task.id}`}
      className="min-h-11 px-2"
      value={task.priority}
      onChange={(event) => changePriority(api, task, event.target.value as Task["priority"])}
    >
      {(Object.keys(PRIORITY_LABEL) as Task["priority"][]).map((priority) => (
        <option key={priority} value={priority}>
          {PRIORITY_LABEL[priority]}
        </option>
      ))}
    </select>
  );
}

function EmptyBoard() {
  const api = useKanquill();
  return (
    <div data-testid="empty-board" className="rounded-lg border border-border bg-surface p-6">
      <h2 className="font-display text-xl">The board is empty</h2>
      <p className="mt-1 text-sm text-muted">Create a task or restore the fictional demo set.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => api.openCreate()}>
          Create task
        </button>
        <button type="button" className="btn-outline" onClick={api.askReset}>
          Reset demo data
        </button>
      </div>
    </div>
  );
}

function NoResults() {
  const api = useKanquill();
  return (
    <div data-testid="no-results" className="rounded-lg border border-border bg-surface p-6">
      <h2 className="font-display text-xl">No matching tasks</h2>
      <p className="mt-1 text-sm text-muted">Nothing matches the current search and filters.</p>
      <button type="button" className="btn-primary mt-4" onClick={api.clearFilters}>
        Clear filters
      </button>
    </div>
  );
}
