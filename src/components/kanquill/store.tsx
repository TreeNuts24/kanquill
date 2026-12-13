import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { tasksToCsv } from "@/lib/board/csv";
import { formatISODate } from "@/lib/board/dates";
import {
  activeFilterCount,
  cycleSort,
  orderedColumnIds,
  rangeIds,
  sortTasks,
  visibleTasks,
} from "@/lib/board/filters";
import {
  historyCommit,
  historyInit,
  historyRedo,
  historyUndo,
  type HistoryState,
} from "@/lib/board/history";
import {
  addComment,
  bulkUpdate,
  createTask,
  deleteTasks,
  duplicateTask,
  moveTask,
  saveTask,
  setDueDate,
  setSwimlane,
  setWipLimit,
  toggleColumn,
  toggleLane,
  type BulkPatch,
  type TaskDraft,
  type TaskInput,
} from "@/lib/board/ops";
import { loadPersisted, savePersisted, type KeyValueStorage } from "@/lib/board/persistence";
import { serializeExport, validateImport } from "@/lib/board/schema";
import { createSeed } from "@/lib/board/seed";
import {
  emptyFilters,
  type AppState,
  type AssigneeName,
  type BoardData,
  type Filters,
  type Prefs,
  type SortKey,
  type Status,
  type Swimlane,
  type Task,
  type ViewId,
} from "@/lib/board/types";
import {
  addSavedView,
  deleteSavedView,
  renameSavedView,
  replaceSavedView,
  syncBuiltins,
} from "@/lib/board/views";

export interface ToastItem {
  id: string;
  message: string;
  undo: boolean;
}

export interface ConfirmState {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

export interface GuardState {
  type: "close" | "open";
  id?: string;
}

export interface ImportState {
  error: string | null;
  count: number | null;
  board: BoardData | null;
}

interface StoreValue {
  ready: boolean;
  notice: string | null;
  dismissNotice: () => void;
  board: BoardData;
  prefs: Prefs;
  today: string;
  tasks: Task[];
  visible: Task[];
  listTasks: Task[];
  selected: string[];
  anchorToggle: (id: string) => void;
  selectRange: (id: string) => void;
  clearSelection: () => void;
  selectAllVisible: () => void;
  openTaskId: string | null;
  openTask: (id: string) => void;
  requestCloseTask: () => void;
  forceCloseTask: () => void;
  forceOpenTask: (id: string) => void;
  guard: GuardState | null;
  clearGuard: () => void;
  dirtyRef: MutableRefObject<boolean>;
  saveRef: MutableRefObject<(() => boolean) | null>;
  createOpen: boolean;
  createDefaults: Partial<TaskInput> | null;
  openCreate: (defaults?: Partial<TaskInput>) => void;
  closeCreate: () => void;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  filtersOpen: boolean;
  setFiltersOpen: (open: boolean) => void;
  displayOpen: boolean;
  setDisplayOpen: (open: boolean) => void;
  importOpen: boolean;
  setImportOpen: (open: boolean) => void;
  importState: ImportState;
  stageImport: (text: string, bytes: number) => void;
  confirmImport: () => void;
  confirm: ConfirmState | null;
  askConfirm: (confirm: ConfirmState) => void;
  dismissConfirm: () => void;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  announce: string;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  filterCount: number;
  resultLabel: string;
  submitCreate: (input: TaskInput) => string | null;
  saveDraft: (id: string, draft: TaskDraft) => string | null;
  move: (id: string, status: Status, index: number) => void;
  removeTasks: (ids: string[], confirmed?: boolean) => void;
  duplicate: (id: string) => void;
  bulk: (patch: BulkPatch) => void;
  comment: (id: string, body: string) => string | null;
  setDue: (id: string, due: string | null) => void;
  updateWip: (status: Status, limit: number | null) => void;
  collapseColumn: (status: Status) => void;
  collapseLane: (laneId: string) => void;
  changeSwimlane: (swimlane: Swimlane) => void;
  setSearch: (search: string) => void;
  toggleFilterValue: (group: keyof Omit<Filters, "blocked">, value: string) => void;
  toggleBlocked: () => void;
  clearFilters: () => void;
  cycleColumnSort: (key: SortKey) => void;
  setView: (view: ViewId) => void;
  toggleTheme: () => void;
  setDensity: (density: Prefs["density"]) => void;
  toggleCardField: (field: keyof Prefs["cardFields"]) => void;
  setInsightsOpen: (open: boolean) => void;
  applySavedView: (id: string) => void;
  saveCurrentView: (name: string) => string | null;
  updateCurrentView: () => string | null;
  renameView: (id: string, name: string) => string | null;
  removeView: (id: string) => string | null;
  resetActiveView: () => void;
  setMyAssignee: (name: AssigneeName) => void;
  exportJson: () => void;
  exportCsv: () => void;
  askReset: () => void;
  columnTasks: (status: Status) => Task[];
  statusCount: (status: Status) => number;
}

const StoreContext = createContext<StoreValue | null>(null);

function browserStorage(): KeyValueStorage | null {
  try {
    const probe = "__kanquill_probe__";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function withDirty(prefs: Prefs): Prefs {
  const active = prefs.savedViews.find((view) => view.id === prefs.activeSavedViewId);
  if (!active) return { ...prefs, savedViewDirty: false };
  const current = JSON.stringify({
    search: prefs.search,
    filters: prefs.filters,
    sort: prefs.sort,
  });
  const saved = JSON.stringify({
    search: active.search,
    filters: active.filters,
    sort: active.sort,
  });
  return { ...prefs, savedViewDirty: current !== saved };
}

let toastNonce = 0;

export function KanquillProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [history, setHistory] = useState<HistoryState | null>(null);
  const [prefs, setPrefsState] = useState<Prefs | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [guard, setGuard] = useState<GuardState | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createDefaults, setCreateDefaults] = useState<Partial<TaskInput> | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importState, setImportState] = useState<ImportState>({
    error: null,
    count: null,
    board: null,
  });
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [announce, setAnnounce] = useState("");
  const dirtyRef = useRef(false);
  const saveRef = useRef<(() => boolean) | null>(null);
  const anchorRef = useRef<string | null>(null);
  const storageRef = useRef<KeyValueStorage | null>(null);

