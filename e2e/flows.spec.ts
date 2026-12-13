import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { freshBoard, noPageOverflow, watchPage } from "./support";

async function dragCard(page: import("@playwright/test").Page, fromId: string, toId: string) {
  const from = page.getByTestId(fromId);
  const to = page.getByTestId(toId);
  await from.evaluate((element) => element.scrollIntoView({ block: "center", inline: "center" }));
  const start = await from.boundingBox();
  if (!start) throw new Error(`Missing drag handle ${fromId}`);
  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
  const header = (await page.locator("header").boundingBox())?.height ?? 0;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 20, start.y + start.height / 2 + 14, {
    steps: 6,
  });
  for (let step = 0; step < 30; step += 1) {
    const box = await to.boundingBox();
    if (box && box.y + 36 > header + 8 && box.y < viewport.height - 20) break;
    const below = !box || box.y >= viewport.height - 20;
    await page.mouse.move(
      Math.min(viewport.width / 2, viewport.width - 16),
      below ? viewport.height - 8 : header + 6,
    );
    await page.waitForTimeout(70);
  }
  const end = await to.boundingBox();
  if (!end) throw new Error(`Missing drop target ${toId}`);
  const visibleTop = Math.max(end.y, header + 12);
  const visibleBottom = Math.min(end.y + end.height, viewport.height - 12);
  const dropY =
    visibleTop < visibleBottom
      ? (visibleTop + visibleBottom) / 2
      : Math.min(viewport.height - 16, header + 24);
  const dropX = Math.min(Math.max(end.x + end.width / 2, 8), viewport.width - 8);
  await page.mouse.move(dropX, dropY, { steps: 12 });
  await page.mouse.up();
}

async function openDataMenu(page: import("@playwright/test").Page) {
  const data = page.getByTestId("data-menu");
  if ((await data.count()) > 0) {
    await data.click();
    return;
  }
  await page.getByTestId("utility-menu").click();
}

async function showColumn(page: import("@playwright/test").Page, status: string) {
  const tab = page.getByTestId(`column-tab-${status}`);
  if ((await tab.count()) > 0) await tab.click();
}

test.beforeEach(async ({ page }) => {
  const problems = watchPage(page);
  await freshBoard(page);
  (page as unknown as { __problems?: string[] }).__problems = problems;
});

test.afterEach(async ({ page }) => {
  const problems = (page as unknown as { __problems?: string[] }).__problems ?? [];
  expect(problems, problems.join("\n")).toEqual([]);
});

test("views, search, filters, saved view, and overflow", async ({ page }) => {
  await page.getByTestId("view-list").click();
  await expect(page.getByTestId("panel-list")).toBeVisible();
  await page.getByTestId("view-calendar").click();
  await expect(page.getByTestId("panel-calendar")).toBeVisible();
  await expect(page.getByTestId("cal-label")).toBeVisible();
  await page.getByTestId("view-insights").click();
  await expect(page.getByTestId("insights-completion")).toBeVisible();
  await page.getByTestId("view-board").click();
  await expect(page.getByTestId("panel-board")).toBeVisible();
  await expect(page.getByTestId("view-modified")).toHaveCount(0);

  await page.getByTestId("search-input").fill("Zoe");
  await expect(page.getByTestId("task-OPS-107")).toBeVisible();
  await page.getByTestId("search-input").fill("Jose");
  await expect(page.getByTestId("task-OPS-107")).toBeVisible();
  await page.getByTestId("search-input").fill("localiser");
  await expect(page.getByTestId("task-OPS-107")).toBeVisible();
  await expect(page.getByTestId("task-OPS-101")).toHaveCount(0);
  await page.getByTestId("search-input").fill("zzzz-no-such-task");
  await expect(page.getByTestId("no-results")).toBeVisible();
  await page.getByTestId("clear-filters").click();
  await expect(page.getByTestId("task-OPS-101")).toBeVisible();

  await page.getByTestId("search-input").fill("export");
  await page.getByTestId("filter-button").click();
  await page.getByTestId("save-view-name").fill("Export watch");
  await page.getByTestId("save-view-submit").click();
  const saved = page.getByRole("button", { name: "Export watch", exact: true });
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("app-ready")).toBeVisible();
  await saved.click();
  await expect(page.getByTestId("search-input")).toHaveValue("export");
  await page.getByTestId("clear-filters").click();

  for (const width of [320, 375, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await noPageOverflow(page);
  }
});

