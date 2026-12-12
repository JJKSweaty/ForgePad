import { expect, test } from "@playwright/test";

// The Playwright project uses an isolated workspace, never a deployed library.
test("a reviewed JSON package opens the actual starter and never the reference", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Practice").click();
  await expect(button("Add question")).toHaveClass(/primary/);
  await expect(button("Import JSON")).toHaveCount(0);
  await button("Add question").click();
  await expect(
    page.getByRole("dialog", { name: "Import a question" }),
  ).toBeVisible();
  const dialog = page.getByRole("dialog");
  const source = dialog.getByLabel("Question JSON");
  await dialog.getByText("Generate an authoring prompt").click();
  await dialog.getByLabel("Question idea").fill("Preserve a named sensor API");
  await button("Generate prompt").click();
  const prompt = dialog.getByLabel("Generated authoring prompt");
  await expect(prompt).toHaveValue(/sensor\.c/);
  await expect(prompt).toHaveValue(/JSON SCHEMA/);
  await dialog.getByText("Generate an authoring prompt").click();
  await button("C function").click();
  await expect(source).toHaveValue(/limit_sample/);
  const data = JSON.parse(await source.inputValue());
  data.id = "import-demo-" + Date.now();
  const endpoint = "/api/questions/" + data.id;
  const publish = button("Confirm and publish");
  await source.fill(
    JSON.stringify({
      ...data,
      starter_files: { "sensor.h": data.starter_files["sensor.h"] },
    }),
  );
  await button("Validate package").click();
  await expect(dialog.getByRole("alert")).toContainText("starter_files");
  await expect(publish).toHaveCount(0);
  await source.fill(JSON.stringify({ ...data, difficulty: "not-a-level" }));
  await button("Validate package").click();
  await expect(dialog.getByRole("alert")).toContainText("difficulty");
  await expect(publish).toHaveCount(0);
  await source.fill(JSON.stringify(data));
  await button("Validate package").click();
  await expect(publish).toBeVisible({ timeout: 80000 });
  await dialog.getByText("Starter · sensor.c").click();
  await expect(dialog.locator("pre").first()).toContainText(
    "uint8_t limit_sample(uint8_t value)",
  );
  await expect(dialog.locator(".validation-preview")).not.toContainText(
    "value > 200u",
  );
  expect((await page.request.get(endpoint)).ok()).toBe(false);
  await publish.click();
  await button("Open question").click();
  await expect(
    page.getByRole("tab", { name: "sensor.c", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".monaco-editor .view-lines")).toContainText(
    "limit_sample",
  );
  await expect(page.locator(".monaco-editor .view-lines")).not.toContainText(
    "200u",
  );
  await page.getByRole("tab", { name: "sensor.h", exact: true }).click();
  await expect(page.locator(".monaco-editor .view-lines")).toContainText(
    "SENSOR_H",
  );
  const candidate = await (await page.request.get(endpoint)).json();
  expect(candidate.starter_files).toEqual(data.starter_files);
  expect(candidate.reference_solution).toBeUndefined();
  expect(candidate.solution_notes).toBeUndefined();
  await page.reload();
  const reopened = await (
    await page.request.get("/api/drafts/" + data.id)
  ).json();
  expect(reopened.files).toEqual(data.starter_files);
});

test("a theory prompt stays independent and the approved example opens a written workspace", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Practice", exact: true }).click();
  await page.getByRole("button", { name: "Add question" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Generate an authoring prompt").click();
  await dialog
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("theory");
  await expect(dialog.getByLabel("Language")).toHaveValue("independent");
  await dialog.getByLabel("Question idea").fill("UART traffic");
  await dialog.getByRole("button", { name: "Generate prompt" }).click();
  const prompt = dialog.getByLabel("Generated authoring prompt");
  await expect(prompt).toHaveValue(/independent/);
  await dialog.getByLabel("Question idea").fill("A different idea");
  await expect(prompt).toHaveCount(0);
  await dialog.getByRole("button", { name: "Theory", exact: true }).click();
  const source = dialog.getByLabel("Question JSON");
  await expect(source).toHaveValue(/sample-uart-backpressure/);
  const data = JSON.parse(await source.inputValue());
  data.id = "import-written-" + Date.now();
  await source.fill(JSON.stringify(data));
  await dialog.getByRole("button", { name: "Validate package" }).click();
  await dialog.getByRole("button", { name: "Confirm and publish" }).click();
  await dialog.getByRole("button", { name: "Open question" }).click();
  await page
    .getByLabel("Written response")
    .fill("Account for ten serial bits per frame.");
  await expect(page.getByLabel("Written response")).toHaveValue(
    /ten serial bits/,
  );
});