  useEffect(() => {
    const themeFallback = window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
    storageRef.current = browserStorage();
    const loaded = loadPersisted(storageRef.current, new Date(), themeFallback);
    setHistory(historyInit(loaded.state.board));
    setPrefsState(loaded.state.prefs);
    setNotice(loaded.notice);
    setReady(true);
  }, []);

  const state: AppState | null = useMemo(
    () => (history && prefs ? { board: history.present, prefs } : null),
    [history, prefs],
  );

  useEffect(() => {
    if (!ready || !state) return;
    document.documentElement.dataset.theme = state.prefs.theme;
    const problem = savePersisted(storageRef.current, state);
    if (problem) setNotice(problem);
  }, [ready, state]);

  useEffect(() => {
    if (!history) return;
    const ids = new Set(history.present.tasks.map((task) => task.id));
    setSelected((current) => current.filter((id) => ids.has(id)));
    if (openTaskId && !ids.has(openTaskId)) setOpenTaskId(null);
  }, [history, openTaskId]);

  const today = formatISODate(new Date());
  const board = history?.present ?? createSeed(new Date());
  const currentPrefs = prefs ?? loadPersisted(null, new Date(), "light").state.prefs;

  const visible = useMemo(
    () => (prefs ? visibleTasks(board.tasks, prefs.filters, prefs.search, today) : []),
    [board.tasks, prefs, today],
  );

  const listTasks = useMemo(() => {
    if (!prefs) return visible;
    if (prefs.sort) return sortTasks(visible, prefs.sort);
    const order = (["backlog", "in_progress", "in_review", "done"] as Status[]).flatMap((status) =>
      orderedColumnIds(board.columnOrder, visible, status),
    );
    const rank = new Map(order.map((id, index) => [id, index]));
    return [...visible].sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  }, [visible, prefs, board.columnOrder]);

