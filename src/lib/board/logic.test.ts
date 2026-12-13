import { describe, expect, it } from "vitest";
import { tasksToCsv, csvCell } from "./csv";
import { dependencyError, hasDependencyCycle, isBlocked } from "./cycles";
import { dueKind, formatISODate, isOverdue, parseISODate } from "./dates";
import {
  activeFilterCount,
  completionPercent,
  containsUnicodeLetter,
  cycleSort,
  rangeIds,
  sortTasks,
  subtaskProgress,
  validateEffort,
  validateTitle,
  visibleTasks,
} from "./filters";
import { groupTasks } from "./grouping";
import { historyCommit, historyInit, historyRedo, historyUndo, HISTORY_LIMIT } from "./history";
import { collectHrefs, flattenText, parseMarkdown, safeHref } from "./markdown";
import {
  addComment,
  boardInvariants,
  bulkUpdate,
  createTask,
  deleteTasks,
  duplicateTask,
  emptyBoard,
  moveTask,
  saveTask,
  draftFromTask,
} from "./ops";
import { STORAGE_KEY, loadPersisted, savePersisted, type KeyValueStorage } from "./persistence";
import { MAX_IMPORT_BYTES, serializeExport, validateImport } from "./schema";
import { createSeed } from "./seed";
import { applyTemplate, templateById } from "./templates";
import { emptyFilters, type BoardData, type Task } from "./types";
import {
  addSavedView,
  builtinViews,
  deleteSavedView,
  renameSavedView,
  validateViewName,
} from "./views";
import { isOverWip } from "./wip";

const NOW = new Date(2026, 5, 15, 12, 0, 0);
const TODAY = "2026-06-15";
const ISO = NOW.toISOString();

function seed(): BoardData {
  return createSeed(NOW);
}

function task(board: BoardData, id: string): Task {
  const found = board.tasks.find((item) => item.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

class MemoryStorage implements KeyValueStorage {
  map = new Map<string, string>();
  fail = false;
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) ?? null) : null;
  }
  setItem(key: string, value: string): void {
    if (this.fail) throw new Error("quota");
    this.map.set(key, value);
  }
}

describe("seed", () => {
  it("builds 15 fictional tasks across columns, dates, blockers, and unicode", () => {
    const board = seed();
    expect(board.tasks).toHaveLength(15);
    expect(boardInvariants(board)).toEqual([]);
    expect(board.tasks.filter((item) => item.status === "backlog")).toHaveLength(5);
    expect(board.tasks.filter((item) => item.status === "in_progress")).toHaveLength(3);
    expect(board.tasks.filter((item) => item.status === "in_review")).toHaveLength(3);
    expect(board.tasks.filter((item) => item.status === "done")).toHaveLength(4);
    expect(task(board, "OPS-101").title.length).toBeGreaterThan(120);
    expect(task(board, "OPS-107").title).toContain("Zoë");
    expect(task(board, "OPS-107").title).toContain("José");
    expect(task(board, "OPS-106").assignee).toBeNull();
    expect(task(board, "OPS-106").subtasks).toHaveLength(0);
    expect(task(board, "OPS-104").blockedBy).toEqual(["OPS-103"]);
    expect(task(board, "OPS-103").blockedBy).toEqual(["OPS-102"]);
    expect(isBlocked(task(board, "OPS-104"), board.tasks)).toBe(true);
    expect(isOverdue(task(board, "OPS-102"), TODAY)).toBe(true);
    expect(isOverdue(task(board, "OPS-105"), TODAY)).toBe(false);
    expect(task(board, "OPS-105").status).toBe("done");
    expect(task(board, "OPS-105").dueDate! < TODAY).toBe(true);
  });
});

