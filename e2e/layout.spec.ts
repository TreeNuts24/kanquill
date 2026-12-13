import { expect, test, type Page } from "@playwright/test";
import { freshBoard, noPageOverflow, watchPage } from "./support";

test.beforeEach(async ({ page }) => {
  const problems = watchPage(page);
  await freshBoard(page);
  (page as unknown as { __problems?: string[] }).__problems = problems;
});

test.afterEach(async ({ page }) => {
  const problems = (page as unknown as { __problems?: string[] }).__problems ?? [];
  expect(problems, problems.join("\n")).toEqual([]);
});

async function box(page: Page, testId: string) {
  const result = await page.getByTestId(testId).boundingBox();
  expect(result, testId).toBeTruthy();
  return result!;
}

test("cards sit above the fold and chrome stays compact", async ({ page }) => {
  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
  await noPageOverflow(page);
  const search = await box(page, "search-input");
  expect(search.width).toBeGreaterThanOrEqual(200);

  if (viewport.width >= 1200) {
    const header = await box(page, "app-header");
    expect(header.height).toBeLessThanOrEqual(72);
    const done = await box(page, "column-done");
    expect(done.x).toBeGreaterThanOrEqual(0);
    expect(done.x + done.width).toBeLessThanOrEqual(viewport.width + 1);
    const backlogCard = await box(page, "task-OPS-101");
    const doneCard = await box(page, "task-OPS-105");
    expect(backlogCard.y + 8).toBeLessThan(viewport.height);
    expect(doneCard.y + 8).toBeLessThan(viewport.height);
    expect(backlogCard.width).toBeGreaterThan(160);
  }

  if (viewport.width <= 420) {
    const header = await box(page, "app-header");
    expect(header.height).toBeLessThanOrEqual(110);
    const card = await box(page, "task-OPS-101");
    expect(card.y + 8).toBeLessThan(viewport.height);
    await expect(page.getByTestId("column-tab-backlog")).toBeVisible();
    await expect(page.getByTestId("column-in_progress")).toHaveCount(0);
    const doneTab = await box(page, "column-tab-done");
    expect(doneTab.x).toBeGreaterThanOrEqual(0);
    expect(doneTab.x + doneTab.width).toBeLessThanOrEqual(viewport.width + 1);
    const skip = await page.getByRole("link", { name: "Skip to tasks" }).boundingBox();
    expect(skip === null || (skip.width <= 2 && skip.height <= 2)).toBe(true);
    for (const name of ["Resume", "Contact"]) {
      const link = await page.getByRole("link", { name }).boundingBox();
      expect(link?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(link?.width ?? 0).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId("view-list").click();
    const title = await box(page, "open-OPS-101");
    expect(title.height).toBeGreaterThanOrEqual(44);
  }

  if (viewport.width >= 768 && viewport.width < 1024) {
    const header = await box(page, "app-header");
    expect(header.height).toBeLessThanOrEqual(110);
    const backlog = await box(page, "column-backlog");
    const progress = await box(page, "column-in_progress");
    const review = await box(page, "column-in_review");
    expect(Math.abs(backlog.y - progress.y)).toBeLessThan(12);
    expect(progress.x).toBeGreaterThan(backlog.x + 200);
    expect(review.y).toBeGreaterThan(backlog.y + 40);
    expect(backlog.width).toBeGreaterThan(250);
  }
});

test("320px search stays usable without page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await noPageOverflow(page);
  const search = await box(page, "search-input");
  expect(search.width).toBeGreaterThanOrEqual(200);
  const header = await box(page, "app-header");
  expect(header.height).toBeLessThanOrEqual(110);
  const doneTab = await box(page, "column-tab-done");
  expect(doneTab.x).toBeGreaterThanOrEqual(0);
  expect(doneTab.x + doneTab.width).toBeLessThanOrEqual(321);
  const card = await box(page, "task-OPS-101");
  expect(card.y + 8).toBeLessThan(640);
});

test("switching views does not mark an unchanged saved view", async ({ page }) => {
  await page.getByTestId("view-list").click();
  await page.getByTestId("view-calendar").click();
  await page.getByTestId("view-insights").click();
  await page.getByTestId("view-board").click();
  await expect(page.getByTestId("view-modified")).toHaveCount(0);
});

test("corrupt local storage restores the demo board", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("kanquill.v1", "{"));
  await page.reload();
  await expect(page.getByTestId("app-ready")).toBeVisible();
  await expect(page.getByTestId("notice")).toContainText(/unreadable|demo/i);
  await expect(page.getByTestId("task-OPS-101")).toBeVisible();
});
