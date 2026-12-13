import { useEffect, useRef, useState, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import {
  ASSIGNEES,
  DUE_FILTERS,
  PRIORITIES,
  PRIORITY_LABEL,
  STATUSES,
  STATUS_LABEL,
  SWIMLANES,
  SWIMLANE_LABEL,
  TAGS,
  VIEW_LABEL,
  VIEWS,
  type AssigneeName,
  type DueFilter,
  type Priority,
  type Status,
  type Swimlane,
  type TagName,
  type ViewId,
} from "@/lib/board/types";
import { DialogFrame } from "./dialog";
import { SavedViewsBar } from "./overlays";
import { useKanquill } from "./store";

const DUE_LABEL: Record<DueFilter, string> = {
  overdue: "Overdue",
  today: "Due today",
  soon: "Due soon",
  none: "No due date",
};

const FIELD_LABEL = {
  tags: "Tags",
  due: "Due date",
  assignee: "Assignee",
  subtasks: "Subtask progress",
  effort: "Effort",
  priority: "Priority",
  blocked: "Blocked indicator",
  id: "Task ID",
} as const;

function OverflowMenu({
  label,
  testId,
  children,
}: {
  label: ReactNode;
  testId: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className="btn-outline btn-slim min-h-11 min-w-11"
        data-testid={testId}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-1 flex w-52 flex-col rounded-md border border-border bg-surface p-1 shadow"
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function useMobileLayout() {
  const [mobile, setMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const apply = () => setMobile(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  return mobile;
}

function ThemeToggle() {
  const api = useKanquill();
  return (
    <button
      type="button"
      className="btn-outline btn-slim min-h-11 min-w-11"
      data-testid="theme-toggle"
      aria-label={api.prefs.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      onClick={api.toggleTheme}
    >
      {api.prefs.theme === "dark" ? (
        <Sun aria-hidden className="size-4" />
      ) : (
        <Moon aria-hidden className="size-4" />
      )}
      <span className="sr-only">{api.prefs.theme === "dark" ? "Light" : "Dark"}</span>
    </button>
  );
}

function NewTaskButton() {
  const api = useKanquill();
  return (
    <button
      type="button"
      className="btn-primary btn-slim min-h-11 shrink-0"
      data-testid="new-task-button"
      onClick={() => api.openCreate()}
    >
      + New task
    </button>
  );
}

function ViewSwitcher({ compact = false }: { compact?: boolean }) {
  const api = useKanquill();
  return (
    <div
      className={`view-switcher flex gap-1 overflow-x-auto ${compact ? "min-w-0 w-full flex-1" : "w-full min-[1280px]:w-auto"}`}
      role="group"
      aria-label="Views"
    >
      {VIEWS.map((view) => (
        <button
          key={view}
          type="button"
          aria-pressed={api.prefs.view === view}
          data-testid={`view-${view}`}
          className={`btn-slim min-h-11 shrink-0 ${api.prefs.view === view ? "btn-primary" : "btn-outline"}`}
          onClick={() => api.setView(view as ViewId)}
        >
          {VIEW_LABEL[view]}
        </button>
      ))}
    </div>
  );
}

function FilterButton() {
  const api = useKanquill();
  return (
    <button
      type="button"
      className="btn-outline btn-slim min-h-11 shrink-0"
      data-testid="filter-button"
      onClick={() => api.setFiltersOpen(true)}
    >
      Filters{api.filterCount > 0 ? ` (${api.filterCount})` : ""}
    </button>
  );
}

function UtilityItems() {
  const api = useKanquill();
  return (
    <>
      <button
        type="button"
        role="menuitem"
        className="btn-ghost w-full justify-start"
        data-testid="undo-button"
        disabled={!api.canUndo}
        onClick={api.undo}
      >
        Undo
      </button>
      <button
        type="button"
        role="menuitem"
        className="btn-ghost w-full justify-start"
        data-testid="redo-button"
        disabled={!api.canRedo}
        onClick={api.redo}
      >
        Redo
      </button>
      <button
        type="button"
        role="menuitem"
        className="btn-ghost w-full justify-start"
        data-testid="command-palette-button"
        onClick={() => api.setPaletteOpen(true)}
      >
        Commands
      </button>
      <button
        type="button"
        role="menuitem"
        className="btn-ghost w-full justify-start"
        data-testid="shortcuts-button"
        onClick={() => api.setShortcutsOpen(true)}
      >
        Shortcuts
      </button>
      <button
        type="button"
        role="menuitem"
        className="btn-ghost w-full justify-start"
        data-testid="display-button"
        onClick={() => api.setDisplayOpen(true)}
      >
        Display
      </button>
    </>
  );
}

function DataItems() {
  const api = useKanquill();
  return (
    <>
      <button
        type="button"
        role="menuitem"
        className="btn-ghost w-full justify-start"
        data-testid="export-json"
        onClick={api.exportJson}
      >
        Export JSON
      </button>
      <button
        type="button"
        role="menuitem"
        className="btn-ghost w-full justify-start"
        data-testid="export-csv"
        onClick={api.exportCsv}
      >
        Export CSV
      </button>
      <button
        type="button"
        role="menuitem"
        className="btn-ghost w-full justify-start"
        data-testid="import-json"
        onClick={() => api.setImportOpen(true)}
      >
        Import JSON
      </button>
      <button
        type="button"
        role="menuitem"
        className="btn-ghost w-full justify-start"
        data-testid="reset-demo"
        onClick={api.askReset}
      >
        Reset demo data
      </button>
    </>
  );
}

function SearchField() {
  const api = useKanquill();
  return (
    <label
      className="search-field min-w-[12.5rem] w-full min-[1280px]:w-auto min-[1280px]:flex-1"
      htmlFor="board-search"
    >
      <span className="sr-only">Search tasks</span>
      <input
        id="board-search"
        data-testid="search-input"
        className="min-h-11 w-full px-3 min-[1280px]:h-9 min-[1280px]:min-h-9"
        placeholder="Search tasks"
        value={api.prefs.search}
        onChange={(event) => api.setSearch(event.target.value)}
      />
    </label>
  );
}

export function Header() {
  const mobile = useMobileLayout();
  return (
    <>
      <p
        role="region"
        aria-label="Portfolio notice"
        data-testid="portfolio-banner"
        className="bg-surface-2 px-3 py-1 text-center text-xs text-muted"
      >
        Portfolio concept · fictional sample data · saved locally in your browser
      </p>
      <header
        data-testid="app-header"
        className="sticky top-0 z-30 border-b border-border bg-surface"
      >
        <a className="skip-link" href="#main">
          Skip to tasks
        </a>
        {mobile ? (
          <div className="flex items-center gap-2 px-3 py-1.5">
            <h1 className="font-display text-xl leading-none">Kanquill</h1>
            <div className="ml-auto flex items-center gap-2">
              <NewTaskButton />
              <ThemeToggle />
              <OverflowMenu
                label={
                  <>
                    <span aria-hidden>⋯</span>
                    <span className="sr-only">Utility</span>
                  </>
                }
                testId="utility-menu"
              >
                <UtilityItems />
                <DataItems />
              </OverflowMenu>
            </div>
          </div>
        ) : (
          <div className="desktop-toolbar flex flex-wrap items-center gap-2 px-3 py-2 min-[1280px]:h-16 min-[1280px]:flex-nowrap min-[1280px]:py-0">
            <h1 className="font-display text-xl leading-none">Kanquill</h1>
            <SearchField />
            <ViewSwitcher />
            <ThemeToggle />
            <NewTaskButton />
            <FilterButton />
            <OverflowMenu
              label={
                <>
                  <span aria-hidden>⋯</span>
                  <span className="sr-only">Utility</span>
                </>
              }
              testId="utility-menu"
            >
              <UtilityItems />
            </OverflowMenu>
            <OverflowMenu
              label={
                <>
                  <span aria-hidden>⋯</span> Data
                </>
              }
              testId="data-menu"
            >
              <DataItems />
            </OverflowMenu>
          </div>
        )}
      </header>
      {mobile && (
        <nav aria-label="Board tools" className="border-b border-border px-3 py-2">
          <SearchField />
          <div className="mt-2 flex min-w-0 items-center gap-2">
            <ViewSwitcher compact />
            <FilterButton />
          </div>
        </nav>
      )}
    </>
  );
}

export function FilterChips() {
  const api = useKanquill();
  if (api.filtersOpen) return null;
  const active = api.prefs.savedViews.find((view) => view.id === api.prefs.activeSavedViewId);
  const showView = Boolean(active && active.id !== "all");
  if (!showView && api.filterCount === 0 && !api.prefs.savedViewDirty) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-3 py-1">
      {showView && active && (
        <button
          type="button"
          className="btn-outline btn-slim min-h-11"
          data-testid={`saved-view-${active.id}`}
          onClick={() => api.applySavedView(active.id)}
        >
          {active.name}
        </button>
      )}
      {api.prefs.savedViewDirty && (
        <span data-testid="view-modified" className="badge badge-wip">
          View modified
        </span>
      )}
      {api.filterCount > 0 && (
        <button
          type="button"
          className="btn-ghost min-h-11 px-2"
          data-testid="clear-filters"
          onClick={api.clearFilters}
        >
          Clear filters
        </button>
      )}
    </div>
  );
}

export function FilterPanel() {
  const api = useKanquill();
  if (!api.filtersOpen) return null;
  return (
    <DialogFrame title="Filters" testId="filter-panel" onClose={() => api.setFiltersOpen(false)}>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Swimlane
          <select
            data-testid="swimlane-select"
            aria-label="Swimlane"
            className="mt-1 min-h-11 w-full px-2"
            value={api.board.swimlane}
            onChange={(event) => api.changeSwimlane(event.target.value as Swimlane)}
          >
            {SWIMLANES.map((lane) => (
              <option key={lane} value={lane}>
                {SWIMLANE_LABEL[lane]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold">
          My assignee
          <select
            data-testid="my-assignee"
            aria-label="My assignee"
            className="mt-1 min-h-11 w-full px-2"
            value={api.prefs.myAssignee}
            onChange={(event) => api.setMyAssignee(event.target.value as AssigneeName)}
          >
            {ASSIGNEES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <SavedViewsBar />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <CheckGroup
          legend="Priority"
          options={PRIORITIES.map((value) => ({ value, label: PRIORITY_LABEL[value] }))}
          selected={api.prefs.filters.priorities}
          onToggle={(value) => api.toggleFilterValue("priorities", value)}
        />
        <CheckGroup
          legend="Assignee"
          options={[
            ...ASSIGNEES.map((value) => ({ value, label: value })),
            { value: "Unassigned", label: "Unassigned" },
          ]}
          selected={api.prefs.filters.assignees}
          onToggle={(value) => api.toggleFilterValue("assignees", value)}
        />
        <CheckGroup
          legend="Tag"
          options={TAGS.map((value) => ({ value, label: value }))}
          selected={api.prefs.filters.tags}
          onToggle={(value) => api.toggleFilterValue("tags", value)}
        />
        <CheckGroup
          legend="Status"
          options={STATUSES.map((value) => ({ value, label: STATUS_LABEL[value] }))}
          selected={api.prefs.filters.statuses}
          onToggle={(value) => api.toggleFilterValue("statuses", value)}
        />
        <CheckGroup
          legend="Due state"
          options={DUE_FILTERS.map((value) => ({ value, label: DUE_LABEL[value] }))}
          selected={api.prefs.filters.due}
          onToggle={(value) => api.toggleFilterValue("due", value)}
        />
        <label className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={api.prefs.filters.blocked} onChange={api.toggleBlocked} />
          Blocked
        </label>
      </div>
    </DialogFrame>
  );
}

function CheckGroup({
  legend,
  options,
  selected,
  onToggle,
}: {
  legend: string;
  options: { value: string; label: string }[];
  selected: readonly string[];
  onToggle: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">{legend}</legend>
      <div className="mt-1 flex flex-col">
        {options.map((option) => (
          <label key={option.value} className="inline-flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={selected.includes(option.value)}
              onChange={() => onToggle(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function DisplayPanel() {
  const api = useKanquill();
  if (!api.displayOpen) return null;
  return (
    <DialogFrame title="Display" testId="display-panel" onClose={() => api.setDisplayOpen(false)}>
      <fieldset>
        <legend className="text-sm font-semibold">Density</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="density-compact"
            className={api.prefs.density === "compact" ? "btn-primary" : "btn-outline"}
            aria-pressed={api.prefs.density === "compact"}
            onClick={() => api.setDensity("compact")}
          >
            Compact
          </button>
          <button
            type="button"
            data-testid="density-detailed"
            className={api.prefs.density === "detailed" ? "btn-primary" : "btn-outline"}
            aria-pressed={api.prefs.density === "detailed"}
            onClick={() => api.setDensity("detailed")}
          >
            Detailed
          </button>
        </div>
      </fieldset>
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">Card fields</legend>
        <div className="mt-1 flex flex-col">
          {(Object.keys(FIELD_LABEL) as (keyof typeof FIELD_LABEL)[]).map((field) => (
            <label key={field} className="inline-flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                data-testid={`field-${field}`}
                checked={api.prefs.cardFields[field]}
                onChange={() => api.toggleCardField(field)}
              />
              {FIELD_LABEL[field]}
            </label>
          ))}
        </div>
      </fieldset>
    </DialogFrame>
  );
}

export function BulkBar() {
  const api = useKanquill();
  if (api.selected.length === 0) return null;
  return (
    <div
      data-testid="bulk-bar"
      className="sticky bottom-0 z-30 flex flex-wrap items-center gap-2 border-t border-border bg-surface px-3 py-2"
    >
      <p className="text-sm font-semibold">{api.selected.length} selected</p>
      <button
        type="button"
        className="btn-outline"
        data-testid="select-all-visible"
        onClick={api.selectAllVisible}
      >
        Select all visible ({api.visible.length} matching filters)
      </button>
      <label className="text-sm">
        Status
        <select
          data-testid="bulk-status"
          aria-label="Bulk status"
          className="ml-2 min-h-11 px-2"
          defaultValue=""
          onChange={(event) => {
            const status = event.target.value as Status;
            if (!status) return;
            api.bulk({ status });
            event.target.value = "";
          }}
        >
          <option value="">Move to…</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABEL[status]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Priority
        <select
          data-testid="bulk-priority"
          aria-label="Bulk priority"
          className="ml-2 min-h-11 px-2"
          defaultValue=""
          onChange={(event) => {
            const priority = event.target.value as Priority;
            if (!priority) return;
            api.bulk({ priority });
            event.target.value = "";
          }}
        >
          <option value="">Set priority…</option>
          {PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {PRIORITY_LABEL[priority]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Assignee
        <select
          data-testid="bulk-assignee"
          aria-label="Bulk assignee"
          className="ml-2 min-h-11 px-2"
          defaultValue=""
          onChange={(event) => {
            const value = event.target.value;
            if (!value) return;
            api.bulk({ assignee: value === "Unassigned" ? null : (value as AssigneeName) });
            event.target.value = "";
          }}
        >
          <option value="">Assign…</option>
          <option value="Unassigned">Unassigned</option>
          {ASSIGNEES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Add tag
        <select
          data-testid="bulk-add-tag"
          aria-label="Bulk add tag"
          className="ml-2 min-h-11 px-2"
          defaultValue=""
          onChange={(event) => {
            const tag = event.target.value as TagName;
            if (!tag) return;
            api.bulk({ addTag: tag });
            event.target.value = "";
          }}
        >
          <option value="">Add tag…</option>
          {TAGS.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Remove tag
        <select
          data-testid="bulk-remove-tag"
          aria-label="Bulk remove tag"
          className="ml-2 min-h-11 px-2"
          defaultValue=""
          onChange={(event) => {
            const tag = event.target.value as TagName;
            if (!tag) return;
            api.bulk({ removeTag: tag });
            event.target.value = "";
          }}
        >
          <option value="">Remove tag…</option>
          {TAGS.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn-danger"
        data-testid="bulk-delete"
        onClick={() => api.removeTasks(api.selected)}
      >
        Delete
      </button>
      <button
        type="button"
        className="btn-ghost"
        data-testid="bulk-clear"
        onClick={api.clearSelection}
      >
        Clear
      </button>
    </div>
  );
}

export function Notice() {
  const api = useKanquill();
  if (!api.notice) return null;
  return (
    <div
      data-testid="notice"
      className="flex items-center justify-between gap-3 bg-surface-2 px-3 py-2 text-sm"
    >
      <p>{api.notice}</p>
      <button type="button" className="btn-outline" onClick={api.dismissNotice}>
        Dismiss
      </button>
    </div>
  );
}

export function Footer() {
  return (
    <footer
      data-testid="portfolio-footer"
      className="border-t border-border px-3 py-4 text-sm text-muted"
    >
      <p>Portfolio concept · fictional sample data · saved locally in your browser</p>
      <p data-testid="credit" className="mt-1 font-semibold text-fg">
        Built by Zigh Ghaykub
      </p>
      <p className="mt-1 flex flex-wrap gap-3">
        <a
          className="inline-flex min-h-11 min-w-11 items-center text-link underline"
          href="https://zighresume.com"
        >
          Resume
        </a>
        <a
          className="inline-flex min-h-11 min-w-11 items-center text-link underline"
          href="mailto:zghaykub@gmail.com"
        >
          Contact
        </a>
      </p>
    </footer>
  );
}

export function LiveAnnouncer() {
  const api = useKanquill();
  const [message, setMessage] = useState("");
  useEffect(() => {
    setMessage(api.announce);
  }, [api.announce]);
  return (
    <div className="sr-only" aria-live="polite">
      {message}
    </div>
  );
}
