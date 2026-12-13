import { useEffect, useRef, useState, type ReactNode } from "react";
import { Command } from "cmdk";
import { applyTemplate, TEMPLATES } from "@/lib/board/templates";
import { validateEffort, validateTitle } from "@/lib/board/filters";
import { validateViewName } from "@/lib/board/views";
import {
  ASSIGNEES,
  PRIORITIES,
  PRIORITY_LABEL,
  STATUSES,
  STATUS_LABEL,
  TAGS,
  VIEW_LABEL,
  type AssigneeName,
  type Priority,
  type Status,
  type TagName,
} from "@/lib/board/types";
import type { TaskInput } from "@/lib/board/ops";
import { DialogFrame } from "./dialog";
import { useKanquill } from "./store";

export function CreateDialog() {
  const api = useKanquill();
  const [epoch, setEpoch] = useState(0);
  const [seenOpen, setSeenOpen] = useState(api.createOpen);
  if (api.createOpen !== seenOpen) {
    setSeenOpen(api.createOpen);
    if (api.createOpen) setEpoch((value) => value + 1);
  }
  if (!api.createOpen) return null;
  return <CreateForm key={epoch} />;
}

function CreateForm() {
  const api = useKanquill();
  const defaults = api.createDefaults;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<Status>(defaults?.status ?? "backlog");
  const [priority, setPriority] = useState<Priority>(defaults?.priority ?? "medium");
  const [assignee, setAssignee] = useState<AssigneeName | "">(defaults?.assignee ?? "");
  const [tags, setTags] = useState<TagName[]>(defaults?.tags ?? []);
  const [dueDate, setDueDate] = useState(defaults?.dueDate ?? "");
  const [effortText, setEffortText] = useState("");
  const [subtasks, setSubtasks] = useState<{ id: string; title: string; done: boolean }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  function apply(id: string) {
    const template = TEMPLATES.find((item) => item.id === id);
    if (!template) return;
    const next = applyTemplate({ title, description, subtasks }, template);
    setDescription(next.description);
    setSubtasks(next.subtasks);
  }

  return (
    <DialogFrame
      title="Create task"
      testId="create-dialog"
      onClose={api.closeCreate}
      focusSelector="[data-testid='create-title']"
    >
      <form
        noValidate
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const titleError = validateTitle(title);
          if (titleError) {
            setError(titleError);
            titleRef.current?.focus();
            return;
          }
          const effort = validateEffort(effortText);
          if (!effort.ok) {
            setError(effort.error);
            return;
          }
          const input: TaskInput = {
            title: title.trim(),
            description,
            status,
            priority,
            assignee: assignee || null,
            tags,
            dueDate: dueDate || null,
            effort: effort.effort,
            subtasks: subtasks.map((item) => ({ title: item.title, done: item.done })),
          };
          const result = api.submitCreate(input);
          if (result) setError(result);
        }}
      >
        <div className="flex flex-wrap gap-2" role="group" aria-label="Templates">
          {TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              className="btn-outline"
              data-testid={`template-${template.id}`}
              onClick={() => apply(template.id)}
            >
              {template.name}
            </button>
          ))}
        </div>
        <label className="block text-sm font-semibold" htmlFor="create-title">
          Title
          <input
            id="create-title"
            ref={titleRef}
            data-testid="create-title"
            className="mt-1 min-h-11 w-full px-2"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="block text-sm font-semibold" htmlFor="create-description">
          Description
          <textarea
            id="create-description"
            data-testid="create-description"
            className="mt-1 min-h-28 w-full px-2 py-2"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">
            Status
            <select
              aria-label="Status"
              className="mt-1 min-h-11 w-full px-2"
              value={status}
              onChange={(event) => setStatus(event.target.value as Status)}
            >
              {STATUSES.map((item) => (
                <option key={item} value={item}>
                  {STATUS_LABEL[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Priority
            <select
              aria-label="Priority"
              className="mt-1 min-h-11 w-full px-2"
              value={priority}
              onChange={(event) => setPriority(event.target.value as Priority)}
            >
              {PRIORITIES.map((item) => (
                <option key={item} value={item}>
                  {PRIORITY_LABEL[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Assignee
            <select
              aria-label="Assignee"
              className="mt-1 min-h-11 w-full px-2"
              value={assignee}
              onChange={(event) => setAssignee(event.target.value as AssigneeName | "")}
            >
              <option value="">Unassigned</option>
              {ASSIGNEES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold" htmlFor="create-due">
            Due date
            <input
              id="create-due"
              type="date"
              className="mt-1 min-h-11 w-full px-2"
              value={dueDate ?? ""}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </label>
          <label className="text-sm font-semibold" htmlFor="create-effort">
            Effort
            <input
              id="create-effort"
              inputMode="numeric"
              className="mt-1 min-h-11 w-full px-2"
              value={effortText}
              onChange={(event) => setEffortText(event.target.value)}
            />
          </label>
        </div>
        <fieldset>
          <legend className="text-sm font-semibold">Tags</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {TAGS.map((tag) => (
              <label key={tag} className="inline-flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={tags.includes(tag)}
                  onChange={() =>
                    setTags((current) =>
                      current.includes(tag)
                        ? current.filter((item) => item !== tag)
                        : [...current, tag],
                    )
                  }
                />
                {tag}
              </label>
            ))}
          </div>
        </fieldset>
        {subtasks.length > 0 && (
          <ul className="text-sm text-muted">
            {subtasks.map((item) => (
              <li key={item.id}>{item.title}</li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary" data-testid="create-submit">
          Create task
        </button>
      </form>
    </DialogFrame>
  );
}

export function CommandPalette() {
  const api = useKanquill();
  if (!api.paletteOpen) return null;
  return (
    <DialogFrame
      title="Command palette"
      testId="command-palette"
      onClose={() => api.setPaletteOpen(false)}
      focusSelector="[data-palette-input='true']"
    >
      <Command label="Commands" className="flex flex-col gap-2">
        <Command.Input
          data-palette-input="true"
          placeholder="Search actions and tasks"
          className="min-h-11 w-full px-2"
          aria-label="Command search"
        />
        <Command.List className="max-h-palette overflow-y-auto">
          <Command.Empty className="px-2 py-3 text-sm text-muted">No matches.</Command.Empty>
          <Command.Group heading="Actions" className="flex flex-col">
            <PaletteItem
              value="Create task"
              onSelect={() => {
                api.setPaletteOpen(false);
                api.openCreate();
              }}
            >
              Create task
            </PaletteItem>
            {(["board", "list", "calendar", "insights"] as const).map((view) => (
              <PaletteItem
                key={view}
                value={`Switch to ${VIEW_LABEL[view]} view`}
                onSelect={() => {
                  api.setView(view);
                  api.setPaletteOpen(false);
                }}
              >
                Switch to {VIEW_LABEL[view]}
              </PaletteItem>
            ))}
            <PaletteItem
              value="Toggle theme"
              onSelect={() => {
                api.toggleTheme();
                api.setPaletteOpen(false);
              }}
            >
              Toggle theme
            </PaletteItem>
            <PaletteItem
              value="Open filters"
              onSelect={() => {
                api.setPaletteOpen(false);
                api.setFiltersOpen(true);
              }}
            >
              Open filters
            </PaletteItem>
            <PaletteItem
              value="Open shortcuts"
              onSelect={() => {
                api.setPaletteOpen(false);
                api.setShortcutsOpen(true);
              }}
            >
              Open shortcuts
            </PaletteItem>
            <PaletteItem
              value="Export JSON"
              onSelect={() => {
                api.exportJson();
                api.setPaletteOpen(false);
              }}
            >
              Export JSON
            </PaletteItem>
            <PaletteItem
              value="Export CSV"
              onSelect={() => {
                api.exportCsv();
                api.setPaletteOpen(false);
              }}
            >
              Export CSV
            </PaletteItem>
            <PaletteItem
              value="Import JSON"
              onSelect={() => {
                api.setPaletteOpen(false);
                api.setImportOpen(true);
              }}
            >
              Import JSON
            </PaletteItem>
            <PaletteItem
              value="Reset demo data"
              onSelect={() => {
                api.setPaletteOpen(false);
                api.askReset();
              }}
            >
              Reset demo data
            </PaletteItem>
          </Command.Group>
          <Command.Group heading="Saved views" className="mt-2 flex flex-col">
            {api.prefs.savedViews.map((view) => (
              <PaletteItem
                key={view.id}
                value={`Saved view ${view.name}`}
                onSelect={() => {
                  api.applySavedView(view.id);
                  api.setPaletteOpen(false);
                }}
              >
                Apply {view.name}
              </PaletteItem>
            ))}
          </Command.Group>
          <Command.Group heading="Tasks" className="mt-2 flex flex-col">
            {api.tasks.map((task) => (
              <PaletteItem
                key={task.id}
                value={`${task.id} ${task.title}`}
                onSelect={() => {
                  api.setPaletteOpen(false);
                  api.openTask(task.id);
                }}
              >
                {task.id} · {task.title}
              </PaletteItem>
            ))}
          </Command.Group>
        </Command.List>
      </Command>
    </DialogFrame>
  );
}

function PaletteItem({
  value,
  onSelect,
  children,
}: {
  value: string;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="min-h-11 cursor-pointer break-anywhere rounded-md px-2 py-2 aria-selected:bg-surface-2"
    >
      {children}
    </Command.Item>
  );
}

const SHORTCUTS: [string, string][] = [
  ["C", "New task"],
  ["/", "Focus search"],
  ["B", "Board view"],
  ["L", "List view"],
  ["G", "Calendar view"],
  ["I", "Insights view"],
  ["?", "This cheat sheet"],
  ["Esc", "Close the top layer, or clear selection"],
  ["Cmd/Ctrl+K", "Command palette"],
  ["Cmd/Ctrl+Z", "Undo the last board change"],
  ["Cmd/Ctrl+Shift+Z", "Redo"],
  ["X", "Toggle selection of the focused task"],
  ["Shift+Click", "Select a range in List view"],
  ["Arrow keys", "Move focus between cards and rows"],
  ["Left/Right on a drag handle", "Move that task to the previous or next column"],
];

export function ShortcutsDialog() {
  const api = useKanquill();
  if (!api.shortcutsOpen) return null;
  return (
    <DialogFrame
      title="Keyboard shortcuts"
      testId="shortcuts-dialog"
      onClose={() => api.setShortcutsOpen(false)}
    >
      <p className="text-sm text-muted">
        Single-key shortcuts are ignored while you are typing in an input, textarea, select, or
        editable field. Undo inside a text field undoes typing. Board undo applies only when focus
        is not in a text field. Every shortcut also has a visible button.
      </p>
      <table className="mt-3 w-full text-sm">
        <caption className="sr-only">Shortcut list</caption>
        <thead>
          <tr>
            <th className="p-2 text-left">Keys</th>
            <th className="p-2 text-left">Action</th>
          </tr>
        </thead>
        <tbody>
          {SHORTCUTS.map(([keys, action]) => (
            <tr key={keys} className="border-t border-border">
              <td className="p-2 font-semibold">{keys}</td>
              <td className="p-2">{action}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </DialogFrame>
  );
}

export function ImportDialog() {
  const api = useKanquill();
  if (!api.importOpen) return null;
  return (
    <DialogFrame
      title="Import JSON"
      testId="import-dialog"
      onClose={() => api.setImportOpen(false)}
    >
      <p className="text-sm text-muted">
        A valid file replaces the current board after you confirm. Invalid files leave the board
        untouched.
      </p>
      <label className="mt-3 block text-sm font-semibold" htmlFor="import-input">
        Board file
        <input
          id="import-input"
          data-testid="import-input"
          type="file"
          accept="application/json,.json"
          className="mt-1 block w-full"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            void file.text().then((text) => api.stageImport(text, file.size));
          }}
        />
      </label>
      {api.importState.error && (
        <p
          role="alert"
          data-testid="import-error"
          className="mt-3 text-sm font-semibold text-danger"
        >
          {api.importState.error}
        </p>
      )}
      {api.importState.board && (
        <div className="mt-3">
          <p className="text-sm">
            Ready to replace the board with {api.importState.count} tasks. This can be undone.
          </p>
          <button
            type="button"
            className="btn-danger mt-2"
            data-testid="import-replace"
            onClick={api.confirmImport}
          >
            Replace board
          </button>
        </div>
      )}
    </DialogFrame>
  );
}

export function ConfirmDialog() {
  const api = useKanquill();
  const confirm = api.confirm;
  const dismissRef = useRef(api.dismissConfirm);
  dismissRef.current = api.dismissConfirm;
  useEffect(() => {
    if (!confirm) return;
    document.querySelector<HTMLElement>("[data-testid='confirm-action']")?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      dismissRef.current();
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [confirm]);
  if (!confirm) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-overlay p-2 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        data-testid="confirm-dialog"
        className="w-full max-w-md rounded-lg border border-border bg-surface p-4"
      >
        <h2 id="confirm-title" className="font-display text-xl">
          {confirm.title}
        </h2>
        <p className="mt-2 text-sm">{confirm.body}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-danger"
            data-testid="confirm-action"
            onClick={confirm.onConfirm}
          >
            {confirm.confirmLabel}
          </button>
          <button type="button" className="btn-outline" onClick={api.dismissConfirm}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export function Toasts() {
  const api = useKanquill();
  return (
    <div className="pointer-events-none fixed top-3 left-1/2 z-[80] flex w-[min(100%-1.5rem,22rem)] -translate-x-1/2 flex-col gap-2">
      {api.toasts.map((toast) => (
        <Toast key={toast.id} id={toast.id} message={toast.message} undo={toast.undo} />
      ))}
    </div>
  );
}

function Toast({ id, message, undo }: { id: string; message: string; undo: boolean }) {
  const api = useKanquill();
  useEffect(() => {
    const timer = window.setTimeout(() => api.dismissToast(id), undo ? 6000 : 4000);
    return () => window.clearTimeout(timer);
  }, [api, id, undo]);
  return (
    <div
      data-testid="toast"
      role="status"
      className="pointer-events-auto flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2 shadow"
    >
      <span className="text-sm">{message}</span>
      {undo && (
        <button type="button" className="btn-outline" data-testid="toast-undo" onClick={api.undo}>
          Undo
        </button>
      )}
    </div>
  );
}

export function SavedViewsBar() {
  const api = useKanquill();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [rename, setRename] = useState("");

  return (
    <div className="flex flex-col gap-2">
      {api.prefs.savedViews.map((view) => (
        <button
          key={view.id}
          type="button"
          data-testid={`saved-view-${view.id}`}
          className={api.prefs.activeSavedViewId === view.id ? "btn-primary" : "btn-outline"}
          onClick={() => api.applySavedView(view.id)}
        >
          {view.name}
        </button>
      ))}
      {api.prefs.savedViewDirty && (
        <span data-testid="view-modified" className="badge badge-wip">
          View modified
        </span>
      )}
      {api.prefs.savedViewDirty && api.prefs.activeSavedViewId && (
        <button
          type="button"
          className="btn-ghost px-2"
          data-testid="reset-view"
          onClick={api.resetActiveView}
        >
          Reset view
        </button>
      )}
      {!api.prefs.savedViews.find((view) => view.id === api.prefs.activeSavedViewId)?.builtin &&
        api.prefs.activeSavedViewId && (
          <button type="button" className="btn-ghost px-2" onClick={() => api.updateCurrentView()}>
            Update view
          </button>
        )}
      <form
        className="flex flex-wrap items-center gap-2"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const problem = validateViewName(name);
          if (problem) {
            setError(problem);
            return;
          }
          const result = api.saveCurrentView(name);
          if (result) {
            setError(result);
            return;
          }
          setName("");
          setError(null);
        }}
      >
        <label className="sr-only" htmlFor="save-view-name">
          Saved view name
        </label>
        <input
          id="save-view-name"
          data-testid="save-view-name"
          className="min-h-11 px-2"
          placeholder="Name this view"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="btn-outline" data-testid="save-view-submit">
          Save view
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {api.prefs.savedViews
        .filter((view) => !view.builtin)
        .map((view) => (
          <span key={`manage-${view.id}`} className="inline-flex items-center gap-1">
            {renameId === view.id ? (
              <form
                className="inline-flex gap-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  const result = api.renameView(view.id, rename);
                  if (!result) setRenameId(null);
                  else setError(result);
                }}
              >
                <input
                  aria-label={`Rename ${view.name}`}
                  className="min-h-11 px-2"
                  value={rename}
                  onChange={(event) => setRename(event.target.value)}
                />
                <button type="submit" className="btn-outline">
                  Rename
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="btn-ghost px-2"
                onClick={() => {
                  setRenameId(view.id);
                  setRename(view.name);
                }}
              >
                Rename {view.name}
              </button>
            )}
            <button
              type="button"
              className="btn-ghost px-2"
              onClick={() => api.removeView(view.id)}
            >
              Delete {view.name}
            </button>
          </span>
        ))}
    </div>
  );
}
