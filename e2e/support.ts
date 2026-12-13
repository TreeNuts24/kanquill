import { expect, type Page } from "@playwright/test";

export function watchPage(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin !== "http://127.0.0.1:8080") return;
    if (response.status() >= 400) problems.push(`${response.status()} ${url.pathname}`);
  });
  return problems;
}

export async function freshBoard(page: Page) {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("kanquill.v1"));
  await page.reload();
  await expect(page.getByTestId("app-ready")).toBeVisible();
  await expect(page.getByTestId("portfolio-banner")).toContainText(
    "Portfolio concept · fictional sample data · saved locally in your browser",
  );
}

export async function noPageOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}
