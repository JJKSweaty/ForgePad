import { expect, it } from "vitest";
import { practiceStarters } from "./starterFiles";
import type { Question } from "./api";

const bank = Object.values(
  import.meta.glob<Question>("../../questions/*.json", {
    eager: true,
    import: "default",
  }),
).filter((q) => q.type === "coding" || q.type === "debugging");

it("every executable seed opens with a function body, not a header-only exercise", () => {
  expect(bank.length).toBeGreaterThanOrEqual(16);
  const repaired = [];
  for (const q of bank) {
    const draft = { files: q.starter_files, answer: "" };
    const [reset, opened] = practiceStarters(q, draft);
    expect(opened.files).toEqual(reset.starter_files);
    const sources = Object.entries(opened.files)
      .filter(([name]) => /\.(?:c|cc|cpp)$/.test(name))
      .map(([, body]) => body)
      .join("\n");
    expect(sources, q.id).toMatch(/\w+\s*\([^;{}]*\)\s*\{/);
    if (q !== reset) {
      repaired.push(q.id);
      const saved = { ...draft, updated_at: "2026-01-01" };
      expect(practiceStarters(q, saved)[1]).toBe(saved);
      const work = {
        ...draft,
        files: { ...draft.files, "exercise.c": "// my work" },
      };
      expect(practiceStarters(q, work)[1]).toBe(work);
      expect(practiceStarters({ ...q, version: 2 }, draft)[1]).toBe(draft);
      expect(q.starter_files["exercise.c"]).toContain(
        "Implement the declared function",
      );
    }
  }
  expect(repaired.sort()).toEqual([
    "align-up",
    "debounce-state",
    "reverse-bits",
  ]);
});
