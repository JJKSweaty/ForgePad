import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

const { api, flush } = vi.hoisted(() => ({ api: vi.fn(), flush: vi.fn() }));
vi.mock("./api", async (original) => ({ ...(await original<object>()), api }));
vi.mock("./drafts", () => ({ flushDrafts: flush }));
vi.mock("./native", () => ({ nativeEvents: async () => () => {} }));
vi.mock("./Dashboard", () => ({ Dashboard: () => <h1>Dashboard content</h1> }));
vi.mock("./Practice", () => ({
  default: ({
    questionId,
    questionVersion,
  }: {
    questionId: string;
    questionVersion?: number;
  }) => (
    <h1>
      {questionId} revision {questionVersion ?? "latest"}
    </h1>
  ),
}));
vi.mock("./Interview", () => ({
  default: () => <h1>Session {sessionStorage.getItem("forgepad.session")}</h1>,
}));

const draft = {
  id: "draft",
  title: "DMA exercise",
  topics: ["DMA"],
  type: "coding",
  progress_status: "in_progress",
  draft_version: 2,
  version: 4,
};
const mock = {
  id: "mock",
  title: "UART mock",
  topics: ["UART"],
  session_id: "session-12",
};
const progress = {
  attempts: [],
  due_reviews: [],
  weak_topics: [],
  goals: [],
  summary: {},
};
const health = { runner: { available: true } };
const defaultResult = (path: string) =>
  path === "/questions"
    ? [draft, mock]
    : path === "/health"
      ? health
      : progress;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  flush.mockResolvedValue(undefined);
  api.mockImplementation(async (path: string) => defaultResult(path));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("does not let one resource's success erase another's error; Retry includes health", async () => {
  let resolveQuestions!: (value: unknown) => void;
  api
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveQuestions = resolve;
        }),
    )
    .mockResolvedValueOnce(progress)
    .mockRejectedValueOnce(new Error("runner offline"));
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText("Runner status: runner offline");
  await act(async () => resolveQuestions([draft, mock]));
  expect(screen.getByText("Runner status: runner offline")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: "Runner ready" });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(api.mock.calls.filter(([path]) => path === "/health")).toHaveLength(2);
});

it("preserves a question draft's pinned revision and an interview's active session from search", async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole("button", { name: "Runner ready" });
  await user.click(screen.getByRole("button", { name: /Search/ }));
  await user.type(screen.getByRole("combobox"), "DMA exercise");
  await user.keyboard("{Enter}");
  await screen.findByRole("heading", { name: "draft revision 2" });
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("main")),
  );
  await user.click(screen.getByRole("button", { name: /Search/ }));
  await user.type(screen.getByRole("combobox"), "UART mock");
  await user.keyboard("{Enter}");
  await screen.findByRole("heading", { name: "Session session-12" });
});

it("keeps keyboard selection in bounds, scrolls the active result, and focuses same-page destinations", async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole("button", { name: "Runner ready" });
  const search = screen.getByRole("button", { name: /Search/ });
  await user.click(search);
  const input = screen.getByRole("combobox");
  expect(document.activeElement).toBe(input);
  await user.keyboard("{ArrowDown}");
  expect(input.getAttribute("aria-activedescendant")).toBe(
    "command-page-roadmaps",
  );
  expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({
    block: "nearest",
  });
  await user.type(input, "no matches please");
  await user.keyboard("{ArrowDown}{ArrowUp}{Enter}");
  expect(input.getAttribute("aria-activedescendant")).toBeNull();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(search));
  await user.click(search);
  await user.type(screen.getByRole("combobox"), "Dashboard");
  await user.keyboard("{Enter}");
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("main")),
  );
});
