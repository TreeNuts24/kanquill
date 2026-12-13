import { useEffect, useState } from "react";
import {
  dueKind,
  dueLabel,
  monthGrid,
  monthLabel,
  shiftMonth,
  WEEKDAY_LABELS,
} from "@/lib/board/dates";
import type { Task } from "@/lib/board/types";
import { cn } from "@/lib/utils";
import { useKanquill } from "./store";

export function CalendarView() {
  const api = useKanquill();
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 768px)").matches);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const apply = () => setWide(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  const dated = api.visible.filter((task) => task.dueDate);
  const undated = api.visible.filter((task) => !task.dueDate);
  const cells = monthGrid(cursor.year, cursor.month);

  return (
    <div data-testid="panel-calendar" className="px-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-outline"
          data-testid="cal-prev"
          aria-label="Previous month"
          onClick={() => setCursor((current) => shiftMonth(current, -1))}
        >
          Previous
        </button>
        <button
          type="button"
          className="btn-outline"
          data-testid="cal-today"
          onClick={() => {
            const now = new Date();
            setCursor({ year: now.getFullYear(), month: now.getMonth() });
          }}
        >
          Today
        </button>
        <button
          type="button"
          className="btn-outline"
          data-testid="cal-next"
          aria-label="Next month"
          onClick={() => setCursor((current) => shiftMonth(current, 1))}
        >
          Next
        </button>
        <h2 data-testid="cal-label" className="font-display text-xl">
          {monthLabel(cursor.year, cursor.month)}
        </h2>
      </div>
      {api.tasks.length === 0 && (
        <div
          data-testid="empty-board"
          className="mt-4 rounded-lg border border-border bg-surface p-6"
        >
          <h3 className="font-display text-lg">The board is empty</h3>
          <button type="button" className="btn-primary mt-3" onClick={() => api.openCreate()}>
            Create task
          </button>
        </div>
      )}
      {api.tasks.length > 0 && api.visible.length === 0 && (
        <div
          data-testid="no-results"
          className="mt-4 rounded-lg border border-border bg-surface p-6"
        >
          <h3 className="font-display text-lg">No matching tasks</h3>
          <button type="button" className="btn-primary mt-3" onClick={api.clearFilters}>
            Clear filters
          </button>
        </div>
      )}
      {wide ? (
        <div data-testid="calendar-grid" className="mt-4">
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_LABELS.map((label) => (
              <div key={label} className="px-1 text-xs font-semibold text-muted">
                {label}
              </div>
            ))}
            {cells.map((date, index) => (
              <DayCell
                key={date ?? `blank-${index}`}
                date={date}
                tasks={dated.filter((task) => task.dueDate === date)}
              />
            ))}
          </div>
        </div>
      ) : (
        <Agenda tasks={dated} year={cursor.year} month={cursor.month} today={api.today} />
      )}
      <section
        data-testid="no-due-tray"
        className="mt-4 rounded-lg border border-border bg-surface p-3"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const id = event.dataTransfer.getData("text/plain");
          if (id) api.setDue(id, null);
        }}
      >
        <h3 className="font-display text-lg">No due date</h3>
        {undated.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No undated tasks in the current results.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {undated.map((task) => (
              <li key={task.id}>
                <TaskChip task={task} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function DayCell({ date, tasks }: { date: string | null; tasks: Task[] }) {
  const api = useKanquill();
  if (!date) return <div className="min-h-24 rounded-md bg-surface-2" />;
  const isToday = date === api.today;
  return (
    <div
      data-testid={`day-${date}`}
      className="min-h-24 min-w-0 rounded-md border border-border bg-surface p-1"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const id = event.dataTransfer.getData("text/plain");
        if (id) api.setDue(id, date);
      }}
    >
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-xs font-semibold">{Number(date.slice(8))}</span>
        {isToday && <span className="badge badge-ok">Today</span>}
      </div>
      <div className="mt-1 flex flex-col gap-1">
        {tasks.length === 0 && <p className="text-xs text-muted">No tasks</p>}
        {tasks.map((task) => (
          <TaskChip key={task.id} task={task} />
        ))}
      </div>
    </div>
  );
}

function Agenda({
  tasks,
  year,
  month,
  today,
}: {
  tasks: Task[];
  year: number;
  month: number;
  today: string;
}) {
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const inMonth = tasks
    .filter((task) => task.dueDate?.startsWith(prefix))
    .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
  const groups = new Map<string, Task[]>();
  for (const task of inMonth) {
    const key = task.dueDate ?? "";
    const list = groups.get(key) ?? [];
    list.push(task);
    groups.set(key, list);
  }
  return (
    <div data-testid="calendar-agenda" className="mt-4 flex flex-col gap-3">
      {groups.size === 0 && <p className="text-sm text-muted">No dated tasks this month.</p>}
      {[...groups.entries()].map(([date, items]) => (
        <section key={date}>
          <h3 className="text-sm font-semibold">{date === today ? `${date} · Today` : date}</h3>
          <ul className="mt-1 flex flex-col gap-2">
            {items.map((task) => (
              <li key={task.id}>
                <TaskChip task={task} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function TaskChip({ task }: { task: Task }) {
  const api = useKanquill();
  const kind = dueKind(task, api.today);
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      data-testid={`cal-task-${task.id}`}
      data-task-id={task.id}
      data-focus-item="true"
      className={cn(
        "break-anywhere rounded-md border border-border px-2 py-2 text-left text-sm",
        kind === "overdue" && "badge-danger",
        kind === "today" && "badge-ok",
        kind === "soon" && "badge-medium",
      )}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", task.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      onClick={() => api.openTask(task.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          api.openTask(task.id);
        }
      }}
    >
      <span className="font-medium">{task.id}</span> {task.title}
      {kind === "overdue" && <span className="mt-1 block text-xs">Overdue</span>}
      {kind === "today" && <span className="mt-1 block text-xs">Due today</span>}
      {kind === "soon" && <span className="mt-1 block text-xs">Due soon</span>}
      {kind === "upcoming" && (
        <span className="mt-1 block text-xs">{dueLabel(kind, task.dueDate)}</span>
      )}
    </div>
  );
}