describe("create, edit, duplicate, delete, undo", () => {
  it("creates a task and edits it in place without duplicating the id", () => {
    let board = seed();
    const before = board.tasks.length;
    board = createTask(board, { title: "  Réparer le flux  ", status: "backlog" }, ISO);
    expect(board.tasks).toHaveLength(before + 1);
    const created = board.tasks.find((item) => item.title === "Réparer le flux");
    expect(created?.id).toBe("OPS-116");
    const draft = draftFromTask(created!);
    draft.title = "Réparer le flux édité";
    const saved = saveTask(board, created!.id, draft, ISO);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.board.tasks.filter((item) => item.id === "OPS-116")).toHaveLength(1);
    expect(saved.board.tasks).toHaveLength(before + 1);
    expect(task(saved.board, "OPS-116").title).toBe("Réparer le flux édité");
    expect(boardInvariants(saved.board)).toEqual([]);
  });

  it("duplicates onto a new id with a copy suffix", () => {
    const board = seed();
    const next = duplicateTask(board, "OPS-101", ISO);
    expect(next.tasks).toHaveLength(board.tasks.length + 1);
    const copy = next.tasks.find((item) => item.title.endsWith("(copy)"));
    expect(copy).toBeTruthy();
    expect(copy?.id).not.toBe("OPS-101");
    expect(copy?.id).toBe("OPS-116");
    expect(new Set(next.tasks.map((item) => item.id)).size).toBe(next.tasks.length);
    const order = next.columnOrder.backlog;
    expect(order.indexOf(copy!.id)).toBe(order.indexOf("OPS-101") + 1);
    expect(boardInvariants(next)).toEqual([]);
  });

  it("deletes and undo restores the exact task", () => {
    const board = seed();
    const original = structuredClone(task(board, "OPS-106"));
    const deleted = deleteTasks(board, ["OPS-106"], ISO);
    expect(deleted.tasks.find((item) => item.id === "OPS-106")).toBeUndefined();
    let history = historyCommit(historyInit(board), deleted);
    history = historyUndo(history);
    expect(history.present.tasks.find((item) => item.id === "OPS-106")).toEqual(original);
    expect(boardInvariants(history.present)).toEqual([]);
  });

  it("removes deleted ids from other blockers", () => {
    const board = seed();
    const next = deleteTasks(board, ["OPS-103"], ISO);
    expect(task(next, "OPS-104").blockedBy).not.toContain("OPS-103");
  });

  it("moves and reorders, then undoes", () => {
    const board = seed();
    const moved = moveTask(board, "OPS-101", "in_progress", 0, ISO);
    expect(task(moved, "OPS-101").status).toBe("in_progress");
    expect(moved.columnOrder.in_progress[0]).toBe("OPS-101");
    const reordered = moveTask(moved, "OPS-101", "in_progress", 2, ISO);
    expect(reordered.columnOrder.in_progress.indexOf("OPS-101")).toBe(2);
    let history = historyCommit(historyInit(board), moved);
    history = historyCommit(history, reordered);
    history = historyUndo(history);
    expect(history.present.columnOrder.in_progress[0]).toBe("OPS-101");
    history = historyRedo(history);
    expect(history.present.columnOrder.in_progress.indexOf("OPS-101")).toBe(2);
    expect(boardInvariants(history.present)).toEqual([]);
  });

  it("caps undo history at 50 and clears redo after a new change", () => {
    let board = emptyBoard();
    let history = historyInit(board);
    for (let index = 0; index < 60; index += 1) {
      board = createTask(board, { title: `Task ${index}` }, ISO);
      history = historyCommit(history, board);
    }
    expect(history.past.length).toBe(HISTORY_LIMIT);
    history = historyUndo(history);
    expect(history.future.length).toBe(1);
    const branched = createTask(history.present, { title: "Branch" }, ISO);
    history = historyCommit(history, branched);
    expect(history.future).toHaveLength(0);
  });
});

describe("dependencies", () => {
  it("rejects self-links and direct or indirect cycles", () => {
    const board = seed();
    expect(dependencyError(board.tasks, "OPS-101", ["OPS-101"])).toMatch(/itself/);
    expect(dependencyError(board.tasks, "OPS-102", ["OPS-104"])).toMatch(/cycle/);
    expect(dependencyError(board.tasks, "OPS-102", ["OPS-103"])).toMatch(/cycle/);
    expect(dependencyError(board.tasks, "OPS-106", ["OPS-101"])).toBeNull();
    const draft = draftFromTask(task(board, "OPS-102"));
    draft.blockedBy = ["OPS-104"];
    const saved = saveTask(board, "OPS-102", draft, ISO);
    expect(saved.ok).toBe(false);
    if (!saved.ok) expect(saved.error).toMatch(/cycle/);
    expect(task(board, "OPS-102").blockedBy).toEqual([]);
    expect(hasDependencyCycle(board.tasks)).toBe(false);
  });
});