  const listIdsRef = useRef<string[]>([]);
  listIdsRef.current = listTasks.map((task) => task.id);

  function patchPrefs(recipe: (prev: Prefs) => Prefs) {
    setPrefsState((prev) => (prev ? withDirty(recipe(prev)) : prev));
  }

  function commit(next: BoardData, toast?: { message: string; undo: boolean }) {
    setHistory((current) => (current ? historyCommit(current, next) : current));
    setToasts((current) => {
      const kept = current.filter((item) => !item.undo);
      if (!toast) return kept;
      toastNonce += 1;
      return [...kept, { id: `toast-${toastNonce}`, message: toast.message, undo: toast.undo }];
    });
  }

  function pushToast(message: string) {
    toastNonce += 1;
    setToasts((current) => [...current, { id: `toast-${toastNonce}`, message, undo: false }]);
  }

  const value: StoreValue = {
    ready,
    notice,
    dismissNotice: () => setNotice(null),
    board,
    prefs: currentPrefs,
    today,
    tasks: board.tasks,
    visible,
    listTasks,
    selected,
    anchorToggle: (id) => {
      anchorRef.current = id;
      setSelected((current) =>
        current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
      );
    },
    selectRange: (id) => {
      const anchor = anchorRef.current ?? id;
      setSelected(rangeIds(listIdsRef.current, anchor, id));
      anchorRef.current = id;
    },
    clearSelection: () => setSelected([]),
    selectAllVisible: () => {
      const ids = listIdsRef.current;
      setSelected(ids);
      setAnnounce(`Selected ${ids.length} visible tasks matching the current filters.`);
    },
    openTaskId,
    openTask: (id) => {
      if (openTaskId && openTaskId !== id && dirtyRef.current) {
        setGuard({ type: "open", id });
        return;
      }
      setGuard(null);
      setOpenTaskId(id);
    },
    requestCloseTask: () => {
      if (dirtyRef.current) {
        setGuard({ type: "close" });
        return;
      }
      setOpenTaskId(null);
      setGuard(null);
    },
    forceCloseTask: () => {
      dirtyRef.current = false;
      setGuard(null);
      setOpenTaskId(null);
    },
    forceOpenTask: (id) => {
      dirtyRef.current = false;
      setGuard(null);
      setOpenTaskId(id);
    },
    guard,
    clearGuard: () => setGuard(null),
    dirtyRef,
    saveRef,
    createOpen,
    createDefaults,
    openCreate: (defaults) => {
      setCreateDefaults(defaults ?? null);
      setCreateOpen(true);
    },
    closeCreate: () => setCreateOpen(false),
    paletteOpen,
    setPaletteOpen,
    shortcutsOpen,
    setShortcutsOpen,
    filtersOpen,
    setFiltersOpen,
    displayOpen,
    setDisplayOpen,
    importOpen,
    setImportOpen: (open) => {
      setImportOpen(open);
      if (!open) setImportState({ error: null, count: null, board: null });
    },
    importState,
    stageImport: (text, bytes) => {
      const result = validateImport(text, bytes);
      if (!result.ok) {
        setImportState({ error: result.error, count: null, board: null });
        return;
      }
      setImportState({ error: null, count: result.board.tasks.length, board: result.board });
    },
    confirmImport: () => {
      if (!importState.board) return;
      commit(importState.board, {
        message: `Imported ${importState.board.tasks.length} tasks`,
        undo: true,
      });
      setSelected([]);
      setImportOpen(false);
      setImportState({ error: null, count: null, board: null });
      setAnnounce("Imported board replaced the current tasks.");
    },
    confirm,
    askConfirm: (next) => setConfirm(next),
    dismissConfirm: () => setConfirm(null),
    toasts,
    dismissToast: (id) => setToasts((current) => current.filter((item) => item.id !== id)),
    announce,
    canUndo: (history?.past.length ?? 0) > 0,
    canRedo: (history?.future.length ?? 0) > 0,
    undo: () => {
      setHistory((current) => (current ? historyUndo(current) : current));
      setToasts((current) => current.filter((item) => !item.undo));
      setAnnounce("Undid the last board change.");
    },
    redo: () => {
      setHistory((current) => (current ? historyRedo(current) : current));
      setAnnounce("Redid the board change.");
    },
    filterCount: prefs ? activeFilterCount(prefs.filters) + (prefs.search.trim() ? 1 : 0) : 0,
    resultLabel: `${visible.length} of ${board.tasks.length} tasks`,
    submitCreate: (input) => {
      if (!input.title.trim()) return "Title is required.";
      const next = createTask(board, input, new Date().toISOString());
      const created = next.tasks.find((task) => !board.tasks.some((item) => item.id === task.id));
      commit(next, { message: `Created ${created?.id ?? "task"}`, undo: true });
      setCreateOpen(false);
      if (created) setOpenTaskId(created.id);
      return null;
    },
    saveDraft: (id, draft) => {
      const result = saveTask(board, id, draft, new Date().toISOString());
      if (!result.ok) return result.error;
      commit(result.board);
      return null;
    },
    move: (id, status, index) => {
      const next = moveTask(board, id, status, index, new Date().toISOString());
      if (next === board) return;
      commit(next);
      setAnnounce(`Moved ${id}.`);
    },
    removeTasks: (ids, confirmed) => {
      if (ids.length === 0) return;
      const run = () => {
        const next = deleteTasks(board, ids, new Date().toISOString());
        commit(next, {
          message: ids.length === 1 ? `Deleted ${ids[0]}` : `Deleted ${ids.length} tasks`,
          undo: true,
        });
        setSelected((current) => current.filter((id) => !ids.includes(id)));
        if (openTaskId && ids.includes(openTaskId)) {
          dirtyRef.current = false;
          setOpenTaskId(null);
        }
      };
      if (ids.length > 1 && !confirmed) {
        setConfirm({
          title: `Delete ${ids.length} tasks?`,
          body: "You can undo this for a few seconds after confirming.",
          confirmLabel: "Delete tasks",
          danger: true,
          onConfirm: () => {
            setConfirm(null);
            run();
          },
        });
        return;
      }
      run();
    },
    duplicate: (id) => {
      const next = duplicateTask(board, id, new Date().toISOString());
      const copy = next.tasks.find((task) => !board.tasks.some((item) => item.id === task.id));
      commit(next, { message: `Duplicated ${id}`, undo: true });
      if (copy) setOpenTaskId(copy.id);
    },
    bulk: (patch) => {
      if (selected.length === 0) return;
      const next = bulkUpdate(board, selected, patch, new Date().toISOString());
      commit(next, { message: `Updated ${selected.length} tasks`, undo: true });
    },
    comment: (id, body) => {
      const result = addComment(board, id, body, new Date().toISOString());
      if (!result.ok) return result.error;
      commit(result.board);
      return null;
    },
    setDue: (id, due) => {
      const next = setDueDate(board, id, due, new Date().toISOString());
      commit(next);
    },
    updateWip: (status, limit) => commit(setWipLimit(board, status, limit)),
    collapseColumn: (status) => commit(toggleColumn(board, status)),
    collapseLane: (laneId) => commit(toggleLane(board, laneId)),
    changeSwimlane: (swimlane) => commit(setSwimlane(board, swimlane)),
    setSearch: (search) => patchPrefs((prev) => ({ ...prev, search })),
    toggleFilterValue: (group, value) => {
      patchPrefs((prev) => {
        const current = prev.filters[group] as string[];
        const nextValues = current.includes(value)
          ? current.filter((item) => item !== value)
          : [...current, value];
        return { ...prev, filters: { ...prev.filters, [group]: nextValues } };
      });
    },
    toggleBlocked: () =>
      patchPrefs((prev) => ({
        ...prev,
        filters: { ...prev.filters, blocked: !prev.filters.blocked },
      })),
    clearFilters: () => patchPrefs((prev) => ({ ...prev, search: "", filters: emptyFilters() })),
    cycleColumnSort: (key) => patchPrefs((prev) => ({ ...prev, sort: cycleSort(prev.sort, key) })),
    setView: (view) => patchPrefs((prev) => ({ ...prev, view })),
    toggleTheme: () =>
      patchPrefs((prev) => ({ ...prev, theme: prev.theme === "dark" ? "light" : "dark" })),
    setDensity: (density) => patchPrefs((prev) => ({ ...prev, density })),
    toggleCardField: (field) =>
      patchPrefs((prev) => ({
        ...prev,
        cardFields: { ...prev.cardFields, [field]: !prev.cardFields[field] },
      })),
    setInsightsOpen: (open) => patchPrefs((prev) => ({ ...prev, insightsOpen: open })),
    applySavedView: (id) => {
      patchPrefs((prev) => {
        const view = prev.savedViews.find((item) => item.id === id);
        if (!view) return prev;
        return {
          ...prev,
          search: view.search,
          filters: structuredClone(view.filters),
          sort: view.sort ? { ...view.sort } : null,
          view: view.view,
          activeSavedViewId: view.id,
          savedViewDirty: false,
        };
      });
    },
    saveCurrentView: (name) => {
      if (!prefs) return "Views are not ready.";
      const result = addSavedView(prefs.savedViews, {
        name,
        search: prefs.search,
        filters: prefs.filters,
        sort: prefs.sort,
        view: prefs.view,
      });
      if (!result.ok) return result.error;
      setPrefsState((prev) =>
        prev
          ? {
              ...prev,
              savedViews: result.views,
              activeSavedViewId: result.view.id,
              savedViewDirty: false,
            }
          : prev,
      );
      return null;
    },
    updateCurrentView: () => {
      if (!prefs || !prefs.activeSavedViewId) return "Choose a saved view first.";
      const result = replaceSavedView(prefs.savedViews, prefs.activeSavedViewId, {
        search: prefs.search,
        filters: prefs.filters,
        sort: prefs.sort,
        view: prefs.view,
      });
      if (!result.ok) return result.error;
      setPrefsState((prev) =>
        prev ? { ...prev, savedViews: result.views, savedViewDirty: false } : prev,
      );
      return null;
    },
    renameView: (id, name) => {
      if (!prefs) return "Views are not ready.";
      const result = renameSavedView(prefs.savedViews, id, name);
      if (!result.ok) return result.error;
      patchPrefs((prev) => ({ ...prev, savedViews: result.views }));
      return null;
    },
    removeView: (id) => {
      if (!prefs) return "Views are not ready.";
      const result = deleteSavedView(prefs.savedViews, id);
      if (!result.ok) return result.error;
      patchPrefs((prev) => ({
        ...prev,
        savedViews: result.views,
        activeSavedViewId: prev.activeSavedViewId === id ? "all" : prev.activeSavedViewId,
      }));
      return null;
    },
    resetActiveView: () => {
      if (!prefs?.activeSavedViewId) return;
      const id = prefs.activeSavedViewId;
      patchPrefs((prev) => {
        const view = prev.savedViews.find((item) => item.id === id);
        if (!view) return prev;
        return {
          ...prev,
          search: view.search,
          filters: structuredClone(view.filters),
          sort: view.sort ? { ...view.sort } : null,
          view: view.view,
          savedViewDirty: false,
        };
      });
    },
    setMyAssignee: (name) => {
      patchPrefs((prev) => {
        const savedViews = syncBuiltins(prev.savedViews, name);
        const urgent = savedViews.find((view) => view.id === "urgent");
        const applying = prev.activeSavedViewId === "urgent" && !prev.savedViewDirty && urgent;
        return {
          ...prev,
          myAssignee: name,
          savedViews,
          filters: applying ? structuredClone(urgent.filters) : prev.filters,
          search: applying ? urgent.search : prev.search,
        };
      });
    },
    exportJson: () => {
      downloadText(
        "kanquill-board.json",
        serializeExport(board, new Date().toISOString()),
        "application/json",
      );
      pushToast("Downloaded JSON export.");
    },
    exportCsv: () => {
      const ordered = (["backlog", "in_progress", "in_review", "done"] as Status[]).flatMap(
        (status) => orderedColumnIds(board.columnOrder, board.tasks, status),
      );
      const byId = new Map(board.tasks.map((task) => [task.id, task]));
      const tasks = ordered.map((id) => byId.get(id)).filter((task): task is Task => Boolean(task));
      downloadText("kanquill-tasks.csv", tasksToCsv(tasks), "text/csv;charset=utf-8");
      pushToast("Downloaded CSV export.");
    },
    askReset: () => {
      setConfirm({
        title: "Reset demo data?",
        body: "This replaces the board with 15 fictional sample tasks. You can undo it.",
        confirmLabel: "Reset demo data",
        danger: true,
        onConfirm: () => {
          setConfirm(null);
          const fresh = createSeed(new Date());
          commit(fresh, { message: "Demo data restored", undo: true });
          setSelected([]);
          patchPrefs((prev) => ({
            ...prev,
            search: "",
            filters: emptyFilters(),
            activeSavedViewId: "all",
            view: "board",
          }));
        },
      });
    },
    columnTasks: (status) => {
      const ids = orderedColumnIds(board.columnOrder, visible, status);
      const byId = new Map(visible.map((task) => [task.id, task]));
      return ids.map((id) => byId.get(id)).filter((task): task is Task => Boolean(task));
    },
    statusCount: (status) => board.tasks.filter((task) => task.status === status).length,
  };

