import { useState } from "react";
import { defaultLibraryFilters } from "./libraryFilters";
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QuestionBank as ControlledQuestionBank } from "./QuestionBank";
import { ProgressPage } from "./ProgressPage";
import { RoadmapsPage } from "./RoadmapsPage";
import { TestCasesEditor } from "./TestCasesEditor";
import { calendarDate, questionAction } from "./learning";
import type { Progress, Question } from "./api";
const { api, post } = vi.hoisted(() => ({ api: vi.fn(), post: vi.fn() }));
vi.mock("./api", async (original) => ({
  ...(await original<object>()),
  api,
  post,
}));
function QuestionBank(
  props: Omit<
    React.ComponentProps<typeof ControlledQuestionBank>,
    "filters" | "onFiltersChange"
  >,
) {
  const [filters, onFiltersChange] = useState(defaultLibraryFilters);
  return (
    <ControlledQuestionBank
      {...props}
      filters={filters}
      onFiltersChange={onFiltersChange}
    />
  );
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const question = {
  id: "alignment",
  version: 2,
  title: "DMA alignment",
  description: "Handle overflowing addresses",
  topics: ["memory", "DMA"],
  type: "coding",
  language: "c",
  difficulty: "intermediate",
  duration_minutes: 30,
} as Question;
it("filters, searches, resumes the pinned draft and keeps row controls independent", async () => {
  const user = userEvent.setup(),
    open = vi.fn(),
    refresh = vi.fn().mockResolvedValue(undefined);
  render(
    <QuestionBank
      questions={[
        { ...question, progress_status: "in_progress", draft_version: 1 },
        {
          ...question,
          id: "interrupts",
          title: "Interrupt priorities",
          description: "Configure interrupt ordering",
          topics: ["interrupts"],
          progress_status: "not_started",
        },
      ]}
      onPractice={open}
      refresh={refresh}
    />,
  );
  await user.selectOptions(
    screen.getByLabelText("Progress status"),
    "in_progress",
  );
  expect(screen.getByRole("status").textContent).toBe("1 question");
  await user.click(
    screen.getByRole("button", { name: "Bookmark DMA alignment" }),
  );
  expect(open).not.toHaveBeenCalled();
  expect(api).toHaveBeenCalledWith(
    "/questions/alignment",
    expect.objectContaining({ method: "PATCH" }),
  );
  await user.click(
    screen.getByRole("button", { name: "Actions for DMA alignment" }),
  );
  await user.click(await screen.findByRole("button", { name: "Archive" }));
  expect(open).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole("button", { name: "Resume DMA alignment" }),
  );
  expect(open).toHaveBeenCalledWith("alignment", 1);
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  await user.keyboard("/");
  expect(document.activeElement).toBe(
    screen.getByLabelText("Search questions"),
  );
  await user.type(screen.getByLabelText("Search questions"), "overflowing");
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toBe("1 question"),
  );
  expect(
    screen.queryByRole("button", { name: "Start Interrupt priorities" }),
  ).toBeNull();
});
it("routes Resume to the saved mock interview without creating a session", async () => {
  const onSession = vi.fn();
  render(
    <QuestionBank
      questions={[
        { ...question, progress_status: "in_progress", session_id: "existing" },
      ]}
      onPractice={vi.fn()}
      onSession={onSession}
      refresh={async () => {}}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Resume DMA alignment" }),
  );
  expect(onSession).toHaveBeenCalledWith("existing");
  expect(post).not.toHaveBeenCalled();
  expect(questionAction({ ...question, progress_status: "needs_review" })).toBe(
    "Practice again",
  );
});
const progress: Progress = {
  attempts: [
    {
      id: "a1",
      question_id: "alignment",
      title: "DMA alignment",
      created_at: "2026-10-16T09:08:00Z",
      question_version: 1,
      language: "c",
      type: "coding",
      result: { status: "failed" },
    },
    {
      id: "a0",
      question_id: "alignment",
      title: "DMA alignment",
      created_at: "2026-10-15T09:08:00Z",
      question_version: 1,
      result: { status: "passed" },
    },
  ],
  due_reviews: [
    {
      question_id: "alignment",
      title: "DMA alignment",
      topics: ["memory"],
      previous_result: "failed",
      reason: "Revisit the previous assessment",
      last_attempted_at: "2026-10-16T09:08:00Z",
    },
  ],
  weak_topics: [{ topic: "memory", needs_review: 1, evidence_ids: ["a1"] }],
  goals: [{ id: "g1", title: "Study bounds", status: "active" }],
  summary: {
    attempts: 2,
    passed_attempts: 1,
    completed_questions: 1,
    due_reviews: 1,
  },
};
it("fetches exact attempt evidence on demand and supports targeted practice and goal edits", async () => {
  const user = userEvent.setup(),
    browse = vi.fn(),
    practice = vi.fn(),
    refresh = vi.fn().mockResolvedValue(undefined);
  api.mockResolvedValue({
    ...progress.attempts[0],
    files: { "main.c": "// immutable submitted code" },
    result: { status: "failed", tests: [{ name: "bounds", status: "failed" }] },
  });
  render(
    <ProgressPage
      progress={progress}
      questions={[question]}
      refresh={refresh}
      onPractice={practice}
      onBrowse={browse}
      onDashboard={vi.fn()}
    />,
  );
  expect(api).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole("button", { name: /memory.*1 unsuccessful/ }),
  );
  expect(browse).toHaveBeenCalledWith("memory");
  await user.click(screen.getAllByRole("button", { name: "View attempt" })[0]);
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText("// immutable submitted code");
  expect(api).toHaveBeenCalledWith("/attempts/a1");
  expect(
    within(dialog).getByText("No AI feedback saved for this attempt."),
  ).toBeTruthy();
  await user.click(
    within(dialog).getByRole("button", { name: "Practice this version again" }),
  );
  expect(practice).toHaveBeenCalledWith("alignment", 1);
  await user.click(
    within(dialog).getByRole("button", { name: "Close dialog" }),
  );
  await user.click(
    screen.getByRole("button", { name: "Edit goal Study bounds" }),
  );
  await user.selectOptions(
    screen.getByLabelText("Linked question"),
    "alignment",
  );
  await user.click(screen.getByRole("button", { name: "Save goal" }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/goals/g1",
      expect.objectContaining({
        method: "PATCH",
        body: expect.stringContaining('"question_id":"alignment"'),
      }),
    ),
  );
  expect(
    screen.queryByRole("button", { name: "Reset practice data" }),
  ).toBeNull();
});
it("handles detail loading errors without discarding saved history", async () => {
  api.mockRejectedValue(new Error("Storage unavailable"));
  render(
    <ProgressPage
      progress={progress}
      questions={[question]}
      refresh={async () => {}}
      onPractice={vi.fn()}
      onBrowse={vi.fn()}
      onDashboard={vi.fn()}
    />,
  );
  await userEvent.click(
    screen.getAllByRole("button", { name: "View attempt" })[0],
  );
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Storage unavailable",
  );
  expect(
    screen.getByRole("heading", { name: /Attempt history/, hidden: true }),
  ).toBeTruthy();
});
it("edits edge-case coverage while keeping every test visible", async () => {
  const change = vi.fn();
  render(
    <TestCasesEditor
      tests={[
        {
          id: "test",
          name: "Bounds",
          visibility: "hidden",
          category: "boundary",
          stdin: "0",
          expected_stdout: "0",
        },
      ]}
      onChange={change}
    />,
  );
  await userEvent.selectOptions(screen.getByLabelText("Coverage"), "negative");
  expect(change).toHaveBeenCalledWith([
    expect.objectContaining({
      id: "test",
      visibility: "public",
      category: "negative",
    }),
  ]);
});

