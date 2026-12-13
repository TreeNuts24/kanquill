import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { freshBoard } from "./support";

const views = ["board", "list", "calendar", "insights"] as const;

for (const theme of ["light", "dark"] as const) {
  test(`axe ${theme} views, create, and drawer`, async ({ page }) => {
    await freshBoard(page);
    if (theme === "dark") {
      await page.getByTestId("theme-toggle").click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    }
    for (const view of views) {
      await page.getByTestId(`view-${view}`).click();
      await expectNoViolations(page, `${theme} ${view}`);
    }
    await page.getByTestId("new-task-button").click();
    await expect(page.getByTestId("create-dialog")).toBeVisible();
    await expectNoViolations(page, `${theme} create`);
    await page.keyboard.press("Escape");
    await page.getByTestId("view-board").click();
    await page.getByTestId("open-OPS-101").click();
    await expect(page.getByTestId("drawer")).toBeVisible();
    await expectNoViolations(page, `${theme} drawer`);
  });
}

async function expectNoViolations(page: import("@playwright/test").Page, label: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const summary = results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} :: ${violation.nodes
        .slice(0, 3)
        .map((node) => node.target.join(" "))
        .join(" | ")}`,
  );
  expect(summary, label).toEqual([]);
}