describe("bulk", () => {
  it("applies one undo step for a bulk change", () => {
    const board = seed();
    const next = bulkUpdate(
      board,
      ["OPS-101", "OPS-106"],
      { priority: "low", addTag: "Docs" },
      ISO,
    );
    expect(task(next, "OPS-101").priority).toBe("low");
    expect(task(next, "OPS-101").tags).toContain("Docs");
    expect(task(next, "OPS-106").tags).toContain("Docs");
    const history = historyUndo(historyCommit(historyInit(board), next));
    expect(task(history.present, "OPS-101").priority).toBe("urgent");
    expect(task(history.present, "OPS-101").tags).not.toContain("Docs");
  });
});

describe("wip and swimlanes", () => {
  it("detects soft WIP limits without treating an exact limit as over", () => {
    expect(isOverWip(5, 4)).toBe(true);
    expect(isOverWip(4, 4)).toBe(false);
    expect(isOverWip(9, null)).toBe(false);
    const board = seed();
    const inProgress = board.tasks.filter((item) => item.status === "in_progress").length;
    expect(isOverWip(inProgress, board.wipLimits.in_progress)).toBe(false);
  });

  it("groups by first tag once and never duplicates a task", () => {
    const board = seed();
    const lanes = groupTasks(board.tasks, "tag");
    const ids = lanes.flatMap((lane) => lane.taskIds);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(board.tasks.length);
    const multi = task(board, "OPS-101");
    expect(multi.tags.length).toBeGreaterThan(1);
    const lane = lanes.find((item) => item.taskIds.includes(multi.id));
    expect(lane?.id).toBe(multi.tags[0]);
    const unassigned = groupTasks(board.tasks, "assignee").find((item) => item.id === "unassigned");
    expect(unassigned?.taskIds).toEqual(expect.arrayContaining(["OPS-106", "OPS-114"]));
  });
});

describe("search, filters, sort, subtasks, dates", () => {
  it("combines filters with AND across groups and OR inside a group", () => {
    const board = seed();
    const filters = {
      ...emptyFilters(),
      priorities: ["urgent", "high"] as ("urgent" | "high")[],
      due: ["overdue"] as "overdue"[],
    };
    const matches = visibleTasks(board.tasks, filters, "", TODAY).map((item) => item.id);
    expect(matches).toContain("OPS-102");
    expect(matches).not.toContain("OPS-101");
    expect(activeFilterCount(filters)).toBe(3);
    const searched = visibleTasks(board.tasks, emptyFilters(), "localiser", TODAY);
    expect(searched.map((item) => item.id)).toEqual(["OPS-107"]);
    expect(
      visibleTasks(board.tasks, emptyFilters(), "Zoe", TODAY).map((item) => item.id),
    ).toContain("OPS-107");
    expect(
      visibleTasks(board.tasks, emptyFilters(), "Jose", TODAY).map((item) => item.id),
    ).toContain("OPS-107");
  });

  it("sorts by priority then clears", () => {
    const board = seed();
    const asc = sortTasks(board.tasks, { key: "priority", dir: "asc" });
    expect(asc[0]?.priority).toBe("urgent");
    expect(cycleSort(null, "title")).toEqual({ key: "title", dir: "asc" });
    expect(cycleSort({ key: "title", dir: "asc" }, "title")).toEqual({ key: "title", dir: "desc" });
    expect(cycleSort({ key: "title", dir: "desc" }, "title")).toBeNull();
  });

  it("labels zero subtasks as none and otherwise shows a count", () => {
    expect(subtaskProgress({ subtasks: [] }).label).toBe("No subtasks");
    expect(
      subtaskProgress({
        subtasks: [
          { id: "a", title: "A", done: true },
          { id: "b", title: "B", done: true },
          { id: "c", title: "C", done: false },
          { id: "d", title: "D", done: false },
        ],
      }).label,
    ).toBe("2/4");
    expect(completionPercent(0, 0)).toBe(0);
    expect(completionPercent(1, 4)).toBe(25);
  });

  it("classifies local date-only due dates and never marks done work overdue", () => {
    expect(parseISODate("2026-06-15")?.getDate()).toBe(15);
    expect(formatISODate(parseISODate("2026-06-15")!)).toBe("2026-06-15");
    expect(dueKind({ dueDate: "2026-06-14", status: "backlog" }, TODAY)).toBe("overdue");
    expect(dueKind({ dueDate: "2026-06-14", status: "done" }, TODAY)).toBe("done");
    expect(isOverdue({ dueDate: "2026-06-14", status: "done" }, TODAY)).toBe(false);
    expect(dueKind({ dueDate: "2026-06-15", status: "backlog" }, TODAY)).toBe("today");
    expect(dueKind({ dueDate: "2026-06-18", status: "backlog" }, TODAY)).toBe("soon");
    expect(dueKind({ dueDate: "2026-06-19", status: "backlog" }, TODAY)).toBe("upcoming");
    expect(dueKind({ dueDate: null, status: "backlog" }, TODAY)).toBe("none");
  });

  it("accepts accented titles and rejects blank ones", () => {
    for (const title of ["José", "Zoë", "Müller"]) {
      expect(validateTitle(title)).toBeNull();
      expect(containsUnicodeLetter(title)).toBe(true);
    }
    expect(validateTitle("   ")).toMatch(/required/i);
    expect(validateEffort("-1").ok).toBe(false);
    expect(validateEffort("").ok && validateEffort("").ok).toBe(true);
  });

  it("selects a shift-click range from the visible order", () => {
    expect(rangeIds(["a", "b", "c", "d"], "b", "d")).toEqual(["b", "c", "d"]);
  });
});

