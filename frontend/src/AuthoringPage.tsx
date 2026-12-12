import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  FileJson,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api, download, message, post, readable } from "./api";
import { TestCasesEditor, type AuthoredTest } from "./TestCasesEditor";
import type { Question } from "./api";
import { native } from "./native";
import { DesktopFeature } from "./RoadmapsPage";
import {
  authoringLines,
  authoringRecord,
  clearAuthoringRecovery,
  readAuthoringRecovery,
  readRecoveredText,
  writeAuthoringRecovery,
} from "./questionAuthoringRecovery";
import "./authoring-instrument.css";

const creationRecoveryKey = "forgepad.authoring.composer.v1";
const defaultForm = {
  title: "",
  prompt: "",
  topics: "",
  rubric: "",
  type: "theory",
  difficulty: "intermediate",
  duration: 15,
  description: "",
  language: "independent",
  constraints: "",
  hints: "",
  followUps: "",
  starter: "{}",
  solution: "{}",
  testMode: "stdio",
  solutionNotes: "",
  timeComplexity: "",
  spaceComplexity: "",
};
const defaultInputs = { json: "", idea: "", extract: "" };
type ComposerInput = keyof typeof defaultInputs;
type ComposerRecovery = {
  form: typeof defaultForm;
  inputs: typeof defaultInputs;
  tests: AuthoredTest[];
  workflow: "form" | ComposerInput;
};
function recoveredComposer(): ComposerRecovery {
  const stored = authoringRecord(readAuthoringRecovery(creationRecoveryKey));
  const raw = authoringRecord(stored.form);
  const inputs = authoringRecord(stored.inputs);
  const asText = (value: unknown) => (typeof value === "string" ? value : "");
  const form = {
    ...defaultForm,
    ...Object.fromEntries(
      Object.entries(raw).filter(
        ([key, value]) =>
          Object.hasOwn(defaultForm, key) &&
          typeof value === "string" &&
          key !== "duration",
      ),
    ),
  };
  if (typeof raw.duration === "number" && Number.isFinite(raw.duration))
    form.duration = raw.duration;
  for (const [key, options] of [
    ["type", ["theory", "design", "coding", "debugging", "code_review"]],
    ["difficulty", ["beginner", "intermediate", "advanced", "expert"]],
    ["language", ["independent", "c", "cpp"]],
    ["testMode", ["stdio", "fixture"]],
  ] as const) {
    if (!options.some((option) => option === form[key]))
      form[key] = defaultForm[key];
  }
  const tests: AuthoredTest[] = (
    Array.isArray(stored.tests) ? stored.tests : []
  ).filter((value): value is AuthoredTest => {
    const t = authoringRecord(value);
    return (
      ["id", "name", "stdin", "expected_stdout"].every(
        (key) => typeof t[key] === "string",
      ) &&
      ["normal", "boundary", "negative"].some(
        (category) => category === t.category,
      ) &&
      (t.visibility === "public" || t.visibility === "hidden") &&
      (t.fixture == null || typeof t.fixture === "string")
    );
  });
  const workflow =
    stored.workflow === "json" ||
    stored.workflow === "idea" ||
    stored.workflow === "extract"
      ? stored.workflow
      : "form";
  return {
    form,
    inputs: {
      json: asText(inputs.json),
      idea: asText(inputs.idea),
      extract: asText(inputs.extract),
    },
    tests,
    workflow,
  };
}
type Draft = {
  generation_job?: Job;
  id: string;
  status: string;
  idea?: string;
  package: Record<string, unknown> | null;
  errors: string[];
  extraction?: unknown;
  validation?: unknown;
};
type Job = {
  id: string;
  status: string;
  kind: string;
  error?: string;
  result?: unknown;
};
function differences(
  before: unknown,
  after: unknown,
  path = "",
): { path: string; before: unknown; after: unknown }[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  if (
    before &&
    after &&
    typeof before === "object" &&
    typeof after === "object" &&
    !Array.isArray(before) &&
    !Array.isArray(after)
  ) {
    const b = before as Record<string, unknown>,
      a = after as Record<string, unknown>;
    return [...new Set([...Object.keys(b), ...Object.keys(a)])].flatMap((key) =>
      differences(b[key], a[key], `${path}/${key}`),
    );
  }
  return [{ path: path || "/", before, after }];
}
export function AuthoringPage({
  questions,
  refresh,
  onBrowse,
}: {
  onBrowse?: () => void;
  questions: Question[];
  refresh: () => Promise<void>;
}) {
  const [recovery] = useState(recoveredComposer);
  const [form, setForm] = useState(recovery.form);
  const [tests, setTests] = useState(recovery.tests);
  const [workflow, setWorkflow] = useState(recovery.workflow);
  const [inputs, setInputs] = useState(recovery.inputs);
  const [view, setView] = useState<"create" | "review">("create");
  const [recoveryAvailable, setRecoveryAvailable] = useState(true);
  const [stageNotice, setStageNotice] = useState("");
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const selectedDraftId = useRef<string | null>(null);
  const input = workflow === "form" ? "" : inputs[workflow];
  const updateInput = (value: string) => {
    if (workflow !== "form")
      setInputs((current) => ({ ...current, [workflow]: value }));
  };
  const [drafts, setDrafts] = useState<Draft[]>([]),
    [selected, setSelected] = useState<Draft | null>(null),
    [source, setSource] = useState(""),
    [extraction, setExtraction] = useState(""),
    [authoringPrompt, setAuthoringPrompt] = useState(""),
    [promptNotice, setPromptNotice] = useState(""),
    [job, setJob] = useState<Job | null>(null),
    [auditId, setAuditId] = useState(""),
    [audit, setAudit] = useState<unknown>(null),
    [original, setOriginal] = useState<unknown>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [approved, setApproved] = useState(false),
    [mutation, setMutation] = useState(false),
    [useAI, setUseAI] = useState(false);
  useEffect(() => {
    if (native)
      setRecoveryAvailable(
        writeAuthoringRecovery(creationRecoveryKey, {
          form,
          inputs,
          tests,
          workflow,
        }),
      );
  }, [form, inputs, tests, workflow]);
  useEffect(() => {
    if (view === "review" && selected) reviewHeading.current?.focus();
  }, [view, selected?.id]);
  const load = useCallback(async () => {
    setDrafts(await api<Draft[]>("/question-drafts"));
  }, []);
  useEffect(() => {
    if (native) void load().catch((e) => setError(message(e)));
  }, [load]);
  useEffect(() => {
    if (!job || !["queued", "running"].includes(job.status)) return;
    let live = true;
    let inFlight = false;
    const timer = setInterval(() => {
      if (inFlight) return;
      inFlight = true;
      void api<Job>(`/jobs/${job.id}`)
        .then(async (next) => {
          if (!live) return;
          if (!["queued", "running"].includes(next.status)) {
            await load();
            if (selected && next.kind !== "audit") {
              const d = await api<Draft>(`/question-drafts/${selected.id}`);
              if (!live) return;
              setSelected(d);
              setExtraction(
                d.extraction ? JSON.stringify(d.extraction, null, 2) : "",
              );
              setSource(
                readRecoveredText(`forgepad.authoring.review.v1.${d.id}`) ??
                  JSON.stringify(d.package, null, 2) ??
                  "",
              );
            }
            if (!live) return;
            if (next.kind === "audit" && next.result) setAudit(next.result);
            if (next.error) setError(next.error);
          }
          // Reconcile draft and evidence before stopping the polling effect.
          setJob(next);
        })
        .catch((e) => {
          if (live) setError(message(e));
        })
        .finally(() => {
          inFlight = false;
        });
    }, 750);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [job?.id, job?.status, selected?.id, load]);
  if (!native) return <DesktopFeature />;
  async function choose(d: Draft) {
    selectedDraftId.current = d.id;
    setSelected(d);
    setView("review");
    setExtraction(d.extraction ? JSON.stringify(d.extraction, null, 2) : "");
    const stored =
      d.status === "published"
        ? null
        : readRecoveredText(`forgepad.authoring.review.v1.${d.id}`);
    setSource(stored ?? (d.package ? JSON.stringify(d.package, null, 2) : ""));
    setApproved(false);
    setOriginal(null);
    const id = d.package?.id;
    if (typeof id === "string" && questions.some((q) => q.id === id)) {
      try {
        const published = await api(`/questions/${id}/export`);
        if (selectedDraftId.current === d.id) setOriginal(published);
      } catch (e) {
        if (selectedDraftId.current === d.id) setError(message(e));
      }
    }
  }
  async function preparePrompt() {
    setError("");
    setPromptNotice("");
    try {
      const idea = (
        workflow === "form"
          ? `${form.title}\n${form.prompt}\nConstraints: ${form.constraints}`
          : input
      ).trim();
      const response = await post<{ prompt: string }>("/generator-prompt", {
        idea: idea.slice(0, 5000),
        type: form.type,
        difficulty: form.difficulty,
        duration_minutes: form.duration,
        language: form.language,
      });
      setAuthoringPrompt(response.prompt);
      try {
        await navigator.clipboard.writeText(response.prompt);
        setPromptNotice(
          "Complete authoring prompt copied. Paste it into HeyClicky or your preferred assistant, then import its JSON for validation.",
        );
      } catch {
        setPromptNotice("Prompt ready. Select and copy it below.");
      }
    } catch (e) {
      setError(message(e));
    }
  }
  async function stage() {
    setBusy(true);
    setError("");
    try {
      const d = await post<Draft>(
        "/question-drafts",
        workflow === "form"
          ? {
              workflow: "json",
              package: {
                schema_version: "1.0",
                id: `${
                  form.title
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .slice(0, 55)
                    .replace(/^-|-$/g, "") || "question"
                }-${crypto.randomUUID().slice(0, 8)}`,
                version: 1,
                title: form.title.trim(),
                description:
                  form.description.trim() || form.prompt.trim().slice(0, 1800),
                type: form.type,
                difficulty: form.difficulty,
                duration_minutes: form.duration,
                language: ["theory", "design"].includes(form.type)
                  ? "independent"
                  : form.language,
                prompt: form.prompt.trim(),
                topics: form.topics
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
                constraints: form.constraints
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
                starter_files: ["theory", "design"].includes(form.type)
                  ? {}
                  : JSON.parse(form.starter),
                test_config:
                  !["theory", "design"].includes(form.type) &&
                  (form.type === "coding" || tests.length)
                    ? {
                        mode: form.testMode,
                        compiler: "gcc",
                        sanitizers: true,
                        timeout_seconds: 2,
                        tests,
                      }
                    : null,
                reference_solution: ["theory", "design"].includes(form.type)
                  ? {}
                  : JSON.parse(form.solution),
                solution_notes: form.solutionNotes,
                time_complexity: form.timeComplexity,
                space_complexity: form.spaceComplexity,
                rubric: form.rubric
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
                follow_ups: form.followUps
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
                hints: form.hints
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
                source: {
                  name: "Personal question",
                  url: "",
                  license: "All rights reserved",
                },
              },
            }
          : workflow === "json"
            ? { workflow, package: JSON.parse(input) }
            : { workflow, idea: input },
      );
      await choose(d);
      if (d.generation_job) setJob(d.generation_job);
      if (workflow === "form") {
        setForm(defaultForm);
        setTests([]);
      } else updateInput("");
      setStageNotice("Draft saved. Review the question before publishing.");
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!selected) return;
    const d = await api<Draft>(`/question-drafts/${selected.id}`, {
      method: "PUT",
      body: JSON.stringify({ package: JSON.parse(source) }),
    });
    setSelected(d);
    clearAuthoringRecovery(`forgepad.authoring.review.v1.${d.id}`);
    setSource(JSON.stringify(d.package, null, 2) ?? "");
    setApproved(false);
    await load();
    return d;
  }
  async function validate() {
    setBusy(true);
    setError("");
    try {
      const d = await save();
      if (d) setJob(await post<Job>(`/question-drafts/${d.id}/validate`, {}));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!selected || !approved) return;
    setBusy(true);
    try {
      await post(`/question-drafts/${selected.id}/publish`, { approved: true });
      clearAuthoringRecovery(`forgepad.authoring.review.v1.${selected.id}`);
      await choose(await api<Draft>(`/question-drafts/${selected.id}`));
      await load();
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  let changes: ReturnType<typeof differences> = [];
  try {
    changes = differences(original, source ? JSON.parse(source) : null);
  } catch {
    /* parsing errors appear on save */
  }
  const pending = !!job && ["queued", "running"].includes(job.status),
    unchanged =
      selected && JSON.stringify(selected.package, null, 2) === source;
  const missingBasics = [
    !form.title.trim() && "title",
    !form.prompt.trim() && "question",
    !authoringLines(form.topics, ",").length && "topics",
    !authoringLines(form.rubric).length && "answer criteria",
    (form.duration < 1 ||
      form.duration > 240 ||
      !Number.isInteger(form.duration)) &&
      "valid time limit",
  ].filter(Boolean);
  const canStage =
    !busy &&
    !pending &&
    (workflow === "form" ? missingBasics.length === 0 : Boolean(input.trim()));
  const hasExecutableQuestion = !["theory", "design"].includes(form.type);
  const needsForValidation = [
    authoringLines(form.hints).length === 0 && "a useful hint",
    authoringLines(form.followUps).length !== 3 && "exactly three follow-ups",
    (form.type === "coding" || tests.length > 0) &&
      tests.length < 8 &&
      "at least eight visible tests",
  ].filter(Boolean);
  const editReview = (value: string) => {
    setSource(value);
    setApproved(false);
    if (selected)
      setRecoveryAvailable(
        writeAuthoringRecovery(
          `forgepad.authoring.review.v1.${selected.id}`,
          value,
        ),
      );
  };
  let reviewPackage: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(source);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      reviewPackage = parsed as Record<string, unknown>;
  } catch {
    // The raw editor and validation still expose malformed JSON.
  }
  return (
    <div className="page instrument-authoring">
      {onBrowse && (
        <button className="text-button authoring-back" onClick={onBrowse}>
          <ArrowLeft size={14} />
          Back to questions
        </button>
      )}
      <div className="page-heading authoring-heading">
        <div>
          <h2>Add and manage questions</h2>
          <p>
            Create a question, review your draft, then publish it to your
            library.
          </p>
        </div>
        <button
          className="secondary"
          onClick={() =>
            void api("/schema")
              .then((s) => download("forgepad-question-1.0.schema.json", s))
              .catch((e) => setError(message(e)))
          }
        >
          <FileJson size={16} />
          Export schema
        </button>
      </div>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {job && (
        <div className="notice" role="status">
          <strong>
            {readable(job.kind)} · {readable(job.status)}
          </strong>
          {pending && (
            <button
              className="text-button"
              onClick={() =>
                void api(`/jobs/${job.id}`, { method: "DELETE" }).catch((e) =>
                  setError(message(e)),
                )
              }
            >
              Cancel job
            </button>
          )}
          {job.error && <p>{job.error}</p>}
        </div>
      )}
      <div className="authoring-studio">
        <section
          className="panel authoring-compose"
          hidden={view !== "create"}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              (event.metaKey || event.ctrlKey) &&
              !event.nativeEvent.isComposing &&
              canStage
            ) {
              event.preventDefault();
              void stage();
            }
          }}
        >
          <div className="section-header">
            <h2>New draft</h2>
            <label className="authoring-source-choice">
              Create from
              <select
                value={workflow}
                onChange={(e) =>
                  setWorkflow(e.target.value as ComposerRecovery["workflow"])
                }
              >
                <option value="form">Create manually</option>
                <option value="json">
                  Import a coding or question package
                </option>
                <option value="idea">Generate from an idea</option>
                <option value="extract">Paste with AI</option>
              </select>
            </label>
          </div>
          <div className="setup-form">
            {workflow === "form" ? (
              <div className="question-create-form">
                <label>
                  Title
                  <input
                    value={form.title}
                    maxLength={200}
                    aria-required="true"
                    onChange={(e) =>
                      setForm({ ...form, title: e.target.value })
                    }
                    placeholder="e.g. Explain interrupt priorities"
                  />
                </label>
                <label>
                  Question
                  <textarea
                    rows={5}
                    maxLength={30000}
                    aria-required="true"
                    aria-describedby="composer-prompt-meta"
                    aria-label="Question"
                    value={form.prompt}
                    onChange={(e) =>
                      setForm({ ...form, prompt: e.target.value })
                    }
                    placeholder="Describe the problem and what a good answer should cover."
                  />
                </label>
                <small
                  id="composer-prompt-meta"
                  className="authoring-prompt-meta"
                >
                  {form.prompt.length.toLocaleString()} / 30,000 characters
                </small>
                <div className="two-columns">
                  <label>
                    Type
                    <select
                      value={form.type}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          type: e.target.value,
                          language:
                            e.target.value === "coding" &&
                            form.language === "independent"
                              ? "c"
                              : ["theory", "design"].includes(e.target.value)
                                ? "independent"
                                : form.language,
                        })
                      }
                    >
                      <option value="theory">Theory</option>
                      <option value="design">System design</option>
                      <option value="coding">Coding</option>
                      <option value="debugging">Debugging</option>
                      <option value="code_review">Code review</option>
                    </select>
                  </label>
                  <label>
                    Difficulty
                    <select
                      value={form.difficulty}
                      onChange={(e) =>
                        setForm({ ...form, difficulty: e.target.value })
                      }
                    >
                      {["beginner", "intermediate", "advanced", "expert"].map(
                        (d) => (
                          <option key={d}>{d}</option>
                        ),
                      )}
                    </select>
                  </label>
                </div>
                <label>
                  Description
                  <input
                    value={form.description}
                    maxLength={2000}
                    onChange={(e) =>
                      setForm({ ...form, description: e.target.value })
                    }
                    placeholder="Short library description"
                  />
                </label>
                <label>
                  Topics
                  <input
                    aria-required="true"
                    value={form.topics}
                    onChange={(e) =>
                      setForm({ ...form, topics: e.target.value })
                    }
                    placeholder="Interrupts, RTOS (comma separated)"
                  />
                </label>
                <label>
                  What makes a good answer?
                  <textarea
                    aria-required="true"
                    rows={4}
                    value={form.rubric}
                    onChange={(e) =>
                      setForm({ ...form, rubric: e.target.value })
                    }
                    placeholder="One evaluation criterion per line"
                  />
                </label>
                {hasExecutableQuestion && (
                  <label>
                    Language / runtime
                    <select
                      value={form.language}
                      onChange={(e) =>
                        setForm({ ...form, language: e.target.value })
                      }
                    >
                      <option value="independent">Language independent</option>
                      <option value="c">C (GCC / Clang)</option>
                      <option value="cpp">C++ (GCC / Clang)</option>
                    </select>
                  </label>
                )}
                <label>
                  Constraints (one per line)
                  <textarea
                    rows={3}
                    value={form.constraints}
                    onChange={(e) =>
                      setForm({ ...form, constraints: e.target.value })
                    }
                  />
                </label>
                <label>
                  Hints (at least one)
                  <textarea
                    rows={3}
                    value={form.hints}
                    onChange={(e) =>
                      setForm({ ...form, hints: e.target.value })
                    }
                  />
                </label>
                <label>
                  Three technical follow-ups (one per line)
                  <textarea
                    rows={3}
                    value={form.followUps}
                    onChange={(e) =>
                      setForm({ ...form, followUps: e.target.value })
                    }
                  />
                </label>
                {!["theory", "design"].includes(form.type) && (
                  <details open={form.type === "coding"}>
                    <summary>Code and evaluation tests</summary>
                    <label>
                      Starter files (JSON filename → source)
                      <textarea
                        rows={5}
                        value={form.starter}
                        onChange={(e) =>
                          setForm({ ...form, starter: e.target.value })
                        }
                        spellCheck={false}
                      />
                    </label>
                    <label>
                      Reference solution files (private JSON)
                      <textarea
                        rows={5}
                        value={form.solution}
                        onChange={(e) =>
                          setForm({ ...form, solution: e.target.value })
                        }
                        spellCheck={false}
                      />
                    </label>
                    <label>
                      Test runtime
                      <select
                        value={form.testMode}
                        onChange={(e) =>
                          setForm({ ...form, testMode: e.target.value })
                        }
                      >
                        <option value="stdio">
                          Standard input / output program
                        </option>
                        <option value="fixture">
                          C/C++ main fixture per test
                        </option>
                      </select>
                    </label>
                    <TestCasesEditor
                      tests={tests}
                      onChange={setTests}
                      fixture={form.testMode === "fixture"}
                    />
                    <label>
                      Solution notes: algorithm, invariants, and test-ID
                      coverage matrix
                      <textarea
                        rows={3}
                        value={form.solutionNotes}
                        onChange={(e) =>
                          setForm({ ...form, solutionNotes: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Time complexity
                      <input
                        value={form.timeComplexity}
                        onChange={(e) =>
                          setForm({ ...form, timeComplexity: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Space complexity
                      <input
                        value={form.spaceComplexity}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            spaceComplexity: e.target.value,
                          })
                        }
                      />
                    </label>
                  </details>
                )}
                <label>
                  Time in minutes
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={form.duration}
                    onChange={(e) =>
                      setForm({ ...form, duration: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
            ) : (
              <textarea
                aria-label={
                  workflow === "json" ? "Question JSON" : "Question idea"
                }
                value={input}
                onChange={(e) => updateInput(e.target.value)}
                rows={10}
                spellCheck={workflow !== "json"}
                placeholder={
                  workflow === "json"
                    ? "Paste a complete question package"
                    : "Paste an idea or the original question text"
                }
              />
            )}
            {workflow === "form" && needsForValidation.length > 0 && (
              <p className="authoring-support">
                Before publishing, add {needsForValidation.join(", ")}.
              </p>
            )}
            {(workflow === "idea" || workflow === "extract") && (
              <p className="authoring-support">
                Ideas can be saved without AI. Extraction and generation require
                a configured local model and your review.
              </p>
            )}
            <details className="authoring-external">
              <summary>Optional: write a prompt for another assistant</summary>
              <p>
                Copies a template only. Nothing is sent to a model from here.
              </p>
              <button
                onClick={() => void preparePrompt()}
                disabled={
                  busy ||
                  !(workflow === "form" ? form.prompt.trim() : input.trim())
                }
              >
                Copy complete authoring prompt
              </button>
              {promptNotice && <p role="status">{promptNotice}</p>}
              {authoringPrompt && (
                <details>
                  <summary>Complete prompt for external authoring</summary>
                  <textarea
                    aria-label="Complete question authoring prompt"
                    readOnly
                    rows={12}
                    value={authoringPrompt}
                  />
                </details>
              )}
            </details>
            <div className="authoring-action">
              <div>
                <p id="authoring-stage-help">
                  {workflow === "form"
                    ? missingBasics.length
                      ? `Required to create a draft: ${missingBasics.join(", ")}.`
                      : "Ready to create a private draft."
                    : workflow === "json"
                      ? "Creates a private draft for validation; it does not publish."
                      : "Creates a private working draft."}
                </p>
                <small>
                  {recoveryAvailable
                    ? "Unsubmitted edits recover on this device."
                    : "Local recovery is unavailable; copy this text before leaving."}
                </small>
              </div>
              <button
                className="primary"
                type="button"
                aria-describedby="authoring-stage-help"
                disabled={!canStage}
                onClick={() => void stage()}
              >
                {busy ? "Saving…" : "Create draft"}
                {!busy && <kbd aria-hidden="true">⌘/Ctrl ↵</kbd>}
              </button>
            </div>
          </div>
        </section>
        <section className="panel authoring-drafts">
          <div className="section-header">
            <h2>Saved drafts</h2>
            <button
              className="icon-button"
              aria-label="Refresh drafts"
              onClick={() => void load().catch((e) => setError(message(e)))}
            >
              <RefreshCw size={15} />
            </button>
          </div>
          {drafts.map((d) => (
            <button
              key={d.id}
              className={`question-row ${selected?.id === d.id ? "selected" : ""}`}
              disabled={pending || busy}
              aria-current={
                view === "review" && selected?.id === d.id ? "true" : undefined
              }
              onClick={() => {
                setStageNotice("");
                void choose(d);
              }}
            >
              <span className="row-main">
                <strong>
                  {String(
                    d.package?.title ?? d.idea ?? "Invalid package",
                  ).slice(0, 65)}
                </strong>
                <small>{readable(d.status)}</small>
              </span>
            </button>
          ))}
          {!drafts.length && (
            <div className="empty">No unpublished drafts yet.</div>
          )}
        </section>
        <section className="panel authoring-review" hidden={view !== "review"}>
          <div className="section-header">
            <div>
              <h2 tabIndex={-1} ref={reviewHeading}>
                {selected ? "Review draft" : "Draft workspace"}
              </h2>
              <p>
                {selected
                  ? `${selected.id} · ${readable(selected.status)}`
                  : "Select a draft to review and publish it."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStageNotice("");
                setView("create");
              }}
            >
              <Plus size={15} /> New draft
            </button>
          </div>
          {selected ? (
            <div className="setup-form">
              {stageNotice && (
                <p role="status" className="authoring-support">
                  {stageNotice}
                </p>
              )}
              {reviewPackage && (
                <section
                  className="authoring-preview"
                  aria-label="Question preview"
                >
                  <p className="authoring-kicker">What the learner sees</p>
                  <h3>{String(reviewPackage.title ?? "Untitled question")}</h3>
                  <p>
                    {[
                      reviewPackage.type,
                      reviewPackage.difficulty,
                      reviewPackage.duration_minutes != null
                        ? `${reviewPackage.duration_minutes} min`
                        : "",
                    ]
                      .filter(Boolean)
                      .map(String)
                      .join(" · ")}
                  </p>
                  <div className="authoring-preview-text">
                    {String(reviewPackage.prompt ?? "")}
                  </div>
                </section>
              )}
              {!!selected.extraction && (
                <div>
                  <h3>Extracted information</h3>
                  <p>
                    Resolve the listed ambiguities, then build the package
                    below. No tests are generated from unreviewed extraction.
                  </p>
                  <textarea
                    aria-label="Review extracted question fields"
                    rows={10}
                    value={extraction}
                    onChange={(e) => setExtraction(e.target.value)}
                    disabled={pending}
                  />
                </div>
              )}
              {!selected.package && (
                <div className="notice">
                  <strong>Saved idea</strong>
                  <p>{selected.idea}</p>
                  <button
                    disabled={pending}
                    onClick={() =>
                      void post<Job>(
                        `/question-drafts/${selected.id}/generate`,
                        { reviewed_extraction: extraction },
                      )
                        .then(setJob)
                        .catch((e) => setError(message(e)))
                    }
                  >
                    {selected.extraction
                      ? "Generate package from reviewed fields"
                      : "Generate using configured local model"}
                  </button>
                </div>
              )}
              <details>
                <summary>
                  Edit the full package (includes protected material)
                </summary>
                <label>
                  Authoring package · includes protected material
                  <textarea
                    className="code-input"
                    rows={19}
                    value={source}
                    onChange={(e) => editReview(e.target.value)}
                    readOnly={selected.status === "published" || pending}
                    spellCheck={false}
                  />
                </label>
                <EditablePreviewTests
                  source={source}
                  disabled={selected.status === "published" || pending}
                  onChange={editReview}
                />
              </details>
              {selected.errors?.length > 0 && (
                <div className="error-banner">
                  <ul>
                    {selected.errors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}
              {!!selected.validation && (
                <details>
                  <summary>Validation evidence and audit</summary>
                  <pre className="report">
                    {JSON.stringify(selected.validation, null, 2)}
                  </pre>
                </details>
              )}
              <details>
                <summary>
                  {original
                    ? "Revision diff from published package"
                    : "New package review"}{" "}
                  · {changes.length} changed field(s)
                </summary>
                {changes.map((c, i) => (
                  <div className="package-diff" key={i}>
                    <strong>{c.path}</strong>
                    <div className="two-columns">
                      <pre>{JSON.stringify(c.before, null, 2) ?? "(new)"}</pre>
                      <pre>
                        {JSON.stringify(c.after, null, 2) ?? "(removed)"}
                      </pre>
                    </div>
                  </div>
                ))}
              </details>
              {selected.status !== "published" && (
                <>
                  <div className="button-row">
                    <button
                      disabled={busy || pending || !source.trim()}
                      onClick={() => void validate()}
                    >
                      <ShieldCheck size={15} />
                      Save and validate
                    </button>
                  </div>
                  {selected.status === "validated" && unchanged && (
                    <>
                      <label className="approval-check">
                        <input
                          type="checkbox"
                          checked={approved}
                          onChange={(e) => setApproved(e.target.checked)}
                        />
                        I reviewed the package, reference execution,
                        test-quality report, and revision diff.
                      </label>
                      <button
                        className="primary"
                        disabled={!approved || busy || pending}
                        onClick={() => void publish()}
                      >
                        <Check size={15} />
                        Approve and publish revision
                      </button>
                    </>
                  )}
                </>
              )}
              {selected.status === "published" && (
                <div className="notice">
                  Published. Historical attempts keep their original revision
                  and tests.
                </div>
              )}
            </div>
          ) : (
            <div className="empty">
              Start with a question on the left. Your draft stays private until
              you publish it.
            </div>
          )}
        </section>
      </div>
      <details className="panel audit-panel">
        <summary>Advanced: audit an existing question</summary>
        <div className="section-header">
          <div>
            <h2>Audit a published question</h2>
            <p>
              Deterministic checks run first. Every recommendation requires
              author review.
            </p>
          </div>
        </div>
        <div className="setup-form">
          <div className="inline-form">
            <select
              aria-label="Question to audit"
              value={auditId}
              onChange={(e) => setAuditId(e.target.value)}
            >
              <option value="">Select question</option>
              {questions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} · v{q.version}
                </option>
              ))}
            </select>
            <button
              disabled={!auditId || pending}
              onClick={() =>
                void post<Job>(`/questions/${auditId}/audit`, {
                  mutation,
                  use_ai: useAI,
                })
                  .then(setJob)
                  .catch((e) => setError(message(e)))
              }
            >
              Audit question
            </button>
            <button
              disabled={!auditId || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const q = await api<Record<string, unknown>>(
                    `/questions/${auditId}/export`,
                  );
                  q.version = Number(q.version) + 1;
                  const d = await post<Draft>("/question-drafts", {
                    workflow: "json",
                    package: q,
                  });
                  await choose(d);
                  await load();
                } catch (e) {
                  setError(message(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Draft next revision
            </button>
          </div>
          <div className="button-row">
            <label className="approval-check">
              <input
                type="checkbox"
                checked={mutation}
                onChange={(e) => setMutation(e.target.checked)}
              />
              Bounded mutation tests (up to 3)
            </label>
            <label className="approval-check">
              <input
                type="checkbox"
                checked={useAI}
                onChange={(e) => setUseAI(e.target.checked)}
              />
              Request local model interpretation
            </label>
          </div>
          {!!audit && (
            <pre className="report">{JSON.stringify(audit, null, 2)}</pre>
          )}
        </div>
      </details>
    </div>
  );
}

function EditablePreviewTests({
  source,
  disabled,
  onChange,
}: {
  source: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  let pkg;
  try {
    pkg = JSON.parse(source);
  } catch {
    return null;
  }
  if (!Array.isArray(pkg?.test_config?.tests)) return null;
  return (
    <details>
      <summary>Edit visible test cases</summary>
      <TestCasesEditor
        tests={pkg.test_config.tests}
        disabled={disabled}
        fixture={pkg.test_config.mode === "fixture"}
        onChange={(tests) =>
          onChange(
            JSON.stringify(
              { ...pkg, test_config: { ...pkg.test_config, tests } },
              null,
              2,
            ),
          )
        }
      />
    </details>
  );
}
