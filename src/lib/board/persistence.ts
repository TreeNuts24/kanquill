import { createSeed } from "./seed";
import { validateBoard } from "./schema";
import {
  DEFAULT_CARD_FIELDS,
  SCHEMA_VERSION,
  emptyFilters,
  isAssignee,
  isPriority,
  isSortKey,
  isStatus,
  isTag,
  isView,
  type AppState,
  type CardFields,
  type Filters,
  type Prefs,
  type SavedView,
  type SortState,
} from "./types";
import { builtinViews, syncBuiltins, validateViewName } from "./views";

export const STORAGE_KEY = "kanquill.v1";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LoadResult {
  state: AppState;
  notice: string | null;
}

const UNAVAILABLE = "Local storage is unavailable. Your changes stay in this tab's memory only.";
const CORRUPT = "Saved data was unreadable. Restored the fictional demo board.";
const INCOMPATIBLE = "Saved data used an unsupported version. Restored the fictional demo board.";
const QUOTA = "This browser couldn't store the board (storage full or blocked). Working in memory.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createInitialState(now: Date, theme: "light" | "dark"): AppState {
  const myAssignee = "Jordan Patel";
  return {
    board: createSeed(now),
    prefs: {
      theme,
      view: "board",
      density: "compact",
      cardFields: { ...DEFAULT_CARD_FIELDS },
      search: "",
      filters: emptyFilters(),
      sort: null,
      savedViews: builtinViews(myAssignee),
      activeSavedViewId: "all",
      savedViewDirty: false,
      myAssignee,
      insightsOpen: true,
    },
  };
}

function cleanFilters(raw: unknown): Filters | null {
  if (!isRecord(raw)) return null;
  const filters = emptyFilters();
  if (!Array.isArray(raw.priorities) || !Array.isArray(raw.assignees) || !Array.isArray(raw.tags)) {
    return null;
  }
  if (!Array.isArray(raw.statuses) || !Array.isArray(raw.due) || typeof raw.blocked !== "boolean") {
    return null;
  }
  for (const value of raw.priorities) {
    if (typeof value !== "string" || !isPriority(value)) return null;
    filters.priorities.push(value);
  }
  for (const value of raw.assignees) {
    if (typeof value !== "string") return null;
    if (value !== "Unassigned" && !isAssignee(value)) return null;
    filters.assignees.push(value);
  }
  for (const value of raw.tags) {
    if (typeof value !== "string" || !isTag(value)) return null;
    filters.tags.push(value);
  }
  for (const value of raw.statuses) {
    if (typeof value !== "string" || !isStatus(value)) return null;
    filters.statuses.push(value);
  }
  for (const value of raw.due) {
    if (value !== "overdue" && value !== "today" && value !== "soon" && value !== "none")
      return null;
    filters.due.push(value);
  }
  filters.blocked = raw.blocked;
  return filters;
}

function cleanSort(raw: unknown): SortState | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw)) return undefined;
  if (typeof raw.key !== "string" || !isSortKey(raw.key)) return undefined;
  if (raw.dir !== "asc" && raw.dir !== "desc") return undefined;
  return { key: raw.key, dir: raw.dir };
}

function cleanViews(raw: unknown, myAssignee: Prefs["myAssignee"]): SavedView[] | null {
  if (!Array.isArray(raw)) return null;
  const views: SavedView[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) return null;
    if (
      typeof entry.id !== "string" ||
      typeof entry.name !== "string" ||
      typeof entry.builtin !== "boolean"
    ) {
      return null;
    }
    if (typeof entry.search !== "string" || typeof entry.view !== "string" || !isView(entry.view))
      return null;
    if (entry.builtin) continue;
    if (validateViewName(entry.name)) return null;
    const filters = cleanFilters(entry.filters);
    const sort = cleanSort(entry.sort);
    if (!filters || sort === undefined) return null;
    views.push({
      id: entry.id,
      name: entry.name.trim(),
      builtin: false,
      search: entry.search,
      filters,
      sort,
      view: entry.view,
    });
  }
  return syncBuiltins(views, myAssignee);
}

function cleanCardFields(raw: unknown): CardFields | null {
  if (!isRecord(raw)) return null;
  const fields = { ...DEFAULT_CARD_FIELDS };
  for (const key of Object.keys(fields) as (keyof CardFields)[]) {
    if (typeof raw[key] !== "boolean") return null;
    fields[key] = raw[key] as boolean;
  }
  return fields;
}

function cleanPrefs(raw: unknown): Prefs | null {
  if (!isRecord(raw)) return null;
  if (raw.theme !== "light" && raw.theme !== "dark") return null;
  if (typeof raw.view !== "string" || !isView(raw.view)) return null;
  if (raw.density !== "compact" && raw.density !== "detailed") return null;
  if (typeof raw.search !== "string") return null;
  if (typeof raw.myAssignee !== "string" || !isAssignee(raw.myAssignee)) return null;
  if (typeof raw.savedViewDirty !== "boolean" || typeof raw.insightsOpen !== "boolean") return null;
  const cardFields = cleanCardFields(raw.cardFields);
  const filters = cleanFilters(raw.filters);
  const sort = cleanSort(raw.sort);
  const savedViews = cleanViews(raw.savedViews, raw.myAssignee);
  if (!cardFields || !filters || sort === undefined || !savedViews) return null;
  const known = new Set(savedViews.map((view) => view.id));
  const activeSavedViewId =
    typeof raw.activeSavedViewId === "string" && known.has(raw.activeSavedViewId)
      ? raw.activeSavedViewId
      : "all";
  return {
    theme: raw.theme,
    view: raw.view,
    density: raw.density,
    cardFields,
    search: raw.search,
    filters,
    sort,
    savedViews,
    activeSavedViewId,
    savedViewDirty: raw.savedViewDirty,
    myAssignee: raw.myAssignee,
    insightsOpen: raw.insightsOpen,
  };
}

export function loadPersisted(
  storage: KeyValueStorage | null,
  now: Date,
  themeFallback: "light" | "dark",
): LoadResult {
  const fresh = () => createInitialState(now, themeFallback);
  if (!storage) return { state: fresh(), notice: UNAVAILABLE };
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { state: fresh(), notice: UNAVAILABLE };
  }
  if (!raw) return { state: fresh(), notice: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { state: fresh(), notice: CORRUPT };
  }
  if (!isRecord(parsed)) return { state: fresh(), notice: CORRUPT };
  if (parsed.version !== SCHEMA_VERSION) return { state: fresh(), notice: INCOMPATIBLE };
  const boardResult = validateBoard(parsed.board);
  const prefs = cleanPrefs(parsed.prefs);
  if (!boardResult.ok || !prefs) return { state: fresh(), notice: CORRUPT };
  return { state: { board: boardResult.board, prefs }, notice: null };
}

export function savePersisted(storage: KeyValueStorage | null, state: AppState): string | null {
  if (!storage) return UNAVAILABLE;
  try {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: SCHEMA_VERSION, board: state.board, prefs: state.prefs }),
    );
    return null;
  } catch {
    return QUOTA;
  }
}