describe("templates and saved views", () => {
  it("prefills a template without overwriting a typed title", () => {
    const template = templateById("bug");
    expect(template).toBeTruthy();
    const next = applyTemplate(
      { title: "Typed already", description: "keep?", subtasks: [] },
      template!,
    );
    expect(next.title).toBe("Typed already");
    expect(next.description).toContain("Steps to reproduce");
    expect(next.subtasks.map((item) => item.title)).toEqual([
      "Reproduce",
      "Find cause",
      "Fix",
      "Verify",
    ]);
    const feature = applyTemplate(
      { title: "", description: "", subtasks: [] },
      templateById("feature")!,
    );
    expect(feature.description).toContain("Acceptance criteria");
    const incident = templateById("incident")!;
    expect(incident.subtasks).toContain("Mitigate");
    const release = templateById("release")!;
    expect(release.subtasks).not.toContain("Rollback");
    expect(release.subtasks).toContain("Announce");
  });

  it("creates, renames, and deletes custom views but not built-ins", () => {
    let views = builtinViews("Jordan Patel");
    expect(views.map((view) => view.name)).toEqual([
      "All Tasks",
      "My Urgent",
      "Overdue",
      "Blocked",
    ]);
    expect(validateViewName("  José  ")).toBeNull();
    expect(validateViewName("   ")).toMatch(/required/i);
    const added = addSavedView(views, {
      name: "  Zoë queue  ",
      search: "export",
      filters: emptyFilters(),
      sort: { key: "due", dir: "asc" },
      view: "list",
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    views = added.views;
    expect(added.view.name).toBe("Zoë queue");
    const renamed = renameSavedView(views, added.view.id, "Müller watch");
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;
    views = renamed.views;
    expect(deleteSavedView(views, "all").ok).toBe(false);
    expect(renameSavedView(views, "urgent", "Nope").ok).toBe(false);
    const removed = deleteSavedView(views, added.view.id);
    expect(removed.ok).toBe(true);
    if (removed.ok) expect(removed.views.some((view) => view.id === added.view.id)).toBe(false);
  });
});

describe("markdown", () => {
  it("renders a safe subset and blocks raw HTML and javascript links", () => {
    const blocks = parseMarkdown(
      [
        "# Title",
        "",
        "Hello <script>alert(1)</script> and <b>bold</b>",
        "",
        "Use **bold** and *italic* plus `code`.",
        "",
        "- one",
        "- two",
        "",
        "[bad](javascript:alert(1))",
        "",
        "[ok](https://example.com/docs)",
        "",
        "[desk](mailto:desk@example.com)",
      ].join("\n"),
    );
    const hrefs = collectHrefs(blocks);
    expect(hrefs.some((href) => href.toLowerCase().startsWith("javascript:"))).toBe(false);
    expect(hrefs).toContain("https://example.com/docs");
    expect(hrefs).toContain("mailto:desk@example.com");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,hi")).toBeNull();
    const text = flattenText(blocks);
    expect(text).toContain("<script>alert(1)</script>");
    expect(text).toContain("<b>bold</b>");
    expect(blocks.some((block) => block.type === "h")).toBe(true);
    expect(blocks.some((block) => block.type === "ul")).toBe(true);
  });
});

function expectInvalid(text: string, pattern: RegExp) {
  const result = validateImport(text);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toMatch(pattern);
}

describe("csv and json portability", () => {
  it("quotes CSV fields and prefixes formula triggers", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("safe")).toBe("safe");
    const board = seed();
    const sample = {
      ...task(board, "OPS-101"),
      title: "=SUM(A1)",
      description: 'He said "hi"\nand, more',
    };
    const csv = tasksToCsv([sample]);
    expect(csv.startsWith("\uFEFFID,Title")).toBe(true);
    expect(csv).toContain("'=SUM(A1)");
    expect(csv).toContain('"He said ""hi""\nand, more"');
  });

  it("round-trips valid JSON and rejects invalid files without a board object", () => {
    const board = seed();
    const json = serializeExport(board, ISO);
    const valid = validateImport(json);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.board.tasks.map((item) => item.id).sort()).toEqual(
        board.tasks.map((item) => item.id).sort(),
      );
    }
    expect(validateImport("{").ok).toBe(false);
    expect(validateImport("[]").ok).toBe(false);
    const tooBig = validateImport("x".repeat(MAX_IMPORT_BYTES + 1));
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) expect(tooBig.error).toMatch(/2 MB/);

    const parsed = JSON.parse(json) as { version: number; board: BoardData };
    parsed.version = 9;
    expectInvalid(JSON.stringify(parsed), /version/i);

    const dup = JSON.parse(json) as { version: number; board: BoardData };
    dup.board.tasks.push(structuredClone(dup.board.tasks[0]!));
    expectInvalid(JSON.stringify(dup), /Duplicate/);

    const status = JSON.parse(json) as { version: number; board: BoardData };
    (status.board.tasks[0] as { status: string }).status = "archived";
    expectInvalid(JSON.stringify(status), /status/i);

    const priority = JSON.parse(json) as { version: number; board: BoardData };
    (priority.board.tasks[0] as { priority: string }).priority = "critical";
    expectInvalid(JSON.stringify(priority), /priority/i);

    const missing = JSON.parse(json) as { version: number; board: BoardData };
    (missing.board.tasks[0] as { title?: string }).title = "   ";
    expectInvalid(JSON.stringify(missing), /title/i);

    const self = JSON.parse(json) as { version: number; board: BoardData };
    self.board.tasks[0]!.blockedBy = ["OPS-101"];
    expectInvalid(JSON.stringify(self), /itself|cycle/i);

    const cycle = JSON.parse(json) as { version: number; board: BoardData };
    const blocker = cycle.board.tasks.find((item) => item.id === "OPS-102");
    blocker!.blockedBy = ["OPS-104"];
    expectInvalid(JSON.stringify(cycle), /cycle/i);
  });
});