test("create, edit in place, template, subtasks, and blocker cycle", async ({ page }) => {
  await page.getByTestId("new-task-button").click();
  await page.getByTestId("create-title").fill("Guide for José and Zoë");
  await page.getByTestId("template-bug").click();
  await expect(page.getByTestId("create-title")).toHaveValue("Guide for José and Zoë");
  await expect(page.getByTestId("create-description")).toContainText("Steps to reproduce");
  await page.getByTestId("create-submit").click();
  await expect(page.getByTestId("drawer-id")).toHaveText("OPS-116");
  const title = page.getByTestId("drawer-title");
  await title.fill("Guide for José and Zoë — revised");
  await page.getByTestId("drawer-save").click();
  await expect(page.getByTestId("drawer-id")).toHaveText("OPS-116");
  await expect(page.getByTestId("task-OPS-116")).toHaveCount(1);

  await page.getByTestId("subtask-input").fill("Typed with enter");
  await page.getByTestId("subtask-input").press("Enter");
  await expect(page.getByRole("textbox", { name: "Subtask 5" })).toHaveValue("Typed with enter");
  await page.getByTestId("subtask-input").fill("Confirm accented names");
  await page.getByTestId("subtask-add").click();
  await page.getByTestId("drawer-save").click();
  await expect(page.getByTestId("drawer-saved")).toHaveText("Saved");
  await page.keyboard.press("Escape");

  await showColumn(page, "in_progress");
  await page.getByTestId("open-OPS-102").click();
  await page.getByTestId("blocker-option-OPS-103").click();
  await expect(page.getByTestId("blocker-error")).toContainText("cycle");
  await expect(page.getByTestId("blocker-option-OPS-103")).not.toBeChecked();
  await page.keyboard.press("Escape");
});

test("move, WIP, collapse, swimlanes, density, and selection", async ({ page }) => {
  await showColumn(page, "backlog");
  await page.getByTestId("task-menu-OPS-106").click();
  await page.getByTestId("move-OPS-106").selectOption("in_review");
  await expect(page.getByTestId("wip-badge-in_review")).toContainText("Over WIP limit");

  const dropOnCell = await page.getByTestId("cell-in_progress-all").isVisible();
  await dragCard(
    page,
    "drag-OPS-101",
    dropOnCell ? "cell-in_progress-all" : "column-tab-in_progress",
  );
  await showColumn(page, "in_progress");
  await page.getByTestId("task-menu-OPS-101").click();
  await expect(page.getByTestId("move-OPS-101")).toHaveValue("in_progress");
  await page.keyboard.press("Escape");

  await showColumn(page, "backlog");
  await page.getByTestId("drag-OPS-110").focus();
  await page.keyboard.press("ArrowRight");
  await showColumn(page, "in_progress");
  await expect(page.getByTestId("task-OPS-110")).toHaveAttribute("data-status", "in_progress");

  await page.getByTestId("collapse-in_progress").click();
  await expect(page.getByTestId("column-in_progress")).toHaveAttribute("data-collapsed", "true");
  await page.getByTestId("collapse-in_progress").click();
  await expect(page.getByTestId("column-in_progress")).toHaveAttribute("data-collapsed", "false");

  await showColumn(page, "in_progress");
  await page.getByTestId("filter-button").click();
  await page.getByTestId("swimlane-select").selectOption("tag");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("task-OPS-101")).toHaveCount(1);

  await page.getByTestId("utility-menu").click();
  await page.getByTestId("display-button").click();
  await page.getByTestId("density-compact").click();
  await page.getByTestId("field-id").uncheck();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByTestId("app-ready")).toBeVisible();
  await page.getByTestId("utility-menu").click();
  await page.getByTestId("display-button").click();
  await expect(page.getByTestId("density-compact")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("field-id")).not.toBeChecked();
  await page.keyboard.press("Escape");

  await showColumn(page, "in_progress");
  await page.getByTestId("task-OPS-101").focus();
  await page.keyboard.press("x");
  await expect(page.getByTestId("bulk-bar")).toContainText("1 selected");
  await page.getByTestId("select-all-visible").click();
  await expect(page.getByTestId("bulk-bar")).toContainText("matching filters");
  await page.getByTestId("bulk-clear").click();
  await expect(page.getByTestId("bulk-bar")).toHaveCount(0);
});

