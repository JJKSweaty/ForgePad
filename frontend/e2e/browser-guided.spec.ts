import { test, expect } from "@playwright/test";
test("web keeps prepared hints and guided interviews without local inference", async ({
  page,
}) => {
  const forbidden: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      /\/(coach|speech|settings\/(models|openrouter|speech|audio)|v1\/chat|api\/generate)(\/|$)/.test(
        url.pathname,
      ) ||
      ["11434", "1234"].includes(url.port)
    )
      forbidden.push(url.pathname);
  });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const absent = async () =>
    expect(page.locator("body")).not.toContainText(
      /local model|Ollama|Ask coach|Help me reason|Configure AI|Clean up transcript|Interview & AI/i,
    );
  await button("Settings").click();
  await expect(
    page.getByRole("heading", { name: "General", exact: true }),
  ).toBeVisible();
  await absent();
  await button("Practice").click();
  await page.getByLabel("Question type").selectOption("theory");
  await page
    .locator(".library-row")
    .first()
    .locator(".row-open-target")
    .click();
  await page.getByLabel("Written response").fill("Keep the interrupt short.");
  await absent();
  await page.getByRole("tab", { name: "Hints", exact: true }).click();
  await page.locator("summary").filter({ hasText: "Hint 1" }).first().click();
  await absent();
  await button("Mock Interview").click();
  await expect(
    page.getByText("Guided interview mode", { exact: true }),
  ).toBeVisible();
  await absent();
  await button("Start session").click();
  await page
    .getByLabel("Interview response")
    .fill("First establish the constraints.");
  await absent();
  await button("Send response").click();
  await expect(page.locator(".transcript")).toContainText(
    "First establish the constraints.",
  );
  const before = await page.locator(".session-stages .active").innerText();
  await button("Next stage").click();
  await expect(page.locator(".session-stages .active")).not.toHaveText(before);
  await button("Finish session").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Finish session" })
    .click();
  await page.getByRole("tab", { name: "Session replay" }).click();
  await expect(
    page.getByRole("slider", { name: "Replay position" }),
  ).toBeVisible();
  await absent();
  expect(forbidden).toEqual([]);
});
