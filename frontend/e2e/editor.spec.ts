import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const modifier = process.platform === "darwin" ? "Meta" : "Control";
test("Practice is compact, uses readable neutral surfaces, and closes from the upper left", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Practice", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Question Library" }),
  ).toBeVisible();
  await expect(page.getByLabel("Progress status")).toBeVisible();
  await expect(page.getByText("Local workspace", { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByText("Saved on this Mac", { exact: true }),
  ).toHaveCount(0);
  const close = await page
    .getByRole("button", { name: "Hide sidebar" })
    .boundingBox();
  expect(close!.x).toBeLessThan(60);
  expect(close!.y).toBeLessThan(80);
  expect(close!.width).toBeGreaterThanOrEqual(44);
  expect(close!.height).toBeGreaterThanOrEqual(44);
  for (const theme of ["light", "dark"]) {
    if (theme === "dark")
      await page.getByRole("button", { name: "Use dark appearance" }).click();
    const brand = (await page
      .getByRole("button", { name: "BitReady dashboard" })
      .boundingBox())!;
    expect(brand.x).toBeGreaterThanOrEqual(close!.x + close!.width + 8);
    const settings = (await page
      .getByRole("button", { name: "Settings", exact: true })
      .boundingBox())!;
    const appearance = (await page
      .getByRole("button", { name: /Use .* appearance/ })
      .boundingBox())!;
    expect(Math.abs(settings.y - appearance.y)).toBeLessThanOrEqual(1);
    expect(appearance.width).toBeGreaterThanOrEqual(44);
    expect(appearance.x).toBeGreaterThanOrEqual(settings.x + settings.width);
    await page.locator(".sidebar").screenshot({
      path: testInfo.outputPath(`sidebar-${theme}.png`),
      animations: "disabled",
    });
    const contrast = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      const rgb = (token: string) =>
        style
          .getPropertyValue(token)
          .trim()
          .replace("#", "")
          .match(/.{2}/g)!
          .map((part) => parseInt(part, 16) / 255);
      const luminance = (token: string) =>
        rgb(token)
          .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
          .reduce(
            (sum, value, index) =>
              sum + value * [0.2126, 0.7152, 0.0722][index],
            0,
          );
      const a = luminance("--muted"),
        b = luminance("--bg");
      const neutral = rgb("--bg");
      return {
        ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
        tint: Math.max(...neutral) - Math.min(...neutral),
      };
    });
    expect(contrast.ratio).toBeGreaterThanOrEqual(4.5);
    expect(contrast.tint).toBe(0);
    // Theme changes animate controls briefly; assert their final text contrast too.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const ratio = (element: Element) => {
            const s = getComputedStyle(element),
              lum = (color: string) =>
                color
                  .match(/[\d.]+/g)!
                  .slice(0, 3)
                  .map((x) => Number(x) / 255)
                  .map((c) =>
                    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
                  )
                  .reduce(
                    (sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i],
                    0,
                  );
            const a = lum(s.color),
              b = lum(s.backgroundColor);
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          };
          return Math.min(
            ...[
              ...document.querySelectorAll(
                ".sidebar .nav-item.active,.library-page button.primary",
              ),
            ].map(ratio),
          );
        }),
      )
      .toBeGreaterThanOrEqual(4.5);
    await expect
      .poll(() => page.locator(".library-page button.primary").first().evaluate((button) => {
        const [r, g, b] = getComputedStyle(button)
          .backgroundColor.match(/[0-9.]+/g)!.slice(0, 3).map(Number);
        return Math.max(r, g, b) - Math.min(r, g, b);
      }))
      .toBe(0);
    const inkBlue = await page.evaluate(() => {
      const [r, g, b] = getComputedStyle(document.documentElement)
        .getPropertyValue("--accent").trim().slice(1).match(/.{2}/g)!
        .map((channel) => parseInt(channel, 16));
      return b > g && g > r && b - r <= 55;
    });
    expect(inkBlue).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`practice-${theme}.png`),
      fullPage: true,
    });
  }
});
async function openEditor(page: Page) {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Practice", exact: true })
    .click();
  await page
    .locator(".library-row")
    .filter({ hasText: "Checked alignment for DMA buffers" })
    .locator(".row-open-target")
    .click();
  await expect(
    page.locator(".monaco-editor textarea.inputarea"),
  ).toBeAttached();
}
async function replaceCode(page: Page, code: string) {
  const input = page.locator(".monaco-editor textarea.inputarea");
  await input.focus();
  await input.press(`${modifier}+A`);
  await page.keyboard.insertText(code);
}
async function reopenEditor(page: Page) {
  await page.reload();
  const showSidebar = page.getByRole("button", { name: "Show sidebar" });
  if (await showSidebar.count()) await showSidebar.click();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Practice", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Practice modes" })
    .getByRole("button", { name: "Code workspace" })
    .click();
  await expect(
    page.locator(".monaco-editor textarea.inputarea"),
  ).toBeAttached();
}