test("palette, shortcuts, delete undo, import export, theme, and reset", async ({ page }) => {
  await page.getByRole("heading", { name: "Kanquill" }).click();
  await page.keyboard.press("?");
  await expect(page.getByTestId("shortcuts-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("/");
  await expect(page.getByTestId("search-input")).toBeFocused();
  await page.getByRole("heading", { name: "Kanquill" }).click();
  await page.keyboard.press("c");
  await expect(page.getByTestId("create-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("l");
  await expect(page.getByTestId("panel-list")).toBeVisible();
  await page.keyboard.press("b");
  await expect(page.getByTestId("panel-board")).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByTestId("command-palette")).toBeVisible();
  await page.getByRole("combobox", { name: "Commands" }).fill("OPS-107");
  await page.getByRole("option", { name: /OPS-107/ }).click();
  await expect(page.getByTestId("drawer-id")).toHaveText("OPS-107");
  await page.keyboard.press("Escape");

  await page.getByTestId("task-menu-OPS-106").click();
  await page.getByTestId("delete-OPS-106").click();
  await expect(page.getByTestId("toast").filter({ hasText: "Deleted OPS-106" })).toBeVisible();
  await page
    .getByTestId("toast")
    .filter({ hasText: "Deleted OPS-106" })
    .getByTestId("toast-undo")
    .click();
  await expect(page.getByTestId("task-OPS-106")).toBeVisible();

  const jsonDownload = page.waitForEvent("download");
  await openDataMenu(page);
  await page.getByTestId("export-json").click();
  const jsonFile = await jsonDownload;
  const jsonText = await readFile((await jsonFile.path()) ?? "", "utf8");
  expect(jsonText).toContain('"app": "kanquill"');

  const csvDownload = page.waitForEvent("download");
  await openDataMenu(page);
  await page.getByTestId("export-csv").click();
  const csvFile = await csvDownload;
  const csvText = await readFile((await csvFile.path()) ?? "", "utf8");
  expect(csvText).toContain("ID,Title,Description,Status");
  expect(csvText).toContain("OPS-101");

  await openDataMenu(page);
  await page.getByTestId("import-json").click();
  await page.getByTestId("import-input").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{not json"),
  });
  await expect(page.getByTestId("import-error")).toBeVisible();
  await expect(page.getByTestId("task-OPS-101")).toBeVisible();
  await page.keyboard.press("Escape");

  await openDataMenu(page);
  await page.getByTestId("import-json").click();
  await page.getByTestId("import-input").setInputFiles({
    name: "board.json",
    mimeType: "application/json",
    buffer: Buffer.from(jsonText),
  });
  await page.getByTestId("import-replace").click();
  await expect(page.getByTestId("task-OPS-101")).toBeVisible();

  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.getByTestId("app-ready")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByTestId("select-OPS-101").check();
  await page.getByTestId("select-all-visible").click();
  await page.getByTestId("bulk-delete").click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("empty-board")).toBeVisible();
  await openDataMenu(page);
  await page.getByTestId("reset-demo").click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("task-OPS-101")).toBeVisible();
});