it("filters since a calendar day in the displayed profile timezone, including midnight", () => {
  localStorage.setItem("forgepad.v2.timezone", "America/Toronto");
  const attempts = [
    ...Array.from({ length: 6 }, (_, i) => ({
      ...progress.attempts[0],
      id: `previous-${i}`,
      title: `October 16 attempt ${i}`,
      created_at: `2026-10-17T03:59:${String(54 + i).padStart(2, "0")}Z`,
    })),
    {
      ...progress.attempts[0],
      id: "midnight",
      title: "At midnight",
      created_at: "2026-10-17T04:00:00Z",
      duration_seconds: 0,
    },
    {
      ...progress.attempts[0],
      id: "after",
      title: "After midnight",
      created_at: "2026-10-17T04:00:01Z",
    },
  ];
  render(
    <ProgressPage
      progress={{ ...progress, attempts }}
      questions={[question]}
      refresh={async () => {}}
      onPractice={vi.fn()}
      onBrowse={vi.fn()}
      onDashboard={vi.fn()}
    />,
  );
  expect(screen.queryByLabelText("Attempts since")).toBeNull();
  expect(screen.getByLabelText("Attempt date range")).toHaveProperty(
    "value",
    "all",
  );
  fireEvent.change(screen.getByLabelText("Attempt date range"), {
    target: { value: "since" },
  });
  fireEvent.change(screen.getByLabelText("Attempts since"), {
    target: { value: "2026-10-17" },
  });
  expect(document.querySelectorAll(".history-table tbody tr")).toHaveLength(2);
  expect(screen.queryByText("October 16 attempt 0")).toBeNull();
  expect(screen.getByText("At midnight")).toBeTruthy();
  expect(
    screen.getByText(/Since 2026-10-17 \(inclusive\).*America\/Toronto/),
  ).toBeTruthy();
  expect(screen.getByText("Not recorded")).toBeTruthy();
  expect(screen.getByText("0 min")).toBeTruthy();
  expect(document.querySelector(".history-table time")?.textContent).toContain(
    "Oct 17, 2026",
  );
  fireEvent.change(screen.getByLabelText("Attempts since"), {
    target: { value: "2026-10-18" },
  });
  expect(screen.getByText("No attempts match these filters.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(document.querySelectorAll(".history-table tbody tr")).toHaveLength(8);
  expect(screen.queryByLabelText("Attempts since")).toBeNull();
  localStorage.removeItem("forgepad.v2.timezone");
});

it.each([
  ["2026-03-08T04:59:59Z", "2026-03-07"],
  ["2026-03-08T05:00:00Z", "2026-03-08"],
  ["2026-03-09T03:59:59Z", "2026-03-08"],
  ["2026-03-09T04:00:00Z", "2026-03-09"],
  ["2026-11-01T03:59:59Z", "2026-10-31"],
  ["2026-11-01T04:00:00Z", "2026-11-01"],
  ["2026-11-01T05:30:00Z", "2026-11-01"],
  ["2026-11-01T06:30:00Z", "2026-11-01"],
  ["2026-11-02T04:59:59Z", "2026-11-01"],
  ["2026-11-02T05:00:00Z", "2026-11-02"],
])("keeps daylight-saving calendar dates for %s", (timestamp, expected) => {
  expect(calendarDate(timestamp, "America/Toronto")).toBe(expected);
});

it("keeps current progress and historical completion distinct when filtering and opening questions", async () => {
  const onPractice = vi.fn();
  render(
    <QuestionBank
      questions={[
        {
          ...question,
          id: "done",
          title: "Completed exercise",
          progress_status: "completed",
          has_completed: true,
        },
        {
          ...question,
          id: "review",
          title: "Review exercise",
          progress_status: "needs_review",
          has_completed: true,
        },
        {
          ...question,
          id: "draft",
          title: "Draft exercise",
          progress_status: "in_progress",
          draft_version: 1,
        },
        {
          ...question,
          id: "new",
          title: "Untouched exercise",
          progress_status: "not_started",
        },
      ]}
      onPractice={onPractice}
      refresh={async () => {}}
    />,
  );
  const done = screen.getByRole("button", { name: "Retry Completed exercise" });
  expect(
    document.getElementById(done.getAttribute("aria-describedby")!)
      ?.textContent,
  ).toBe("Completed");
  const review = screen.getByRole("button", {
    name: "Practice again Review exercise",
  });
  expect(
    document.getElementById(review.getAttribute("aria-describedby")!)
      ?.textContent,
  ).toContain("Needs review");
  expect(
    document.getElementById(review.getAttribute("aria-describedby")!)
      ?.textContent,
  ).toContain("Previously completed");
  await userEvent.selectOptions(
    screen.getByLabelText("Progress status"),
    "completed",
  );
  expect(screen.getByRole("status").textContent).toBe("1 question");
  expect(
    screen.queryByRole("button", { name: "Practice again Review exercise" }),
  ).toBeNull();
  await userEvent.click(done);
  expect(onPractice).toHaveBeenCalledWith("done", undefined);
});

it("includes the duration boundary and removes the limit independently", async () => {
  const user = userEvent.setup();
  render(
    <QuestionBank
      questions={[
        question,
        { ...question, id: "quick", title: "ISR", duration_minutes: 15 },
      ]}
      onPractice={vi.fn()}
      refresh={vi.fn()}
    />,
  );
  await user.selectOptions(screen.getByLabelText("Practice time limit"), "15");
  expect(screen.getByRole("status").textContent).toBe("1 question");
  expect(screen.getByRole("button", { name: "Start ISR" })).toBeTruthy();
  await user.click(
    screen.getByRole("button", { name: "Remove filter Up to 15 min" }),
  );
  expect(screen.getByRole("status").textContent).toBe("2 questions");
});

it("discards validation responses when the package changes before validation finishes", async () => {
  const user = userEvent.setup();
  let resolve!: (value: unknown) => void;
  post.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  render(
    <QuestionBank
      questions={[question]}
      onPractice={vi.fn()}
      refresh={vi.fn()}
    />,
  );
  await user.click(screen.getByLabelText("Library actions"));
  await user.click(await screen.findByText("Import questions"));
  const input = await screen.findByLabelText("Question JSON");
  fireEvent.change(input, { target: { value: '{"id":"before"}' } });
  await user.click(screen.getByText("Validate package"));
  expect(post).toHaveBeenCalledWith("/imports/validate", {
    question: { id: "before" },
  });
  fireEvent.change(input, { target: { value: '{"id":"after"}' } });
  resolve({ valid: true, token: "earlier", errors: [] });
  await screen.findByText("Validate package");
  expect(screen.queryByText("Confirm and publish")).toBeNull();
});

it("jumps to a roadmap chapter without losing direct exercise actions", async () => {
  const user = userEvent.setup();
  const practice = vi.fn();
  api.mockResolvedValueOnce({
    due_reviews: [],
    roadmaps: [
      {
        id: "complete-firmware-interview",
        title: "Complete firmware",
        description: "Practice one chapter at a time.",
        total: 2,
        solved: 0,
        mastered: 0,
        completion_percent: 0,
        mastery_rule: "Repeat the work to improve.",
        steps: [
          {
            question_id: "volatile-atomicity",
            title: "Volatile access",
            topics: ["C"],
            status: "not_started",
            available: true,
            order: 1,
          },
          {
            question_id: "timer-rollover",
            title: "Timer rollover",
            topics: ["Timer"],
            status: "not_started",
            available: true,
            order: 2,
          },
        ],
      },
    ],
  });
  render(
    <RoadmapsPage questions={[]} onPractice={practice} onInterview={vi.fn()} />,
  );
  const index = await screen.findByRole("navigation", {
    name: "Chapters on this path",
  });
  await user.click(
    within(index).getByRole("button", { name: "Time and state machines" }),
  );
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Time and state machines" }),
  );
  await user.click(screen.getByRole("button", { name: /Timer rollover/ }));
  expect(practice).toHaveBeenCalledWith("timer-rollover", undefined);
});

it("uses the direct JSON import entry, recovers discarded-dialog text, and publishes only after preview", async () => {
  const user = userEvent.setup();
  localStorage.removeItem("forgepad.authoring.import.v1");
  post
    .mockResolvedValueOnce({
      valid: true,
      token: "checked",
      question,
      errors: [],
    })
    .mockResolvedValueOnce({});
  const refresh = vi.fn().mockResolvedValue(undefined);
  render(
    <QuestionBank questions={[]} onPractice={vi.fn()} refresh={refresh} />,
  );
  const entry = screen.getByRole("button", { name: "Add question" });
  entry.focus();
  await user.keyboard("{Enter}");
  const source = screen.getByLabelText("Question JSON");
  expect(document.activeElement).toBe(source);
  fireEvent.change(source, { target: { value: "not a package" } });
  await user.keyboard("{Control>}{Enter}{/Control}");
  expect(await screen.findByText(/This is not valid JSON/)).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
  const text = '{"id":"checked-question"}';
  fireEvent.change(source, { target: { value: text } });
  await user.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(entry));
  await user.keyboard("{Enter}");
  expect(
    (screen.getByLabelText("Question JSON") as HTMLTextAreaElement).value,
  ).toBe(text);
  await user.keyboard("{Control>}{Enter}{/Control}");
  const preview = await screen.findByRole("heading", {
    name: "Validation passed",
  });
  expect(document.activeElement).toBe(preview);
  expect(post).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "Confirm and publish" }));
  expect(
    await screen.findByRole("heading", { name: "Question published" }),
  ).toBeTruthy();
  expect(post).toHaveBeenLastCalledWith("/imports/publish", {
    token: "checked",
  });
  expect(localStorage.getItem("forgepad.authoring.import.v1")).toBeNull();
  expect(refresh).toHaveBeenCalledTimes(1);
});