test("C autocomplete offers unopened-header identifiers and inserts function snippets", async ({
  page,
}) => {
  await openEditor(page);
  await replaceCode(page, '#include "exercise.h"\nvoid demo(void) {\n    ');
  await page.keyboard.type("ali", { delay: 50 });
  const suggestions = page.locator(".suggest-widget.visible");
  await expect(suggestions).toBeVisible();
  await expect(suggestions).toContainText("align_up");
  await page.keyboard.press("Tab");
  await expect(page.locator(".view-lines")).toContainText("align_up");
  await page.keyboard.insertText(";\n    pri");
  await page.getByRole("button", { name: "Autocomplete", exact: true }).click();
  await expect(suggestions).toBeVisible();
  await expect(suggestions).toContainText("printf");
  await expect(page.locator(".monaco-editor textarea.inputarea")).toBeFocused();
  await expect(suggestions.locator(".monaco-list-row.focused")).toContainText(
    "printf",
  );
  await page.keyboard.press("Tab");
  await expect(page.locator(".view-lines")).toContainText(
    'printf("%s\\n", value)',
  );
  await page.keyboard.press("Escape");
});

test("layout resizes by pointer and keyboard, persists, and fits a narrow screen", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openEditor(page);
  const divider = page.getByRole("separator", { name: "Resize problem pane" });
  const before = await divider.getAttribute("aria-valuenow");
  const bounds = (await divider.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 100);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 100, bounds.y + 100);
  await page.mouse.up();
  await expect(divider).not.toHaveAttribute("aria-valuenow", before!);
  await divider.press("Home");
  await expect(divider).toHaveAttribute("aria-valuenow", "25");
  await divider.press("ArrowRight");
  await page.getByRole("button", { name: "Hide problem", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Problem panel" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }),
  ).toBeHidden();
  await page.screenshot({
    path: testInfo.outputPath("editor-wide.png"),
    fullPage: true,
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Show sidebar" }),
  ).toBeVisible();
  await reopenEditor(page);
  await expect(
    page.getByRole("button", { name: "Show problem" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show problem" }).click();
  await expect(divider).toHaveAttribute("aria-valuenow", "27");
  await page.getByRole("button", { name: "Use dark appearance" }).click();
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(divider).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Run all tests" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("editor-narrow-dark.png"),
    fullPage: true,
  });
});

test("autosaved drafts reopen and checkpoints restore independently with keyboard-safe dialogs", async ({
  page,
}) => {
  await openEditor(page);
  await replaceCode(page, "int checkpoint_value;\n");
  await page
    .getByRole("button", { name: "Save checkpoint", exact: true })
    .click();
  await page.getByRole("button", { name: "More workspace actions" }).click();
  await expect(page.getByText(/^Checkpoint saved:/)).toBeVisible();
  await page.keyboard.press("Escape");
  await replaceCode(page, "int autosaved_value;\n");
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/drafts/align-up")).json()).files[
          "exercise.c"
        ],
    )
    .toBe("int autosaved_value;\n");
  await reopenEditor(page);
  await expect(page.locator(".view-lines")).toContainText("autosaved_value");
  const restore = page.getByRole("button", {
    name: "Restore saved checkpoint",
  });
  await page.getByRole("button", { name: "More workspace actions" }).click();
  await restore.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: "More workspace actions" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "More workspace actions" }).click();
  await restore.click();
  await dialog
    .getByRole("button", { name: "Restore checkpoint to draft" })
    .click();
  await expect(page.locator(".view-lines")).toContainText("checkpoint_value");
  await page.getByRole("button", { name: "More workspace actions" }).click();
  await page.getByRole("button", { name: "Reset to starter files" }).click();
  await dialog
    .getByRole("button", { name: "Reset draft to starter files" })
    .click();
  const editor = page.locator(".view-lines");
  await expect(editor).toContainText("bool align_up");
  await expect(editor).toContainText("return false;");
  await expect(editor).not.toContainText(/checkpoint_value|autosaved_value/);
  await expect
    .poll(async () => {
      const draft = await (await page.request.get("/api/drafts/align-up")).json();
      return draft.files["exercise.c"];
    })
    .toMatch(
      /^#include\s+"exercise\.h"\s+bool align_up\(uint32_t value,\s*uint32_t alignment,\s*uint32_t \*out\)\s*\{\s*\/\* TODO:[^*]*\*\/\s*return false;\s*\}\s*$/,
    );
});

