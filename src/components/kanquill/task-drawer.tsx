import { useEffect, useRef, useState } from "react";
import { dependencyError, tasksBlockedBy } from "@/lib/board/cycles";
import {
  subtaskProgress,
  validateComment,
  validateEffort,
  validateTitle,
} from "@/lib/board/filters";
import { draftFromTask, type TaskDraft } from "@/lib/board/ops";
import {
  ASSIGNEES,
  PRIORITIES,
  PRIORITY_LABEL,
  STATUSES,
  STATUS_LABEL,
  TAGS,
  type Priority,
  type Status,
  type TagName,
  type Task,
} from "@/lib/board/types";
import { MarkdownView } from "./markdown-view";
import { useKanquill } from "./store";

export function TaskDrawer() {
  const api = useKanquill();
  const task = api.tasks.find((item) => item.id === api.openTaskId) ?? null;
  if (!task) return null;
  return <DrawerBody key={task.id} task={task} />;
}

function DrawerBody({ task }: { task: Task }) {
  const api = useKanquill();
  const [draft, setDraft] = useState<TaskDraft>(() => draftFromTask(task));
  const [effortText, setEffortText] = useState(task.effort === null ? "" : String(task.effort));
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [comment, setComment] = useState("");
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const subtaskRef = useRef<HTMLInputElement>(null);
  const effortRef = useRef<HTMLInputElement>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(api.requestCloseTask);
  closeRef.current = api.requestCloseTask;

  useEffect(() => {
    const root = panelRef.current;
    if (!root) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () =>
      [...root.querySelectorAll<HTMLElement>("button, input, textarea, select, a[href]")].filter(
        (element) => !element.hasAttribute("disabled"),
      );
    const title = root.querySelector<HTMLElement>("[data-testid='drawer-title']");
    (title ?? focusable()[0])?.focus();
    function onKey(event: KeyboardEvent) {
      if (!root) return;
      const dialogs = [...document.querySelectorAll("[role='dialog']")];
      if (dialogs[dialogs.length - 1] !== root) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      previous?.focus();
      api.saveRef.current = null;
      api.dirtyRef.current = false;
    };
    // Mount-only focus trap. api refs are stable objects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dirty =
    JSON.stringify({ ...draft, effortText }) !==
    JSON.stringify({
      ...draftFromTask(task),
      effortText: task.effort === null ? "" : String(task.effort),
    });
  api.dirtyRef.current = dirty;

  function save(): boolean {
    const titleError = validateTitle(draft.title);
    if (titleError) {
      setError(titleError);
      titleRef.current?.focus();
      return false;
    }
    if (draft.subtasks.some((item) => !item.title.trim())) {
      setError("Each subtask needs a title.");
      return false;
    }
    const effort = validateEffort(effortText);
    if (!effort.ok) {
      setError(effort.error);
      effortRef.current?.focus();
      return false;
    }
    const cycle = dependencyError(api.tasks, task.id, draft.blockedBy);
    if (cycle) {
      setError(cycle);
      return false;
    }
    const nextDraft = {
      ...draft,
      title: draft.title.trim(),
      effort: effort.effort,
      subtasks: draft.subtasks.map((item) => ({ ...item, title: item.title.trim() })),
    };
    const result = api.saveDraft(task.id, nextDraft);
    if (result) {
      setError(result);
      return false;
    }
    setDraft(nextDraft);
    setEffortText(effort.effort === null ? "" : String(effort.effort));
    setError(null);
    api.dirtyRef.current = false;
    setSavedNote(true);
    window.setTimeout(() => setSavedNote(false), 1600);
    return true;
  }

  const subtaskLock = useRef(false);
  function addSubtaskFromInput() {
    const title = subtaskTitle.trim();
    if (!title) {
      setError("Each subtask needs a title.");
      subtaskRef.current?.focus();
      return;
    }
    if (subtaskLock.current) return;
    subtaskLock.current = true;
    setDraft({
      ...draft,
      subtasks: [
        ...draft.subtasks,
        {
          id: `st-${task.id}-${draft.subtasks.length + 1}-${Date.now()}`,
          title,
          done: false,
        },
      ],
    });
    setSubtaskTitle("");
    setError(null);
    queueMicrotask(() => {
      subtaskLock.current = false;
    });
  }

  api.saveRef.current = save;

  const progress = subtaskProgress({ subtasks: draft.subtasks });
  const blocking = tasksBlockedBy(task.id, api.tasks);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-overlay">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-heading"
        data-testid="drawer"
        className="flex h-full w-full max-w-xl flex-col bg-surface shadow-lg"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm text-muted" data-testid="drawer-id">
              {task.id}
            </p>
            <h2 id="drawer-heading" className="font-display text-xl">
              Task details
            </h2>
          </div>
          <button type="button" className="btn-outline" onClick={api.requestCloseTask}>
            Close
          </button>
        </div>
        {api.guard && (
          <div className="border-b border-border bg-surface-2 px-4 py-3">
            <p className="text-sm font-semibold">You have unsaved changes.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  if (!save()) return;
                  if (api.guard?.type === "open" && api.guard.id) api.forceOpenTask(api.guard.id);
                  else api.forceCloseTask();
                }}
              >
                Save
              </button>
              <button
                type="button"
                className="btn-danger"
                data-testid="confirm-discard"
                onClick={() => {
                  if (api.guard?.type === "open" && api.guard.id) api.forceOpenTask(api.guard.id);
                  else api.forceCloseTask();
                }}
              >
                Discard
              </button>
              <button type="button" className="btn-outline" onClick={api.clearGuard}>
                Keep editing
              </button>
            </div>
          </div>
        )}
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (document.activeElement === subtaskRef.current) {
              addSubtaskFromInput();
              return;
            }
            save();
          }}
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
            <label className="block text-sm font-semibold" htmlFor="drawer-title">
              Title
              <input
                id="drawer-title"
                ref={titleRef}
                data-testid="drawer-title"
                className="mt-1 min-h-11 w-full px-2"
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              />
            </label>
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-semibold" htmlFor="drawer-description">
                  Description
                </label>
                <button
                  type="button"
                  className="btn-ghost px-2"
                  onClick={() => setPreview((value) => !value)}
                >
                  {preview ? "Edit markdown" : "Preview markdown"}
                </button>
              </div>
              {preview ? (
                <div className="mt-1 rounded-md border border-border p-3">
                  <MarkdownView source={draft.description} />
                </div>
              ) : (
                <textarea
                  id="drawer-description"
                  data-testid="drawer-description"
                  className="mt-1 min-h-32 w-full px-2 py-2"
                  value={draft.description}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                />
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold">
                Status
                <select
                  aria-label="Status"
                  className="mt-1 min-h-11 w-full px-2"
                  value={draft.status}
                  onChange={(event) => setDraft({ ...draft, status: event.target.value as Status })}
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABEL[status]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Priority
                <select
                  aria-label="Priority"
                  className="mt-1 min-h-11 w-full px-2"
                  value={draft.priority}
                  onChange={(event) =>
                    setDraft({ ...draft, priority: event.target.value as Priority })
                  }
                >
                  {PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {PRIORITY_LABEL[priority]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Assignee
                <select
                  aria-label="Assignee"
                  className="mt-1 min-h-11 w-full px-2"
                  value={draft.assignee ?? ""}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      assignee: event.target.value
                        ? (event.target.value as TaskDraft["assignee"])
                        : null,
                    })
                  }
                >
                  <option value="">Unassigned</option>
                  {ASSIGNEES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold" htmlFor="drawer-due">
                Due date
                <input
                  id="drawer-due"
                  type="date"
                  className="mt-1 min-h-11 w-full px-2"
                  value={draft.dueDate ?? ""}
                  onChange={(event) => setDraft({ ...draft, dueDate: event.target.value || null })}
                />
              </label>
              <label className="text-sm font-semibold" htmlFor="drawer-effort">
                Effort
                <input
                  id="drawer-effort"
                  ref={effortRef}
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
                      checked={draft.tags.includes(tag)}
                      onChange={() => {
                        const tags = draft.tags.includes(tag)
                          ? draft.tags.filter((item) => item !== tag)
                          : [...draft.tags, tag];
                        setDraft({ ...draft, tags: tags as TagName[] });
                      }}
                    />
                    {tag}
                  </label>
                ))}
              </div>
            </fieldset>
            <section>
              <h3 className="text-sm font-semibold">Subtasks</h3>
              <p className="text-sm text-muted">{progress.label}</p>
              {progress.total > 0 && (
                <div
                  className="mt-1 h-2 rounded-full bg-surface-2"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={progress.total}
                  aria-valuenow={progress.done}
                  aria-label="Subtask progress"
                >
                  <div
                    className="h-2 rounded-full bg-primary"
                    style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                  />
                </div>
              )}
              <ul className="mt-2 space-y-2">
                {draft.subtasks.map((item, index) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex min-h-11 min-w-11 items-center">
                      <input
                        type="checkbox"
                        aria-label={`Complete ${item.title}`}
                        checked={item.done}
                        onChange={() => {
                          const subtasks = draft.subtasks.map((subtask) =>
                            subtask.id === item.id ? { ...subtask, done: !subtask.done } : subtask,
                          );
                          setDraft({ ...draft, subtasks });
                        }}
                      />
                    </label>
                    <input
                      aria-label={`Subtask ${index + 1}`}
                      className="min-h-11 min-w-0 flex-1 px-2"
                      value={item.title}
                      onChange={(event) => {
                        const subtasks = draft.subtasks.map((subtask) =>
                          subtask.id === item.id
                            ? { ...subtask, title: event.target.value }
                            : subtask,
                        );
                        setDraft({ ...draft, subtasks });
                      }}
                    />
                    <button
                      type="button"
                      className="btn-ghost px-2"
                      aria-label={`Move subtask ${index + 1} up`}
                      disabled={index === 0}
                      onClick={() => {
                        const subtasks = [...draft.subtasks];
                        const [moved] = subtasks.splice(index, 1);
                        if (!moved) return;
                        subtasks.splice(index - 1, 0, moved);
                        setDraft({ ...draft, subtasks });
                      }}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2"
                      aria-label={`Move subtask ${index + 1} down`}
                      disabled={index === draft.subtasks.length - 1}
                      onClick={() => {
                        const subtasks = [...draft.subtasks];
                        const [moved] = subtasks.splice(index, 1);
                        if (!moved) return;
                        subtasks.splice(index + 1, 0, moved);
                        setDraft({ ...draft, subtasks });
                      }}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2"
                      aria-label={`Remove subtask ${index + 1}`}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          subtasks: draft.subtasks.filter((subtask) => subtask.id !== item.id),
                        })
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  ref={subtaskRef}
                  data-testid="subtask-input"
                  aria-label="New subtask"
                  className="min-h-11 min-w-0 flex-1 px-2"
                  value={subtaskTitle}
                  onChange={(event) => setSubtaskTitle(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    addSubtaskFromInput();
                  }}
                />
                <button
                  type="button"
                  className="btn-outline"
                  data-testid="subtask-add"
                  onClick={() => addSubtaskFromInput()}
                >
                  Add subtask
                </button>
              </div>
            </section>
            <fieldset>
              <legend className="text-sm font-semibold">Blocked by</legend>
              <div className="mt-1 flex max-h-64 flex-col gap-1 overflow-y-auto pr-1">
                {api.tasks
                  .filter((item) => item.id !== task.id)
                  .map((item) => (
                    <label key={item.id} className="flex min-h-11 items-start gap-2 py-2 leading-6">
                      <input
                        type="checkbox"
                        className="mt-1 shrink-0"
                        data-testid={`blocker-option-${item.id}`}
                        checked={draft.blockedBy.includes(item.id)}
                        onChange={() => {
                          const blockedBy = draft.blockedBy.includes(item.id)
                            ? draft.blockedBy.filter((id) => id !== item.id)
                            : [...draft.blockedBy, item.id];
                          const cycle = dependencyError(api.tasks, task.id, blockedBy);
                          setError(cycle);
                          if (cycle) return;
                          setDraft({ ...draft, blockedBy });
                        }}
                      />
                      <span className="break-anywhere">
                        {item.id} · {item.title}
                      </span>
                    </label>
                  ))}
              </div>
            </fieldset>
            {error && (
              <p
                role="alert"
                data-testid="blocker-error"
                className="text-sm font-semibold text-danger"
              >
                {error}
              </p>
            )}
            <section>
              <h3 className="text-sm font-semibold">This task is blocking</h3>
              {blocking.length === 0 ? (
                <p className="text-sm text-muted">Nothing is waiting on this task.</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {blocking.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="btn-ghost justify-start px-2"
                        onClick={() => api.openTask(item.id)}
                      >
                        {item.id} · {item.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <h3 className="text-sm font-semibold">Comments</h3>
              <ul className="mt-1 space-y-2">
                {task.comments.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-md border border-border p-2 text-sm break-anywhere"
                  >
                    {item.body}
                  </li>
                ))}
              </ul>
              <label className="mt-2 block text-sm" htmlFor="drawer-comment">
                Add a comment
                <textarea
                  id="drawer-comment"
                  className="mt-1 min-h-20 w-full px-2 py-2"
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                />
              </label>
              {commentError && (
                <p role="alert" className="text-sm text-danger">
                  {commentError}
                </p>
              )}
              <button
                type="button"
                className="btn-outline mt-2"
                onClick={() => {
                  const problem = validateComment(comment);
                  if (problem) {
                    setCommentError(problem);
                    return;
                  }
                  const result = api.comment(task.id, comment);
                  if (result) {
                    setCommentError(result);
                    return;
                  }
                  setComment("");
                  setCommentError(null);
                }}
              >
                Add comment
              </button>
            </section>
            <section>
              <h3 className="text-sm font-semibold">Activity</h3>
              <ul className="mt-1 space-y-1 text-sm text-muted">
                {task.activity
                  .slice()
                  .reverse()
                  .map((item) => (
                    <li key={item.id} className="break-anywhere">
                      {item.message}
                    </li>
                  ))}
              </ul>
            </section>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border px-4 py-2">
            <button type="submit" className="btn-primary" data-testid="drawer-save">
              Save
            </button>
            {savedNote && (
              <span data-testid="drawer-saved" role="status" className="text-sm font-semibold">
                Saved
              </span>
            )}
            <button
              type="button"
              className="btn-outline"
              data-testid="drawer-duplicate"
              onClick={() => api.duplicate(task.id)}
            >
              Duplicate
            </button>
            <button
              type="button"
              className="btn-danger"
              data-testid="drawer-delete"
              onClick={() => api.removeTasks([task.id])}
            >
              Delete
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
