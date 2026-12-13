import {
  emptyFilters,
  type AssigneeName,
  type Filters,
  type SavedView,
  type SortState,
  type ViewId,
} from "./types";

export interface QuerySnapshot {
  search: string;
  filters: Filters;
  sort: SortState | null;
  view: ViewId;
}

const NAME_RE = /^[\p{L}\p{N}\p{M}\s.'’\-&]+$/u;

export function validateViewName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Name is required.";
  if (trimmed.length > 60) return "Name must be 60 characters or fewer.";
  if (!NAME_RE.test(trimmed)) return "Use letters, numbers, and simple punctuation.";
  return null;
}

export function querySignature(query: QuerySnapshot): string {
  return JSON.stringify(query);
}

export function builtinViews(myAssignee: AssigneeName): SavedView[] {
  return [
    {
      id: "all",
      name: "All Tasks",
      builtin: true,
      search: "",
      filters: emptyFilters(),
      sort: null,
      view: "board",
    },
    {
      id: "urgent",
      name: "My Urgent",
      builtin: true,
      search: "",
      filters: {
        ...emptyFilters(),
        priorities: ["urgent"],
        assignees: [myAssignee],
      },
      sort: null,
      view: "board",
    },
    {
      id: "overdue",
      name: "Overdue",
      builtin: true,
      search: "",
      filters: { ...emptyFilters(), due: ["overdue"] },
      sort: null,
      view: "list",
    },
    {
      id: "blocked",
      name: "Blocked",
      builtin: true,
      search: "",
      filters: { ...emptyFilters(), blocked: true },
      sort: null,
      view: "board",
    },
  ];
}

export function syncBuiltins(views: SavedView[], myAssignee: AssigneeName): SavedView[] {
  const custom = views.filter((view) => !view.builtin);
  return [...builtinViews(myAssignee), ...custom];
}

function nextViewId(views: SavedView[]): string {
  const ids = new Set(views.map((view) => view.id));
  let n = views.length + 1;
  let id = `sv-${n}`;
  while (ids.has(id)) {
    n += 1;
    id = `sv-${n}`;
  }
  return id;
}

export function addSavedView(
  views: SavedView[],
  input: { name: string; search: string; filters: Filters; sort: SortState | null; view: ViewId },
): { ok: true; views: SavedView[]; view: SavedView } | { ok: false; error: string } {
  const error = validateViewName(input.name);
  if (error) return { ok: false, error };
  const name = input.name.trim();
  if (views.some((view) => view.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: "A view with that name already exists." };
  }
  const view: SavedView = {
    id: nextViewId(views),
    name,
    builtin: false,
    search: input.search,
    filters: structuredClone(input.filters),
    sort: input.sort ? { ...input.sort } : null,
    view: input.view,
  };
  return { ok: true, views: [...views, view], view };
}

export function renameSavedView(
  views: SavedView[],
  id: string,
  name: string,
): { ok: true; views: SavedView[] } | { ok: false; error: string } {
  const current = views.find((view) => view.id === id);
  if (!current) return { ok: false, error: "That view was not found." };
  if (current.builtin) return { ok: false, error: "Built-in views can't be renamed." };
  const error = validateViewName(name);
  if (error) return { ok: false, error };
  const trimmed = name.trim();
  if (views.some((view) => view.id !== id && view.name.toLowerCase() === trimmed.toLowerCase())) {
    return { ok: false, error: "A view with that name already exists." };
  }
  return {
    ok: true,
    views: views.map((view) => (view.id === id ? { ...view, name: trimmed } : view)),
  };
}

export function deleteSavedView(
  views: SavedView[],
  id: string,
): { ok: true; views: SavedView[] } | { ok: false; error: string } {
  const current = views.find((view) => view.id === id);
  if (!current) return { ok: false, error: "That view was not found." };
  if (current.builtin) return { ok: false, error: "Built-in views can't be deleted." };
  return { ok: true, views: views.filter((view) => view.id !== id) };
}

export function replaceSavedView(
  views: SavedView[],
  id: string,
  input: { search: string; filters: Filters; sort: SortState | null; view: ViewId },
): { ok: true; views: SavedView[] } | { ok: false; error: string } {
  const current = views.find((view) => view.id === id);
  if (!current) return { ok: false, error: "That view was not found." };
  if (current.builtin)
    return { ok: false, error: "Built-in views can't be overwritten. Save a new view." };
  return {
    ok: true,
    views: views.map((view) =>
      view.id === id
        ? {
            ...view,
            search: input.search,
            filters: structuredClone(input.filters),
            sort: input.sort ? { ...input.sort } : null,
            view: input.view,
          }
        : view,
    ),
  };
}