test("execution feedback links compiler locations and clears stale editor markers", async ({
  page,
}) => {
  let mode = "";
  let polls = 0;
  await page.route("**/api/runs{,/**}", async (route) => {
    if (route.request().method() === "POST") {
      mode = route.request().postDataJSON().mode;
      polls = 0;
      await route.fulfill({ json: { id: "diagnostic-run", status: "queued" } });
    } else if (++polls === 1) {
      await route.fulfill({
        json: { id: "diagnostic-run", status: "running" },
      });
    } else {
      await route.fulfill({
        json: {
          id: "diagnostic-run",
          status: "complete",
          result: {
            status: "compile_error",
            passed: 0,
            total: 3,
            tests: [],
            compiler_output:
              "/workspace/exercise.h:3:6: error: expected semicolon",
          },
        },
      });
    }
  });
  await openEditor(page);
  await page.getByRole("button", { name: "Run all tests" }).click();
  await expect(
    page.getByRole("progressbar", { name: "Test execution in progress" }),
  ).toBeVisible();
  const diagnostic = page.getByRole("button", {
    name: /exercise.h:3:6.*expected semicolon/,
  });
  await expect(diagnostic).toBeVisible();
  expect(mode).toBe("run");
  await diagnostic.click();
  await expect(
    page.getByRole("tab", { name: "exercise.h", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".squiggly-error").first()).toBeVisible();
  await page.keyboard.press("Home");
  await page.keyboard.insertText("// diagnostic location\n");
  await expect(
    page.getByText(/Code changed since these results/),
  ).toBeVisible();
  await expect(diagnostic).toBeDisabled();
  await expect(page.locator(".squiggly-error")).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/drafts/align-up")).json()).files[
          "exercise.h"
        ].split("\n")[2],
    )
    .toBe("// diagnostic location");
  await page.getByRole("button", { name: "Submit all tests" }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expect.poll(() => mode).toBe("submit");
  await expect(diagnostic).toBeEnabled();
});

test("C syntax uses distinct colors for functions, types, variables and literals in both themes", async ({
  page,
}, testInfo) => {
  await openEditor(page);
  await replaceCode(
    page,
    '#include <stdint.h>\n// Color regression fixture\nuint32_t colorful(uint32_t value) {\n  const char *label = "ready";\n  return value + 42;\n}\n',
  );
  for (const theme of ["light", "dark"]) {
    if (theme === "dark")
      await page.getByRole("button", { name: "Use dark appearance" }).click();
    await expect
      .poll(() =>
        page.locator(".view-lines").evaluate((root) => {
          const spans = [...root.querySelectorAll("span")];
          const colors = ["colorful", "uint32_t", "value", "return", "42"].map(
            (text) => {
              const token = spans.find(
                (s) => s.textContent?.trim() === text && !s.querySelector("span"),
              );
              return token ? getComputedStyle(token).color : null;
            },
          );
          if (colors.some((color) => !color)) return "waiting for tokens";
          const luminance = (color: string) =>
            color.match(/[\d.]+/g)!.slice(0, 3)
              .map((component) => Number(component) / 255)
              .map((c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
              .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
          const surface = root.closest(".monaco-editor")!.querySelector(".monaco-editor-background")!;
          const bg = luminance(getComputedStyle(surface).backgroundColor);
          return {
            theme: bg > 0.5 ? "light" : "dark",
            distinct: new Set(colors).size,
            readable: colors.every((color) => {
              const fg = luminance(color!);
              return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 4.5;
            }),
          };
        }),
      )
      .toEqual({ theme, distinct: 5, readable: true });
    await page.screenshot({
      path: testInfo.outputPath(`syntax-${theme}.png`),
      fullPage: true,
    });
  }
});

test("compact Results returns keyboard focus to the code without replacing the draft", async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 640 });
  await openEditor(page);
  const input = page.locator(".monaco-editor textarea.inputarea");
  await page.getByRole("button", { name: "Focus editor", exact: true }).click();
  await expect(input).toBeFocused();
  const selectedFile = page
    .getByRole("tablist", { name: "Source files" })
    .locator('[aria-selected="true"]');
  await expect(selectedFile).toHaveText(/exercise\.c/);
  const before = (await (await page.request.get("/api/drafts/align-up")).json())
    .files;
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("// preserve active tab");
  await page.getByRole("button", { name: "Show results", exact: true }).click();
  await page.keyboard.press("Alt+Shift+e");
  await expect(input).toBeFocused();
  await page.keyboard.type(" after results");
  const marker = "// preserve active tab after results";
  await expect(page.locator(".view-lines")).toContainText(marker);
  await expect
    .poll(async () => {
      const saved = (
        await (await page.request.get("/api/drafts/align-up")).json()
      ).files;
      return (
        saved["exercise.c"].includes(marker) &&
        Object.entries(before).every(
          ([file, value]) => file === "exercise.c" || saved[file] === value,
        )
      );
    })
    .toBe(true);
  await reopenEditor(page);
  await expect(selectedFile).toHaveText(/exercise\.c/);
  await expect(page.locator(".view-lines")).toContainText(marker);
  await expect(page).toHaveTitle(/BitReady/);
});