  const apiRef = useRef(value);
  apiRef.current = value;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const api = apiRef.current;
      const target = event.target;
      const typing = isTypingTarget(target);
      const key = event.key.toLowerCase();
      const meta = event.metaKey || event.ctrlKey;

      if (meta && key === "k") {
        event.preventDefault();
        if (api.paletteOpen) {
          api.setPaletteOpen(false);
          return;
        }
        if (document.querySelector("[role='dialog']")) return;
        api.setPaletteOpen(true);
        return;
      }

      if (meta && key === "z") {
        if (typing) return;
        event.preventDefault();
        if (event.shiftKey) api.redo();
        else api.undo();
        return;
      }

      if (event.key === "Escape") {
        if (document.querySelector("[role='dialog']")) return;
        if (!typing) api.clearSelection();
        return;
      }

      if (meta || event.altKey || typing || event.repeat) return;
      if (document.querySelector("[role='dialog']")) return;

      if (key === "c") {
        event.preventDefault();
        api.openCreate();
      } else if (event.key === "/") {
        event.preventDefault();
        document.getElementById("board-search")?.focus();
      } else if (key === "b") api.setView("board");
      else if (key === "l") api.setView("list");
      else if (key === "g") api.setView("calendar");
      else if (key === "i") api.setView("insights");
      else if (event.key === "?") api.setShortcutsOpen(true);
      else if (key === "x") {
        const holder = (document.activeElement as HTMLElement | null)?.closest("[data-task-id]");
        const id = holder?.getAttribute("data-task-id");
        if (id) api.anchorToggle(id);
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        moveItemFocus(event.key === "ArrowDown" ? 1 : -1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!ready || !prefs || !history) {
    return (
      <div className="min-h-screen bg-bg text-fg">
        <p className="bg-surface-2 px-3 py-2 text-center text-sm text-muted">
          Portfolio concept · fictional sample data · saved locally in your browser
        </p>
        <main className="px-4 py-8">
          <h1 className="font-display text-3xl">Kanquill</h1>
          <p className="mt-2 text-muted">Loading the local board…</p>
        </main>
      </div>
    );
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

function moveItemFocus(direction: 1 | -1) {
  const nodes = [...document.querySelectorAll<HTMLElement>("[data-focus-item='true']")];
  if (nodes.length === 0) return;
  const active = document.activeElement as HTMLElement | null;
  const index = nodes.findIndex((node) => node === active || node.contains(active));
  const next = nodes[index < 0 ? 0 : index + direction];
  next?.focus();
}

export function useKanquill(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error("Kanquill store is unavailable");
  return value;
}
