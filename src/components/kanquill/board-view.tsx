import { useEffect, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  Ban,
  GripVertical,
  Minus,
  Plus,
  Siren,
  TriangleAlert,
} from "lucide-react";
import { dueKind, dueLabel } from "@/lib/board/dates";
import { isBlocked } from "@/lib/board/cycles";
import { orderedColumnIds } from "@/lib/board/filters";
import { laneIdFor, groupTasks } from "@/lib/board/grouping";
import { subtaskProgress } from "@/lib/board/filters";
import { isOverWip } from "@/lib/board/wip";
import { type TaskInput } from "@/lib/board/ops";
import {
  PRIORITY_LABEL,
  STATUSES,
  STATUS_LABEL,
  UNASSIGNED,
  type Priority,
  type Status,
  type Task,
} from "@/lib/board/types";
import { cn } from "@/lib/utils";
import { useKanquill } from "./store";

const PRIORITY_ICON = {
  urgent: Siren,
  high: ArrowUp,
  medium: Minus,
  low: ArrowDown,
} as const;

function parseCell(id: string): { status: Status; lane: string } | null {
  if (!id.startsWith("cell:")) return null;
  const rest = id.slice(5);
  const splitAt = rest.indexOf(":");
  if (splitAt < 0) return null;
  const status = rest.slice(0, splitAt);
  const lane = rest.slice(splitAt + 1);
  if (!STATUSES.includes(status as Status)) return null;
  return { status: status as Status, lane };
}

/** Pointer wins so a wide card dropped on a narrow column tab hits that tab, not a neighbor. */
const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  if (hits.length > 0) {
    const tab = hits.find((hit) => String(hit.id).startsWith("tab:"));
    return tab ? [tab, ...hits.filter((hit) => hit.id !== tab.id)] : hits;
  }
  return closestCorners(args);
};

export function BoardView() {
  const api = useKanquill();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const lanes = groupTasks(api.visible, api.board.swimlane);
  const [mobile, setMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches,
  );
  const [mobileStatus, setMobileStatus] = useState<Status>("backlog");
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const apply = () => setMobile(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  function onDragEnd(event: DragEndEvent) {
    const activeId = String(event.active.id);
    const overId = event.over ? String(event.over.id) : "";
    if (!overId || overId === activeId) return;
    const task = api.tasks.find((item) => item.id === activeId);
    if (!task) return;
    if (overId.startsWith("column:") || overId.startsWith("tab:")) {
      const status = overId.slice(overId.indexOf(":") + 1) as Status;
      if (!STATUSES.includes(status)) return;
      api.move(activeId, status, 9999);
      return;
    }
    if (overId.startsWith("cell:")) {
      const parsed = parseCell(overId);
      if (!parsed) return;
      if (laneIdFor(task, api.board.swimlane) !== parsed.lane) return;
      const ids = orderedColumnIds(api.board.columnOrder, api.tasks, parsed.status);
      api.move(activeId, parsed.status, ids.length);
      return;
    }
    const overTask = api.tasks.find((item) => item.id === overId);
    if (!overTask) return;
    if (laneIdFor(task, api.board.swimlane) !== laneIdFor(overTask, api.board.swimlane)) return;
    const ids = orderedColumnIds(api.board.columnOrder, api.tasks, overTask.status).filter(
      (id) => id !== activeId,
    );
    const index = ids.indexOf(overTask.id);
    api.move(activeId, overTask.status, index < 0 ? ids.length : index);
  }

  if (api.tasks.length === 0) {
    return (
      <div data-testid="panel-board" className="px-4 py-6">
        <div data-testid="empty-board" className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-xl">The board is empty</h2>
          <p className="mt-1 text-sm text-muted">
            Create a task or restore the fictional demo set.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => api.openCreate()}>
              Create task
            </button>
            <button type="button" className="btn-outline" onClick={api.askReset}>
              Reset demo data
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (api.visible.length === 0) {
    return (
      <div data-testid="panel-board" className="px-4 py-6">
        <div data-testid="no-results" className="rounded-lg border border-border bg-surface p-6">
          <h2 className="font-display text-xl">No matching tasks</h2>
          <p className="mt-1 text-sm text-muted">Nothing matches the current search and filters.</p>
          <button type="button" className="btn-primary mt-4" onClick={api.clearFilters}>
            Clear filters
          </button>
        </div>
      </div>
    );
  }

  return (
    <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragEnd={onDragEnd}>
      <div data-testid="panel-board" className="min-w-0 px-2 py-2">
        {mobile && <ColumnTabs active={mobileStatus} onSelect={setMobileStatus} />}
        <div className={mobile ? "flex min-w-0 flex-col" : "board-columns min-w-0"}>
          {STATUSES.filter((status) => !mobile || status === mobileStatus).map((status) => (
            <Column key={status} status={status} lanes={lanes} />
          ))}
        </div>
      </div>
    </DndContext>
  );
}

function ColumnTabs({ active, onSelect }: { active: Status; onSelect: (status: Status) => void }) {
  const api = useKanquill();
  return (
    <div role="group" aria-label="Columns" className="mb-2 grid grid-cols-4 gap-1">
      {STATUSES.map((status) => (
        <ColumnTab
          key={status}
          status={status}
          active={active === status}
          count={api.statusCount(status)}
          over={isOverWip(api.statusCount(status), api.board.wipLimits[status])}
          onSelect={() => onSelect(status)}
        />
      ))}
    </div>
  );
}

function ColumnTab({
  status,
  active,
  count,
  over,
  onSelect,
}: {
  status: Status;
  active: boolean;
  count: number;
  over: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `tab:${status}` });
  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-pressed={active}
      data-testid={`column-tab-${status}`}
      className={cn(
        "btn-slim min-h-11 w-full min-w-0 whitespace-normal px-1 text-center text-xs leading-tight",
        active ? "btn-primary" : "btn-outline",
        isOver && "ring-2 ring-ring",
      )}
      onClick={onSelect}
    >
      {STATUS_LABEL[status]} {count}
      {over && !active && (
        <span data-testid={`wip-badge-${status}`} className="tab-wip badge-wip mt-1">
          Over WIP limit
        </span>
      )}
    </button>
  );
}