describe("persistence", () => {
  it("saves, reloads, and recovers from corrupt or incompatible JSON", () => {
    const storage = new MemoryStorage();
    const state = loadPersisted(storage, NOW, "dark").state;
    expect(state.prefs.theme).toBe("dark");
    expect(state.board.tasks).toHaveLength(15);
    expect(savePersisted(storage, state)).toBeNull();
    const loaded = loadPersisted(storage, NOW, "light");
    expect(loaded.notice).toBeNull();
    expect(loaded.state.prefs.theme).toBe("dark");
    expect(loaded.state.board.tasks).toHaveLength(15);

    storage.map.set(STORAGE_KEY, "{");
    expect(loadPersisted(storage, NOW, "light").notice).toMatch(/unreadable/i);
    expect(loadPersisted(storage, NOW, "light").state.board.tasks).toHaveLength(15);

    storage.map.set(STORAGE_KEY, JSON.stringify({ version: 99 }));
    expect(loadPersisted(storage, NOW, "light").notice).toMatch(/version/i);

    storage.fail = true;
    expect(savePersisted(storage, state)).toMatch(/memory/i);
    expect(loadPersisted(null, NOW, "light").notice).toMatch(/unavailable/i);
  });
});

describe("comments activity cap", () => {
  it("keeps only the latest 50 activity events", () => {
    let board = createTask(emptyBoard(), { title: "Cap" }, ISO);
    const id = board.tasks[0]!.id;
    for (let index = 0; index < 60; index += 1) {
      const result = addComment(board, id, `Note ${index}`, ISO);
      expect(result.ok).toBe(true);
      if (result.ok) board = result.board;
    }
    expect(task(board, id).comments).toHaveLength(60);
    expect(task(board, id).activity).toHaveLength(50);
  });
});
