import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthoringPage } from "./AuthoringPage";
const { api, post } = vi.hoisted(() => ({ api: vi.fn(), post: vi.fn() }));
vi.mock("./api", async (original) => ({
  ...(await original<object>()),
  api,
  post,
}));
vi.mock("./native", () => ({ native: true }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("stages a complete manual question for editable review without publishing it", async () => {
  const user = userEvent.setup();
  api.mockResolvedValue([]);
  post.mockImplementation(async (_path, body) => ({
    id: "author-draft",
    status: "staged",
    package: body.package,
    errors: [],
  }));
  render(<AuthoringPage questions={[]} refresh={async () => {}} />);
  await user.type(
    screen.getByLabelText("Title", { exact: true }),
    "Explain DMA ownership",
  );
  await user.type(
    screen.getByLabelText("Description", { exact: true }),
    "Reason about ownership boundaries",
  );
  await user.type(
    screen.getByLabelText("Question", { exact: true }),
    "Who owns a DMA buffer before and after completion?",
  );
  await user.type(
    screen.getByLabelText("Topics", { exact: true }),
    "DMA, memory",
  );
  await user.type(
    screen.getByLabelText("What makes a good answer?"),
    "Explain transfer of ownership",
  );
  await user.type(
    screen.getByLabelText("Hints (at least one)"),
    "Track the producer and consumer",
  );
  await user.type(
    screen.getByLabelText("Three technical follow-ups (one per line)"),
    "What if DMA fails?\nWhat about caches?\nWhat about reuse?",
  );
  await user.click(screen.getByRole("button", { name: "Create draft" }));
  expect(post).toHaveBeenCalledWith(
    "/question-drafts",
    expect.objectContaining({
      workflow: "json",
      package: expect.objectContaining({
        description: "Reason about ownership boundaries",
        language: "independent",
        hints: ["Track the producer and consumer"],
        follow_ups: [
          "What if DMA fails?",
          "What about caches?",
          "What about reuse?",
        ],
      }),
    }),
  );
  expect(
    await screen.findByRole("heading", { name: "Review draft" }),
  ).toBeTruthy();
  expect(post.mock.calls.some(([path]) => path.includes("publish"))).toBe(
    false,
  );
});

it("recovers a long manually typed prompt after leaving the composer", async () => {
  api.mockResolvedValue([]);
  const view = render(
    <AuthoringPage questions={[]} refresh={async () => {}} />,
  );
  expect(
    screen.getByText(
      /Required to create a draft: title, question, topics, answer criteria/,
    ),
  ).toBeTruthy();
  expect(
    (screen.getByRole("button", { name: "Create draft" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  const title = screen.getByLabelText("Title", { exact: true });
  const user = userEvent.setup();
  title.focus();
  await user.keyboard("Ownership and memory ordering");
  await user.tab();
  const prompt = screen.getByLabelText("Question", { exact: true });
  expect(document.activeElement).toBe(prompt);
  const long =
    "Who owns the DMA buffer?\n" +
    "State your assumptions and invariants. ".repeat(120);
  fireEvent.change(prompt, { target: { value: long } });
  view.unmount();
  render(<AuthoringPage questions={[]} refresh={async () => {}} />);
  expect(
    (screen.getByLabelText("Question", { exact: true }) as HTMLTextAreaElement)
      .value,
  ).toBe(long);
  expect(
    (screen.getByLabelText("Title", { exact: true }) as HTMLInputElement).value,
  ).toBe("Ownership and memory ordering");
  expect(post).not.toHaveBeenCalled();
});

it("recovers valid fields even if local composer data has the wrong shape", () => {
  api.mockResolvedValue([]);
  localStorage.setItem(
    "forgepad.authoring.composer.v1",
    JSON.stringify({
      form: { title: "Keep this title", prompt: null, type: "coding" },
      inputs: null,
      tests: [null, { id: "bad" }],
      workflow: "unknown",
    }),
  );
  render(<AuthoringPage questions={[]} refresh={async () => {}} />);
  expect(
    (screen.getByLabelText("Title", { exact: true }) as HTMLInputElement).value,
  ).toBe("Keep this title");
  expect(
    (screen.getByLabelText("Question", { exact: true }) as HTMLTextAreaElement)
      .value,
  ).toBe("");
  expect(screen.queryByText("Visible test 1")).toBeNull();
});