function Column({ status, lanes }: { status: Status; lanes: ReturnType<typeof groupTasks> }) {
  const api = useKanquill();
  const collapsed = api.board.collapsedColumns.includes(status);
  const total = api.statusCount(status);
  const shown = api.columnTasks(status).length;
  const limit = api.board.wipLimits[status];
  const over = isOverWip(total, limit);
  const [menu, setMenu] = useState(false);
  const { setNodeRef, isOver } = useDroppable({
    id: `column:${status}`,
    disabled: !collapsed,
  });

  return (
    <section
      ref={collapsed ? setNodeRef : undefined}
      data-testid={`column-${status}`}
      data-collapsed={collapsed ? "true" : "false"}
      className={cn(
        "min-w-0 rounded-lg border border-border bg-surface-2 p-2",
        isOver && "ring-2 ring-ring",
      )}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="btn-ghost btn-slim min-h-11 min-w-11 px-2"
          data-testid={`collapse-${status}`}
          aria-expanded={!collapsed}
          onClick={() => api.collapseColumn(status)}
        >
          <span className="sr-only">
            {collapsed ? "Expand" : "Collapse"} {STATUS_LABEL[status]}
          </span>
          <span aria-hidden>{collapsed ? "▸" : "▾"}</span>
        </button>
        <h2 className="min-w-0 truncate text-sm font-semibold">{STATUS_LABEL[status]}</h2>
        <span data-testid={`column-count-${status}`} className="text-sm text-muted">
          {api.prefs.search || api.filterCount > 0 ? `${shown}/${total}` : `${total}`}
        </span>
        <button
          type="button"
          className="btn-ghost btn-slim ml-auto min-h-11 min-w-11 px-2"
          aria-expanded={menu}
          aria-label={`Column options for ${STATUS_LABEL[status]}`}
          onClick={() => setMenu((open) => !open)}
        >
          <span aria-hidden>⋯</span>
        </button>
      </div>
      {menu && (
        <label className="mt-2 block text-xs text-muted">
          WIP limit
          <input
            data-testid={`wip-input-${status}`}
            aria-label={`WIP limit for ${STATUS_LABEL[status]}`}
            inputMode="numeric"
            placeholder="No limit"
            className="mt-1 min-h-11 w-full px-2"
            value={limit === null ? "" : String(limit)}
            onChange={(event) => {
              const raw = event.target.value.trim();
              if (!raw) {
                api.updateWip(status, null);
                return;
              }
              if (/^\d+$/.test(raw)) api.updateWip(status, Number(raw));
            }}
          />
        </label>
      )}
      {over && (
        <p data-testid={`wip-badge-${status}`} className="badge badge-wip mt-2">
          <TriangleAlert aria-hidden className="size-3.5" /> Over WIP limit
        </p>
      )}
      {collapsed ? (
        <p className="mt-3 text-sm text-muted">{STATUS_LABEL[status]} is collapsed.</p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          <QuickAdd status={status} />
          {lanes.map((lane) => {
            const cards = api.columnTasks(status).filter((task) => lane.taskIds.includes(task.id));
            const laneCollapsed =
              api.board.collapsedLanes.includes(lane.id) && api.board.swimlane !== "none";
            return (
              <div key={lane.id}>
                {api.board.swimlane !== "none" && (
                  <button
                    type="button"
                    className="btn-ghost w-full justify-between px-2"
                    aria-expanded={!laneCollapsed}
                    onClick={() => api.collapseLane(lane.id)}
                  >
                    <span className="break-anywhere text-left">{lane.label}</span>
                    <span>{cards.length}</span>
                  </button>
                )}
                {!laneCollapsed && (
                  <LaneCell status={status} laneId={lane.id} laneLabel={lane.label} tasks={cards} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function QuickAdd({ status }: { status: Status }) {
  const api = useKanquill();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        className="btn-outline btn-slim w-full"
        data-testid={`quick-add-${status}`}
        onClick={() => setOpen(true)}
      >
        <Plus aria-hidden className="size-4" /> Add to {STATUS_LABEL[status]}
      </button>
    );
  }

  return (
    <form
      noValidate
      data-testid={`quick-add-form-${status}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim()) {
          setError("Title is required.");
          return;
        }
        setError(null);
        api.submitCreate({ title, status });
        setTitle("");
        setOpen(false);
      }}
    >
      <label className="text-xs text-muted" htmlFor={`quick-${status}`}>
        New task in {STATUS_LABEL[status]}
      </label>
      <input
        id={`quick-${status}`}
        data-testid={`quick-add-input-${status}`}
        className="mt-1 min-h-11 w-full px-2"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <button type="submit" className="btn-primary">
          Add
        </button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function laneDefaults(laneId: string, swimlane: string, status: Status): Partial<TaskInput> {
  const base: Partial<TaskInput> = { status };
  if (
    swimlane === "priority" &&
    (["urgent", "high", "medium", "low"] as const).includes(laneId as Priority)
  ) {
    return { ...base, priority: laneId as Priority };
  }
  if (swimlane === "assignee") {
    if (laneId === "unassigned") return { ...base, assignee: null };
    return { ...base, assignee: laneId as TaskInput["assignee"] };
  }
  if (swimlane === "tag" && laneId !== "no-tag") {
    return { ...base, tags: [laneId as NonNullable<TaskInput["tags"]>[number]] };
  }
  return base;
}

function LaneCell({
  status,
  laneId,
  laneLabel,
  tasks,
}: {
  status: Status;
  laneId: string;
  laneLabel: string;
  tasks: Task[];
}) {
  const api = useKanquill();
  const { setNodeRef, isOver } = useDroppable({ id: `cell:${status}:${laneId}` });
  return (
    <div
      ref={setNodeRef}
      data-testid={`cell-${status}-${laneId}`}
      className={cn("mt-2 flex min-h-16 flex-col gap-2 rounded-md p-1", isOver && "bg-surface")}
    >
      <SortableContext items={tasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
        {tasks.map((task) => (
          <TaskCard key={task.id} task={task} />
        ))}
      </SortableContext>
      {tasks.length === 0 && (
        <div className="rounded-md border border-dashed border-border p-3 text-sm text-muted">
          <p>
            {api.board.swimlane === "none"
              ? `No tasks in ${STATUS_LABEL[status]}.`
              : `No tasks in ${laneLabel}.`}
          </p>
          <button
            type="button"
            className="btn-ghost mt-2 px-2"
            onClick={() => api.openCreate(laneDefaults(laneId, api.board.swimlane, status))}
          >
            Add task
          </button>
        </div>
      )}
    </div>
  );
}

function TaskCard({ task }: { task: Task }) {
  const api = useKanquill();
  const { setNodeRef, transform, transition, listeners, isDragging } = useSortable({ id: task.id });
  const fields = api.prefs.cardFields;
  const detailed = api.prefs.density === "detailed";
  const blocked = isBlocked(task, api.tasks);
  const progress = subtaskProgress(task);
  const kind = dueKind(task, api.today);
  const Icon = PRIORITY_ICON[task.priority];
  const [menu, setMenu] = useState(false);

  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid={`task-${task.id}`}
      data-task-id={task.id}
      data-status={task.status}
      data-focus-item="true"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target === event.currentTarget) api.openTask(task.id);
      }}
      className={cn(
        "rounded-md border border-border bg-surface",
        detailed ? "p-3" : "p-2",
        isDragging && "opacity-70",
      )}
    >
      <div className="flex items-center gap-1">
        <label className="inline-flex min-h-11 min-w-11 items-center justify-center">
          <input
            type="checkbox"
            data-testid={`select-${task.id}`}
            aria-label={`Select ${task.id}`}
            checked={api.selected.includes(task.id)}
            onChange={() => api.anchorToggle(task.id)}
          />
        </label>
        <button
          type="button"
          className="btn-ghost min-h-11 min-w-11 px-2"
          data-testid={`drag-${task.id}`}
          aria-label={`Drag ${task.id}. Left or right arrow moves the column.`}
          {...listeners}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            event.stopPropagation();
            const index = STATUSES.indexOf(task.status);
            const next = STATUSES[index + (event.key === "ArrowRight" ? 1 : -1)];
            if (next) api.move(task.id, next, 9999);
          }}
        >
          <GripVertical aria-hidden className="size-4" />
        </button>
        {fields.id && <p className="min-w-0 truncate text-xs text-muted">{task.id}</p>}
        <div className="relative ml-auto">
          <button
            type="button"
            className="btn-ghost min-h-11 min-w-11 px-2"
            aria-haspopup="menu"
            aria-expanded={menu}
            data-testid={`task-menu-${task.id}`}
            aria-label={`⋯ Menu for ${task.id}`}
            onClick={() => setMenu((open) => !open)}
          >
            <span aria-hidden>⋯</span>
          </button>
          {menu && (
            <div
              role="menu"
              className="absolute right-0 z-20 w-56 rounded-md border border-border bg-surface p-2 shadow"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setMenu(false);
                }
              }}
            >
              <button
                type="button"
                role="menuitem"
                className="btn-ghost w-full justify-start"
                onClick={() => {
                  setMenu(false);
                  api.openTask(task.id);
                }}
              >
                Open
              </button>
              <button
                type="button"
                role="menuitem"
                className="btn-ghost w-full justify-start"
                data-testid={`duplicate-${task.id}`}
                onClick={() => {
                  setMenu(false);
                  api.duplicate(task.id);
                }}
              >
                Duplicate
              </button>
              <button
                type="button"
                role="menuitem"
                className="btn-ghost w-full justify-start"
                data-testid={`delete-${task.id}`}
                onClick={() => {
                  setMenu(false);
                  api.removeTasks([task.id]);
                }}
              >
                Delete
              </button>
              <label className="mt-1 block text-xs text-muted">
                Move to column
                <select
                  data-testid={`move-${task.id}`}
                  aria-label={`Move ${task.id} to column`}
                  className="mt-1 min-h-11 w-full px-2"
                  value={task.status}
                  onChange={(event) => api.move(task.id, event.target.value as Status, 9999)}
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABEL[status]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      </div>
      <button
        type="button"
        data-testid={`open-${task.id}`}
        className={cn(
          "mt-1 block w-full min-h-11 break-anywhere text-left font-medium leading-snug",
          detailed ? "" : "line-clamp-2",
        )}
        onClick={() => api.openTask(task.id)}
      >
        {task.title}
      </button>
      <div className="mt-1 flex flex-wrap gap-1">
        {fields.priority && (
          <span className={`badge badge-${task.priority}`}>
            <Icon aria-hidden className="size-3.5" /> {PRIORITY_LABEL[task.priority]}
          </span>
        )}
        {fields.blocked && blocked && (
          <span className="badge badge-danger" data-testid={`blocked-${task.id}`}>
            <Ban aria-hidden className="size-3.5" /> Blocked
          </span>
        )}
        {fields.due && task.dueDate && (
          <span
            className={cn(
              "badge",
              kind === "overdue" ? "badge-danger" : kind === "today" ? "badge-ok" : "badge-medium",
            )}
            data-testid={`due-${task.id}`}
          >
            {dueLabel(kind, task.dueDate)}
          </span>
        )}
        {fields.assignee && <span className="badge badge-low">{task.assignee ?? UNASSIGNED}</span>}
        {fields.effort && task.effort !== null && (
          <span className="badge badge-low">{task.effort} pts</span>
        )}
        {fields.tags &&
          task.tags.map((tag) => (
            <span
              key={tag}
              data-testid={`card-tags-${task.id}`}
              className="badge badge-medium break-anywhere"
            >
              {tag}
            </span>
          ))}
        {fields.subtasks && (
          <span className="badge badge-low" data-testid={`subtask-progress-${task.id}`}>
            {progress.label}
          </span>
        )}
      </div>
      {detailed && fields.subtasks && progress.total > 0 && (
        <div
          className="mt-2 h-2 rounded-full bg-surface-2"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.done}
          aria-label={`${task.id} subtasks`}
        >
          <div
            className="h-2 rounded-full bg-primary"
            style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
          />
        </div>
      )}
    </article>
  );
}
