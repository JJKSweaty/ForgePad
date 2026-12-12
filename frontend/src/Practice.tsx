import { browserPreview } from "./webMode";
import {
  coachText,
  createWorkspace,
  normalizeDraft,
  outlines,
  projectWorkspace,
  workspaceError,
} from "./writtenWorkspace";
import type { WrittenWorkspace } from "./writtenWorkspace";
import { useElementSize } from "./useElementSize";
import { ResultsDivider } from "./ResultsDivider";
import * as Popover from "@radix-ui/react-popover";
import { PaneDivider } from "./PaneDivider";
import { usePracticeActivity } from "./usePracticeActivity";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import type * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { parseDiagnostics } from "./editorSupport";
import { native, nativeEvents } from "./native";
import ReasoningWorkspace from "./ReasoningWorkspace";
import QuestionCoach from "./QuestionCoach";
import { questionMode, modeNames } from "./questionMode";
import VoiceInput from "./VoiceInput";
import TranscriptCleanup from "./TranscriptCleanup";
import {
  Check,
  ChevronLeft,
  Download,
  FileCode2,
  Play,
  PanelLeftClose,
  PanelLeftOpen,
  LoaderCircle,
  Plus,
  RotateCcw,
  Save,
  Square,
  X,
} from "lucide-react";
import { api, download, message, post, readable } from "./api";
import type { Draft, Question, Run } from "./api";
import "./practice-instrument.css";
const Editor = lazy(() => import("./CodeEditor"));
type Checkpoint = Draft & { at: string };
// Checkpoints can serialize headers before source files. Keep a valid tab,
// otherwise use the same source-first choice as a freshly opened question.
function draftTab(files: Draft["files"], previous = "") {
  const names = Object.keys(files);
  return names.includes(previous)
    ? previous
    : (names.find((name) => /\.(?:c|cpp|cc|cxx)$/i.test(name)) ??
        names[0] ??
        "");
}
function navigateTabs(event: ReactKeyboardEvent<HTMLDivElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const tabs = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ];
  const index = tabs.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  event.preventDefault();
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
          tabs.length;
  tabs[next]?.focus();
  tabs[next]?.click();
}
export default function Practice({
  questionId,
  questionVersion,
  theme,
  onSaved,
  onBrowse,
  sessionId,
}: {
  questionId: string;
  questionVersion?: number;
  theme: string;
  onSaved: () => Promise<void>;
  onBrowse: () => void;
  sessionId?: string;
}) {
  usePracticeActivity(questionId, sessionId);
  const root = useRef<HTMLDivElement>(null);
  const workPane = useRef<HTMLElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState("workspace");
  const [resultsOpen, setResultsOpen] = useState(false);
  const [resultsHeight, setResultsHeight] = useState(() =>
    Math.max(
      120,
      Math.min(
        400,
        Number(localStorage.getItem("forgepad.results.height")) || 180,
      ),
    ),
  );
  const layout = useRef<HTMLDivElement>(null);
  const dialogTrigger = useRef<HTMLButtonElement | null>(null);
  const [paneWidth, setPaneWidth] = useState(() =>
    Math.max(
      25,
      Math.min(60, Number(localStorage.getItem("forgepad.pane.width")) || 36),
    ),
  );
  const resizePane = (value: number) => {
    setPaneWidth(value);
    localStorage.setItem("forgepad.pane.width", String(value));
  };
  const [question, setQuestion] = useState<Question | null>(null),
    [files, setFiles] = useState<Record<string, string>>({}),
    [legacyAnswer, setLegacyAnswer] = useState(""),
    [workspace, setWorkspace] = useState<WrittenWorkspace>(),
    [section, setSection] = useState(""),
    [unsupportedDraft, setUnsupportedDraft] = useState<Draft | null>(null),
    [recoveryDraft, setRecoveryDraft] = useState<Draft | null>(null),
    [activeFile, setActiveFile] = useState(""),
    [error, setError] = useState(""),
    [saveStatus, setSaveStatus] = useState("Loading draft"),
    [run, setRun] = useState<Run | null>(null),
    [busy, setBusy] = useState(false),
    [runMode, setRunMode] = useState<"run" | "submit">("run"),
    [runFiles, setRunFiles] = useState<Record<string, string> | null>(null),
    [executionError, setExecutionError] = useState(""),
    [editorLocation, setEditorLocation] = useState<
      { file: string; lineNumber: number; column: number } | undefined
    >(),
    [checkpointSaving, setCheckpointSaving] = useState(false),
    [dictating, setDictating] = useState(false),
    [fontSize, setFontSize] = useState(
      () => Number(localStorage.getItem("forgepad.editor.fontSize")) || 14,
    ),
    [problemCollapsed, setProblemCollapsed] = useState(
      () => localStorage.getItem("forgepad.problem.collapsed") === "true",
    ),
    [tab, setTab] = useState<"problem" | "hints" | "rubric">("problem"),
    [showCheckpoint, setShowCheckpoint] = useState(false),
    [resetConfirm, setResetConfirm] = useState(false),
    [externalDraft, setExternalDraft] = useState<Draft | null>(null),
    [checkpoint, setCheckpoint] = useState<Checkpoint | null>(() => {
      try {
        return JSON.parse(
          localStorage.getItem(`forgepad.v1.checkpoint.${questionId}`) ??
            "null",
        );
      } catch {
        return null;
      }
    });
  const answer = workspace ? projectWorkspace(workspace) : legacyAnswer;
  const confidence = workspace?.confidence ?? "partial";
  const reflection = workspace?.reflection ?? "";
  const validationError = workspaceError(workspace);
  const activeSection = workspace
    ? (outlines[workspace.mode].find(([id]) => id === section)?.[0] ??
      outlines[workspace.mode][0][0])
    : "";
  const activeText = workspace?.sections[activeSection] ?? "";
  function setSectionText(value: string | ((previous: string) => string)) {
    setWorkspace((previous) =>
      previous
        ? {
            ...previous,
            sections: {
              ...previous.sections,
              [activeSection]:
                typeof value === "function"
                  ? value(previous.sections[activeSection] ?? "")
                  : value,
            },
          }
        : previous,
    );
  }
  const size = useElementSize(root, !!question);
  const workSize = useElementSize(workPane, !!question);
  const narrow = size.width < 900;
  const short = workSize.height < 450;
  const effectiveResultsHeight = Math.min(
    resultsHeight,
    Math.max(
      120,
      Math.floor(Math.min(workSize.height / 2, workSize.height - 330)),
    ),
  );
  useEffect(() => {
    if (executionError) setResultsOpen(true);
  }, [executionError]);
  const ready = useRef(false),
    draft = useRef<Draft>({ files: {}, answer: "" }),
    editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null),
    loadedVersion = useRef<number | undefined>(questionVersion),
    saveSequence = useRef(0),
    savedAt = useRef<string | null>(null),
    savedContent = useRef(""),
    saveQueue = useRef(Promise.resolve());
  useEffect(() => {
    let live = true;
    Promise.all([
      api<Question>(
        `/questions/${encodeURIComponent(questionId)}${sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : questionVersion ? `?version=${questionVersion}` : ""}`,
      ),
      api<Draft>(
        `/drafts/${encodeURIComponent(questionId)}${sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : questionVersion ? `?version=${questionVersion}` : ""}`,
      ),
    ])
      .then(([q, d]) => {
        if (!live) return;
        let next: Draft;
        try {
          next = normalizeDraft(q, d);
        } catch (error) {
          setQuestion(q);
          setUnsupportedDraft(d);
          setError(message(error));
          return;
        }
        try {
          const stored =
            localStorage.getItem(
              `forgepad.v1.recovery.${questionId}.v${q.version}`,
            ) ?? localStorage.getItem(`forgepad.v1.recovery.${questionId}`);
          if (stored) {
            const recovered: Draft = JSON.parse(stored);
            if (
              (!recovered.question_version ||
                recovered.question_version === q.version) &&
              JSON.stringify(normalizeDraft(q, recovered)) !==
                JSON.stringify(next)
            )
              setRecoveryDraft(normalizeDraft(q, recovered));
          }
          const checkpointText =
            localStorage.getItem(
              `forgepad.v1.checkpoint.${questionId}.v${q.version}`,
            ) ?? localStorage.getItem(`forgepad.v1.checkpoint.${questionId}`);
          if (checkpointText) {
            const saved: Checkpoint = JSON.parse(checkpointText);
            setCheckpoint(
              !saved.question_version || saved.question_version === q.version
                ? saved
                : null,
            );
          }
        } catch {
          /* Keep corrupt/unknown recovery data on disk; never replace the server draft with it. */
        }
        loadedVersion.current = q.version;
        setQuestion(q);
        setFiles(next.files);
        setLegacyAnswer(next.answer);
        setWorkspace(next.written_workspace ?? undefined);
        setActiveFile(draftTab(next.files));
        draft.current = next;
        savedAt.current = d.updated_at ?? null;
        savedContent.current = JSON.stringify(next);
        ready.current = true;
        setSaveStatus("Draft autosaved");
      })
      .catch((e) => {
        if (live) setError(message(e));
      });
    return () => {
      live = false;
      if (ready.current) {
        const finalDraft = {
          ...draft.current,
          session_id: sessionId,
          question_version: loadedVersion.current,
          ...(native ? { updated_at: savedAt.current } : {}),
        };
        saveQueue.current = saveQueue.current
          .catch(() => {})
          .then(async () => {
            await api(`/drafts/${encodeURIComponent(questionId)}`, {
              method: "PUT",
              body: JSON.stringify({
                ...finalDraft,
                ...(native ? { updated_at: savedAt.current } : {}),
              }),
              keepalive: true,
            });
          })
          .catch(() => {
            /* Local recovery remains available. */
          });
      }
    };
  }, [questionId, questionVersion, sessionId]);
  async function save(next: Draft = draft.current) {
    const invalid = workspaceError(next.written_workspace ?? undefined);
    if (invalid) {
      setError(invalid);
      throw new Error(invalid);
    }
    const seq = ++saveSequence.current;
    setSaveStatus("Autosaving draft…");
    const request = saveQueue.current
      .catch(() => {})
      .then(async () => {
        const result = await api<Draft>(
          `/drafts/${encodeURIComponent(questionId)}`,
          {
            method: "PUT",
            body: JSON.stringify({
              ...next,
              session_id: sessionId,
              question_version: question?.version,
              ...(native ? { updated_at: savedAt.current } : {}),
            }),
          },
        );
        savedAt.current = result.updated_at ?? null;
        savedContent.current = JSON.stringify(next);
      });
    saveQueue.current = request;
    try {
      await request;
      if (seq === saveSequence.current)
        setSaveStatus(
          JSON.stringify(draft.current) === savedContent.current
            ? "Draft autosaved"
            : "Draft changed · autosave pending",
        );
    } catch (e) {
      if (seq === saveSequence.current) {
        setSaveStatus("Autosave failed · local recovery kept");
        setError(message(e));
      }
      throw e;
    }
  }
  useEffect(() => {
    const flush = (event: Event) => {
      if (ready.current)
        (event as CustomEvent<Promise<unknown>[]>).detail.push(save());
    };
    window.addEventListener("forgepad:flush", flush);
    return () => window.removeEventListener("forgepad:flush", flush);
  }, [question?.version, sessionId]);
  useEffect(() => {
    if (!native) return;
    let live = true;
    let stop: (() => void) | undefined;
    void nativeEvents((event) => {
      if (
        event.type !== "draft_updated" ||
        (event.data as { question_id?: string })?.question_id !== questionId
      )
        return;
      void saveQueue.current
        .catch(() => {})
        .then(async () => {
          const latest = await api<Draft>(
            `/drafts/${encodeURIComponent(questionId)}?version=${loadedVersion.current}`,
          );
          if (!live) return;
          if (JSON.stringify(draft.current) === savedContent.current) {
            savedAt.current = latest.updated_at ?? null;
            const next = normalizeDraft(question!, latest);
            savedContent.current = JSON.stringify(next);
            draft.current = next;
            setFiles(next.files);
            setLegacyAnswer(next.answer);
            setWorkspace(next.written_workspace ?? undefined);
            setActiveFile((previous) => draftTab(next.files, previous));
          } else setExternalDraft(latest);
        })
        .catch((e) => {
          if (live) setError(message(e));
        });
    }).then((fn) => {
      if (live) stop = fn;
      else fn();
    });
    return () => {
      live = false;
      stop?.();
    };
  }, [questionId, question?.version]);
  useEffect(() => {
    draft.current = {
      files,
      answer,
      ...(workspace ? { written_workspace: workspace } : {}),
    };
    if (!ready.current || recoveryDraft) return;
    const recovery = JSON.stringify({
      ...draft.current,
      question_version: loadedVersion.current,
      updated_at: savedAt.current,
    });
    try {
      localStorage.setItem(
        `forgepad.v1.recovery.${questionId}.v${loadedVersion.current}`,
        recovery,
      );
    } catch {
      setError(
        (previous) =>
          previous ||
          "Local recovery storage is unavailable. Drafts can still autosave; use More → Export draft to keep another copy.",
      );
    }
    if (JSON.stringify(draft.current) === savedContent.current) return;
    setSaveStatus("Draft changed · autosave pending");
    const timer = setTimeout(() => {
      void save(draft.current).catch(() => {});
    }, 650);
    return () => clearTimeout(timer);
  }, [files, answer, workspace, questionId, recoveryDraft]);
  useEffect(() => {
    if (!run || !["queued", "running"].includes(run.status)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await api<Run>(`/runs/${run.id}`);
        if (cancelled) return;
        setRun(result);
        setExecutionError("");
        if (["queued", "running"].includes(result.status))
          timer = setTimeout(() => void poll(), 700);
        else void onSaved();
      } catch (e) {
        if (!cancelled) {
          setExecutionError(
            `Could not refresh test results: ${message(e)}. Retrying…`,
          );
          timer = setTimeout(() => void poll(), 1800);
        }
      }
    };
    timer = setTimeout(() => void poll(), 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [run?.id, run?.status, onSaved]);
  const running = busy || (!!run && ["queued", "running"].includes(run.status));
  const mode = question ? questionMode(question) : "coding";
  const coding = mode === "coding";
  const resultsStale =
    runFiles !== null &&
    (Object.keys(files).length !== Object.keys(runFiles).length ||
      Object.entries(files).some(([file, code]) => code !== runFiles[file]));
  const diagnostics = useMemo(
    () =>
      parseDiagnostics(
        [
          run?.result?.compiler_output ?? "",
          ...(run?.result?.tests?.map((test) => test.stderr ?? "") ?? []),
        ].join("\n"),
        runFiles ?? {},
      ),
    [run?.result, runFiles],
  );
  const activeDiagnostics = useMemo(
    () =>
      resultsStale
        ? []
        : diagnostics.filter((item) => item.file === activeFile),
    [diagnostics, activeFile, resultsStale],
  );
  const executionStatus = busy
    ? `Saving draft before ${runMode === "run" ? "running all tests" : "submitting all tests"}…`
    : run?.status === "queued"
      ? "Queued · waiting for the isolated runner…"
      : "Compiling and running all tests…";
  async function execute(mode: "run" | "submit") {
    if (browserPreview || running || !Object.keys(draft.current.files).length)
      return;
    setError("");
    setExecutionError("");
    setResultsOpen(true);
    setMobilePane("workspace");
    setRunMode(mode);
    setRun(null);
    const snapshot = draft.current;
    setRunFiles(snapshot.files);
    setBusy(true);
    try {
      await save(snapshot);
      setRun(
        await post<Run>("/runs", {
          question_id: questionId,
          files: snapshot.files,
          question_version: question?.version,
          mode,
          session_id: sessionId,
        }),
      );
    } catch (e) {
      setExecutionError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function saveCheckpoint() {
    if (!ready.current || checkpointSaving) return;
    const snapshot = draft.current;
    setCheckpointSaving(true);
    try {
      if (native)
        await post("/events", {
          kind: "code_snapshot",
          question_id: questionId,
          session_id: sessionId,
          data: snapshot,
        });
      await save(snapshot);
      const cp = {
        ...snapshot,
        question_version: question?.version,
        at: new Date().toISOString(),
      };
      localStorage.setItem(
        `forgepad.v1.checkpoint.${questionId}.v${question?.version}`,
        JSON.stringify(cp),
      );
      setCheckpoint(cp);
    } catch (e) {
      setError(message(e));
    } finally {
      setCheckpointSaving(false);
    }
  }
  function focusEditor() {
    setMobilePane("workspace");
    if (short) setResultsOpen(false);
    requestAnimationFrame(() => editor.current?.focus());
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector(
          '[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"]',
        )
      )
        return;
      if (
        e.code === "KeyE" &&
        e.altKey &&
        e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        coding &&
        activeFile &&
        !resetConfirm &&
        !showCheckpoint &&
        !moreOpen
      ) {
        e.preventDefault();
        focusEditor();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveCheckpoint();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && coding && !running) {
        e.preventDefault();
        if (!resetConfirm && !showCheckpoint)
          void execute(e.shiftKey ? "submit" : "run");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  if (unsupportedDraft)
    return (
      <section className="page">
        <h1>Draft opened read-only</h1>
        <p role="alert">{error}</p>
        <button
          onClick={() => download(`${questionId}-draft.json`, unsupportedDraft)}
        >
          Export original draft
        </button>
        <button onClick={onBrowse}>Back to Question Library</button>
      </section>
    );
  if (!question)
    return (
      <div className="page">
        {error ? (
          <div className="error-banner" role="alert">
            {error}
            <button onClick={onBrowse}>Back to Question Library</button>
          </div>
        ) : (
          <div className="empty">Loading problem and draft…</div>
        )}
      </div>
    );
  const actionBar = (
    <div className="run-toolbar">
      {!coding && workspace && (
        <div className="assessment-controls">
          <label className="quick-confidence">
            Confidence
            <select
              value={confidence}
              onChange={(event) =>
                setWorkspace({
                  ...workspace,
                  confidence: event.target
                    .value as WrittenWorkspace["confidence"],
                })
              }
            >
              <option value="partial">Partial understanding</option>
              <option value="confident">Confident</option>
              <option value="uncertain">Uncertain</option>
            </select>
          </label>
          <Popover.Root>
            <Popover.Trigger className="text-button">
              Self-assessment
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                className="workspace-more"
                side="top"
                align="start"
                sideOffset={8}
              >
                <h2>Self-assessment</h2>
                <p>
                  Confidence is your own assessment; it is separate from
                  executable test results.
                </p>
                <label>
                  Reflection (optional)
                  <textarea
                    rows={3}
                    maxLength={10000}
                    value={reflection}
                    onChange={(event) =>
                      setWorkspace({
                        ...workspace,
                        reflection: event.target.value,
                      })
                    }
                    placeholder="What would you revisit?"
                  />
                </label>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
      )}
      {coding && (
        <p className="execution-help" id="execution-help">
          {browserPreview
            ? "Edit and save here. Compile and submit on desktop."
            : "Run checks without affecting progress. Submit runs the same tests and records the attempt."}
        </p>
      )}
      <div className="button-row">
        {run && ["queued", "running"].includes(run.status) ? (
          <button
            className="secondary"
            onClick={() =>
              void api(`/runs/${run.id}`, { method: "DELETE" })
                .then(() => {
                  setRun({ ...run, status: "cancelled" });
                  setExecutionError("");
                })
                .catch((e) => setExecutionError(message(e)))
            }
          >
            <Square size={13} />
            Cancel execution
          </button>
        ) : null}
        {coding ? (
          <>
            <button
              disabled={browserPreview || running || !Object.keys(files).length}
              title="Compile and run all tests (Ctrl/Cmd+Enter)"
              aria-describedby="execution-help"
              onClick={() => void execute("run")}
            >
              <Play size={14} />
              Run all tests
            </button>
            <button
              className="primary"
              disabled={browserPreview || running || !Object.keys(files).length}
              title="Submit all tests (Shift+Ctrl/Cmd+Enter)"
              aria-describedby="execution-help"
              onClick={() => void execute("submit")}
            >
              Submit all tests
            </button>
          </>
        ) : (
          <button
            className="primary"
            disabled={busy || dictating || !answer.trim() || !!validationError}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await save();
                await post("/attempts", {
                  question_id: questionId,
                  session_id: sessionId,
                  question_version: question.version,
                  answer,
                  confidence,
                  reflection,
                  written_workspace: workspace,
                });
                setSaveStatus("Response submitted");
                await onSaved();
              } catch (e) {
                setError(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Check size={15} />
            {busy ? "Saving…" : "Submit response"}
          </button>
        )}
      </div>
    </div>
  );
  return (
    <div
      ref={root}
      className={`practice-page practice-instrument ${problemCollapsed ? "problem-collapsed" : ""} ${narrow ? "practice-narrow" : ""} ${short ? "practice-short" : ""} ${resultsOpen ? "results-open" : ""}`}
      data-pane={mobilePane}
      data-mode={mode}
    >
      <div className="practice-heading">
        <button
          className="icon-button"
          aria-label="Back to Question Library"
          onClick={onBrowse}
        >
          <ChevronLeft size={19} />
        </button>
        <div className="instrument-project">
          {sessionId && (
            <div className="instrument-path">
              Mock interview · {modeNames[mode]}
            </div>
          )}
          <h1>{question.title}</h1>
          <div className="instrument-project-meta">
            <span className={`badge ${question.difficulty}`}>
              {question.difficulty}
            </span>
            <span>{question.duration_minutes} min</span>
            <span title={question.id}>v{question.version}</span>
            <span className="workspace-status">
              <span className="save-status" role="status">
                {saveStatus}
              </span>
            </span>
          </div>
        </div>
        <div className="practice-actions">
          <button
            className="secondary problem-visibility"
            aria-expanded={!problemCollapsed}
            aria-controls="problem-panel"
            onClick={() => {
              const collapsed = !problemCollapsed;
              setProblemCollapsed(collapsed);
              localStorage.setItem(
                "forgepad.problem.collapsed",
                String(collapsed),
              );
            }}
          >
            {problemCollapsed ? (
              <PanelLeftOpen size={15} />
            ) : (
              <PanelLeftClose size={15} />
            )}
            {problemCollapsed ? "Show problem" : "Hide problem"}
          </button>
          <button
            className="secondary"
            title="Save a manual restore point on this device (Ctrl/Cmd+S)"
            disabled={checkpointSaving}
            onClick={() => void saveCheckpoint()}
          >
            <Save size={15} />
            <span>
              {checkpointSaving ? "Saving checkpoint…" : "Save checkpoint"}
            </span>
          </button>
          <Popover.Root open={moreOpen} onOpenChange={setMoreOpen}>
            <Popover.Trigger
              ref={moreButton}
              className="secondary"
              aria-label="More workspace actions"
            >
              More
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                className="workspace-more"
                sideOffset={8}
                align="end"
              >
                <h2>Workspace actions</h2>
                <div className="workspace-more-actions">
                  {coding && (
                    <button
                      className="text-button"
                      onClick={() => {
                        setFiles((previous) =>
                          Object.fromEntries(
                            Object.entries(previous).map(([name, code]) => [
                              name,
                              code
                                .split("\n")
                                .map((line) => line.trimEnd())
                                .join("\n")
                                .replace(/\n*$/, "\n"),
                            ]),
                          ),
                        );
                      }}
                    >
                      Format whitespace
                    </button>
                  )}
                  <button
                    className="text-button"
                    onClick={(event) => {
                      dialogTrigger.current = moreButton.current;
                      setMoreOpen(false);
                      setResetConfirm(true);
                    }}
                  >
                    <RotateCcw size={12} />
                    Reset to starter files
                  </button>
                  <button
                    className="text-button"
                    disabled={!checkpoint}
                    title={
                      checkpoint
                        ? `Replace draft with checkpoint from ${new Date(checkpoint.at).toLocaleString()}`
                        : "Save a checkpoint first"
                    }
                    onClick={(event) => {
                      dialogTrigger.current = moreButton.current;
                      setMoreOpen(false);
                      setShowCheckpoint(true);
                    }}
                  >
                    Restore saved checkpoint
                  </button>
                </div>
                <button
                  className="text-button"
                  onClick={() =>
                    download(`${questionId}-draft.json`, draft.current)
                  }
                >
                  <Download size={14} />
                  Export draft
                </button>
                <p className="muted-text">
                  Drafts autosave. A checkpoint keeps a manual restore point on
                  this device.
                </p>
                <p className="checkpoint-status">
                  {checkpoint
                    ? `Checkpoint saved: ${new Date(checkpoint.at).toLocaleString()}`
                    : "No checkpoint saved yet."}
                </p>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </div>
      {narrow && (
        <div
          className="workspace-pane-tabs"
          role="tablist"
          aria-label="Practice panes"
          onKeyDown={navigateTabs}
        >
          {["problem", "workspace"].map((pane) => (
            <button
              key={pane}
              role="tab"
              aria-selected={mobilePane === pane}
              tabIndex={mobilePane === pane ? 0 : -1}
              aria-controls={
                pane === "problem" ? "problem-panel" : "work-panel"
              }
              onClick={() => setMobilePane(pane)}
            >
              {pane === "problem" ? "Problem" : "Workspace"}
            </button>
          ))}
        </div>
      )}
      {(error || validationError) && (
        <div className="error-banner" role="alert">
          {error || validationError}
          <button
            className="icon-button"
            aria-label="Dismiss error"
            onClick={() => setError("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {recoveryDraft && (
        <div className="notice" role="status">
          <p>
            Local recovery contains different work. Choose which draft to use.
          </p>
          <div className="button-row">
            <button
              onClick={() => {
                setFiles(recoveryDraft.files);
                setLegacyAnswer(recoveryDraft.answer);
                setWorkspace(recoveryDraft.written_workspace ?? undefined);
                setActiveFile((previous) =>
                  draftTab(recoveryDraft.files, previous),
                );
                setRecoveryDraft(null);
              }}
            >
              Recover local edits
            </button>
            <button onClick={() => setRecoveryDraft(null)}>
              Use saved draft
            </button>
          </div>
        </div>
      )}
      {externalDraft && (
        <div className="notice" role="status">
          <p>
            HeyClicky saved a newer draft. Your edits are kept in local
            recovery.
          </p>
          <div className="button-row">
            <button
              onClick={() => {
                savedAt.current = externalDraft.updated_at ?? null;
                localStorage.setItem(
                  `forgepad.v1.conflict.${questionId}`,
                  JSON.stringify(draft.current),
                );
                setFiles(externalDraft.files);
                setLegacyAnswer(externalDraft.answer);
                setWorkspace(
                  normalizeDraft(question, externalDraft).written_workspace ??
                    undefined,
                );
                setActiveFile((previous) =>
                  draftTab(externalDraft.files, previous),
                );
                setExternalDraft(null);
                setError("");
              }}
            >
              Load HeyClicky draft
            </button>
            <button
              onClick={() => {
                savedAt.current = externalDraft.updated_at ?? null;
                setExternalDraft(null);
                void save().catch(() => {});
              }}
            >
              Keep my edits
            </button>
          </div>
        </div>
      )}
      <div
        className="practice-layout"
        ref={layout}
        style={{
          gridTemplateColumns:
            problemCollapsed || narrow
              ? "minmax(0, 1fr)"
              : `minmax(220px, ${paneWidth}%) 12px minmax(0, 1fr)`,
        }}
      >
        <section
          className="problem-pane"
          id="problem-panel"
          aria-label="Problem panel"
          hidden={narrow ? mobilePane !== "problem" : problemCollapsed}
        >
          <div className="instrument-panel-label">
            <span aria-hidden="true">01</span> Brief
          </div>
          <div
            className="tabs"
            role="tablist"
            aria-label="Question details"
            onKeyDown={navigateTabs}
          >
            {(["problem", "hints", "rubric"] as const).map((t) => (
              <button
                role="tab"
                aria-selected={tab === t}
                id={`problem-tab-${t}`}
                aria-controls="problem-tab-content"
                tabIndex={tab === t ? 0 : -1}
                key={t}
                className={tab === t ? "active" : ""}
                onClick={() => setTab(t)}
              >
                {t === "problem"
                  ? "Problem"
                  : t === "hints"
                    ? "Hints"
                    : "Review criteria"}
              </button>
            ))}
          </div>
          <div
            className="problem-content"
            id="problem-tab-content"
            role="tabpanel"
            aria-labelledby={`problem-tab-${tab}`}
            tabIndex={0}
          >
            {tab === "problem" ? (
              <>
                <div className="eyebrow">{question.topics.join(" / ")}</div>
                <div className="prose">{question.prompt}</div>
                {question.constraints?.length > 0 && (
                  <>
                    <h3>Constraints</h3>
                    <ul>
                      {question.constraints.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </>
                )}
                {(question.test_config?.tests?.length ?? 0) > 0 && (
                  <>
                    <h3>
                      Visible test cases ({question.test_config?.tests.length})
                    </h3>
                    {question.test_config?.tests.map((t) => (
                      <details key={t.id}>
                        <summary>{t.name}</summary>
                        <div className="example">
                          <span>{t.fixture ? "TEST FIXTURE" : "INPUT"}</span>
                          <pre>
                            {t.fixture || t.stdin || "(no standard input)"}
                          </pre>
                          <span>EXPECTED OUTPUT</span>
                          <pre>{t.expected_stdout || "(empty)"}</pre>
                        </div>
                      </details>
                    ))}
                  </>
                )}
                {question.source && (
                  <div className="source-note">
                    Source:{" "}
                    {question.source.url ? (
                      <a
                        href={question.source.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {question.source.name}
                      </a>
                    ) : (
                      question.source.name
                    )}{" "}
                    · {question.source.license}
                  </div>
                )}
              </>
            ) : tab === "hints" ? (
              <>
                <h2>Hints</h2>
                <p className="muted-text">Open one when you need a nudge.</p>
                {question.hints?.map((hint, i) => (
                  <details
                    key={i}
                    onToggle={(e) => {
                      if (native && e.currentTarget.open)
                        void post("/events", {
                          kind: "hint_request",
                          question_id: questionId,
                          session_id: sessionId,
                          data: { hint_index: i },
                        }).catch((e) => setError(message(e)));
                    }}
                  >
                    <summary>Hint {i + 1}</summary>
                    <p>{hint}</p>
                  </details>
                ))}
                {!question.hints?.length && (
                  <p>No hints provided for this question.</p>
                )}
                {native &&
                  (question.coaching_available === false ? (
                    <p className="muted-text">
                      Coaching is available in practice. Use the interviewer for
                      clarifications during a strict interview.
                    </p>
                  ) : (
                    <QuestionCoach
                      question={question}
                      sessionId={sessionId}
                      answer={workspace ? coachText(workspace) : answer}
                      files={files}
                    />
                  ))}
              </>
            ) : (
              <>
                <h2>Review criteria</h2>
                <ul>
                  {question.rubric?.map((criterion, i) => (
                    <li key={i}>{criterion}</li>
                  ))}
                </ul>
                <p className="muted-text">
                  Use these criteria to reflect on correctness, tradeoffs, and
                  clarity.
                </p>
              </>
            )}
          </div>
        </section>
        {!problemCollapsed && !narrow && (
          <PaneDivider
            container={layout}
            value={paneWidth}
            onChange={resizePane}
          />
        )}
        <section
          className="work-pane"
          id="work-panel"
          ref={workPane}
          hidden={narrow && mobilePane !== "workspace"}
          aria-label="Question workspace"
        >
          <div className="instrument-panel-label instrument-stage-label">
            <span aria-hidden="true">{problemCollapsed ? "01" : "02"}</span>
            {coding
              ? "Source"
              : mode === "design"
                ? "Architecture"
                : "Response"}
            {coding && (
              <span className="instrument-stage-note">
                {Object.keys(files).length}{" "}
                {Object.keys(files).length === 1 ? "file" : "files"}
              </span>
            )}
            {coding && activeFile && (
              <button
                type="button"
                className="instrument-focus"
                aria-keyshortcuts="Alt+Shift+E"
                title="Focus code editor (Option/Alt + Shift + E)"
                onClick={focusEditor}
              >
                Focus editor
              </button>
            )}
          </div>
          {coding ? (
            <>
              <div className="editor-toolbar">
                <div
                  className="file-tabs"
                  role="tablist"
                  aria-label="Source files"
                  onKeyDown={navigateTabs}
                >
                  {Object.keys(files).map((file, index) => (
                    <button
                      role="tab"
                      aria-selected={file === activeFile}
                      tabIndex={file === activeFile ? 0 : -1}
                      id={`source-file-${index}`}
                      aria-controls="source-editor"
                      className={activeFile === file ? "active" : ""}
                      key={file}
                      onClick={() => setActiveFile(file)}
                    >
                      <FileCode2 size={14} />
                      {file}
                    </button>
                  ))}
                  <button
                    className="icon-button"
                    title="Add file"
                    aria-label="Add source file"
                    onClick={() => {
                      const name = window.prompt(
                        "Filename (C/C++ source or header, no directories)",
                      );
                      if (!name) return;
                      if (
                        !/^[\w.-]+\.(c|cpp|cc|h|hpp)$/.test(name) ||
                        name.includes("..")
                      ) {
                        setError(
                          "Use a flat filename ending in .c, .cpp, .cc, .h, or .hpp.",
                        );
                        return;
                      }
                      if (name in files) {
                        setActiveFile(name);
                        return;
                      }
                      setFiles({ ...files, [name]: "" });
                      setActiveFile(name);
                    }}
                  >
                    <Plus size={14} />
                  </button>
                </div>
                <div className="button-row">
                  <button
                    className="text-button autocomplete-trigger"
                    aria-label="Autocomplete"
                    title="Show code suggestions (Ctrl+Space). Use arrows to choose, Tab to accept, and Escape to close."
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      editor.current?.focus();
                      editor.current?.trigger(
                        "toolbar",
                        "editor.action.triggerSuggest",
                        {},
                      );
                    }}
                  >
                    Autocomplete
                    <kbd>Ctrl Space</kbd>
                  </button>
                  <select
                    aria-label="Editor font size"
                    value={fontSize}
                    onChange={(e) => {
                      const size = Number(e.target.value);
                      setFontSize(size);
                      localStorage.setItem(
                        "forgepad.editor.fontSize",
                        String(size),
                      );
                    }}
                  >
                    {[12, 14, 16, 18, 20].map((n) => (
                      <option key={n} value={n}>
                        {n}px
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div
                className="editor-container"
                id="source-editor"
                role="tabpanel"
                aria-labelledby={
                  activeFile
                    ? `source-file-${Object.keys(files).indexOf(activeFile)}`
                    : undefined
                }
              >
                {activeFile ? (
                  <Suspense
                    fallback={
                      <div className="empty">Opening local editor…</div>
                    }
                  >
                    {" "}
                    <Editor
                      path={`${questionId}/v${question.version}/${sessionId ?? "practice"}/${activeFile}`}
                      language={question.language === "c" ? "c" : "cpp"}
                      theme={theme === "dark" ? "vs-dark" : "light"}
                      value={files[activeFile] ?? ""}
                      workspaceFiles={files}
                      diagnostics={activeDiagnostics}
                      revealPosition={
                        editorLocation?.file === activeFile
                          ? editorLocation
                          : undefined
                      }
                      onChange={(value) =>
                        setFiles((previous) => ({
                          ...previous,
                          [activeFile]: value ?? "",
                        }))
                      }
                      onMount={(instance) => {
                        editor.current = instance;
                      }}
                      options={{
                        fontSize,
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        tabSize: 4,
                        insertSpaces: true,
                        wordWrap: "off",
                        lineHeight: Math.round(fontSize * 1.6),
                        accessibilitySupport: "auto",
                        ariaLabel: `${activeFile} code editor. Autocomplete: Control+Space. Toggle Tab key focus mode: Control+M.`,
                      }}
                    />
                  </Suspense>
                ) : (
                  <div className="empty">Add a source file to begin.</div>
                )}
              </div>
              <div className="editor-bottom">
                <span>
                  {question.language === "cpp" ? "C++17" : "C11"} · UTF-8
                </span>
                <span className="autocomplete-status">
                  Ctrl + M: let Tab move focus
                </span>
              </div>
            </>
          ) : (
            <div className="written-response">
              {workspace && (
                <ReasoningWorkspace
                  question={question}
                  workspace={workspace}
                  onChange={setWorkspace}
                  section={activeSection}
                  onSectionChange={setSection}
                  dictating={dictating}
                  voice={
                    <>
                      <VoiceInput
                        questionId={questionId}
                        sessionId={sessionId}
                        disabled={busy}
                        onBusyChange={setDictating}
                        onText={(text) =>
                          setSectionText(
                            (previous) =>
                              `${previous}${previous ? " " : ""}${text}`,
                          )
                        }
                      />
                      {native && activeText.trim() && (
                        <TranscriptCleanup
                          key={activeSection}
                          text={activeText}
                          questionId={questionId}
                          onApply={setSectionText}
                          disabled={dictating || busy}
                        />
                      )}
                    </>
                  }
                />
              )}
            </div>
          )}
          {(!narrow || mobilePane === "workspace") && actionBar}
          {coding && resultsOpen && !short && (
            <ResultsDivider
              container={workPane}
              height={effectiveResultsHeight}
              onChange={(height) => {
                setResultsHeight(height);
                localStorage.setItem("forgepad.results.height", String(height));
              }}
            />
          )}
          {coding && (
            <section
              id="execution-output"
              style={
                {
                  "--results-height": `${effectiveResultsHeight}px`,
                } as React.CSSProperties
              }
              className="output-panel"
              aria-label="Execution output"
              aria-busy={running}
            >
              <div className="section-header">
                <button
                  className="text-button results-toggle"
                  aria-expanded={resultsOpen}
                  aria-controls="results-body"
                  onClick={() => setResultsOpen(!resultsOpen)}
                >
                  {resultsOpen
                    ? short
                      ? "Back to editor"
                      : "Hide results"
                    : "Show results"}
                </button>
                <h2>
                  <span className="instrument-terminal-mark" aria-hidden="true">
                    ›_
                  </span>
                  Output &amp; test results
                </h2>
                {run && (
                  <span
                    role="status"
                    className={`badge ${run.result?.status === "passed" ? "success" : ""}`}
                  >
                    {readable(run.result?.status ?? run.status)}
                  </span>
                )}
              </div>
              <div
                className="results-body"
                id="results-body"
                hidden={!resultsOpen}
              >
                {executionError && (
                  <p className="execution-error" role="alert">
                    {executionError}
                  </p>
                )}
                {running ? (
                  <div className="execution-progress">
                    <p role="status">
                      <LoaderCircle size={16} className="spinning" />
                      {executionStatus}
                    </p>
                    <div
                      className="execution-progress-track"
                      role="progressbar"
                      aria-label="Test execution in progress"
                    >
                      <span />
                    </div>
                  </div>
                ) : !run ? (
                  <div className="output-empty">
                    <span className="terminal-prompt">›_</span>
                    <p>
                      {executionError
                        ? "Execution could not start. Your code is still in the editor."
                        : browserPreview
                          ? "Compiler and test results require the desktop app."
                          : "Run all tests to see output and compiler diagnostics here."}
                    </p>
                    <small>
                      Ctrl / ⌘ + Enter: all tests · Shift + Ctrl / ⌘ + Enter:
                      submit all tests
                    </small>
                  </div>
                ) : run.result ? (
                  <>
                    <div className="instrument-run-block">
                      <p className="result-context" role="status">
                        <span
                          className="instrument-terminal-mark"
                          aria-hidden="true"
                        >
                          ›_
                        </span>
                        {runMode === "run"
                          ? "Complete test run"
                          : "Full test submission"}
                        {run.attempt_id ? " · Attempt recorded" : ""}
                        {resultsStale
                          ? " · Code changed since these results. Run again to update."
                          : ""}
                      </p>
                      <div className="result-summary">
                        <strong role="status">
                          {run.result.total > 0
                            ? `${run.result.passed} / ${run.result.total} tests passed`
                            : ["compilation_error", "compile_error"].includes(
                                  run.result.status,
                                )
                              ? "Compilation failed · no tests ran"
                              : run.result.status === "unavailable"
                                ? "Runner unavailable · no tests ran"
                                : run.result.status === "unsupported"
                                  ? "No executable tests for this question"
                                  : run.result.status === "cancelled"
                                    ? "Execution cancelled"
                                    : "No test results returned"}
                        </strong>
                        {run.result.elapsed_ms !== undefined && (
                          <span>{run.result.elapsed_ms} ms</span>
                        )}
                      </div>
                    </div>
                    {diagnostics.length > 0 && (
                      <div
                        className="editor-diagnostics"
                        aria-label="Source diagnostics"
                      >
                        <h3>Source diagnostics</h3>
                        <ul>
                          {diagnostics.map((item, index) => (
                            <li key={index}>
                              <button
                                disabled={resultsStale}
                                title={
                                  resultsStale
                                    ? "Run tests again to update source locations"
                                    : `Go to ${item.file}, line ${item.line}, column ${item.column}`
                                }
                                onClick={() => {
                                  setActiveFile(item.file);
                                  setEditorLocation({
                                    file: item.file,
                                    lineNumber: item.line,
                                    column: item.column,
                                  });
                                }}
                              >
                                <span
                                  className={`diagnostic-severity ${item.severity}`}
                                >
                                  {item.severity}
                                </span>
                                <code>
                                  {item.file}:{item.line}:{item.column}
                                </code>
                                <span>{item.message}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {run.result.compiler_output && (
                      <pre
                        className="compiler-output"
                        tabIndex={0}
                        aria-label="Compiler output"
                      >
                        {run.result.compiler_output}
                      </pre>
                    )}
                    {run.result.tests?.map((test) => (
                      <details
                        className="test-result"
                        key={test.id}
                        open={test.status !== "passed"}
                      >
                        <summary>
                          <span
                            className={`test-dot ${test.status === "passed" ? "passed" : "failed"}`}
                          />
                          <strong>{test.name || test.id}</strong>
                          <span className="muted-text">Visible</span>
                          <span className="badge">{readable(test.status)}</span>
                        </summary>
                        {
                          <>
                            <h4>Output</h4>
                            <pre tabIndex={0}>{test.stdout || "(empty)"}</pre>
                          </>
                        }
                        {test.expected_stdout !== undefined && (
                          <>
                            <h4>Expected output</h4>
                            <pre tabIndex={0}>
                              {test.expected_stdout || "(empty)"}
                            </pre>
                          </>
                        )}
                        {test.stderr && (
                          <>
                            <h4>Diagnostics</h4>
                            <pre tabIndex={0}>{test.stderr}</pre>
                          </>
                        )}
                      </details>
                    ))}
                  </>
                ) : (
                  <div className="empty">
                    {run.status === "cancelled"
                      ? "Run cancelled."
                      : "Waiting for the isolated runner…"}
                  </div>
                )}
              </div>
            </section>
          )}
        </section>
      </div>
      {narrow && mobilePane === "problem" && actionBar}
      <Dialog.Root
        open={resetConfirm || showCheckpoint}
        onOpenChange={(open) => {
          if (!open) {
            setResetConfirm(false);
            setShowCheckpoint(false);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content
            className="modal small-modal restore-dialog"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              dialogTrigger.current?.focus();
            }}
          >
            <div className="modal-body">
              <Dialog.Title>
                {resetConfirm
                  ? "Reset to starter files?"
                  : "Restore saved checkpoint?"}
              </Dialog.Title>
              <Dialog.Description>
                {resetConfirm
                  ? "Replace all files in your current draft with the question’s starter files. This replacement will autosave. Your saved checkpoint will be kept."
                  : `Replace your current draft with the checkpoint from ${checkpoint ? new Date(checkpoint.at).toLocaleString() : ""}. This replacement will autosave.`}
              </Dialog.Description>
              <div className="modal-actions">
                <button
                  onClick={() => {
                    setResetConfirm(false);
                    setShowCheckpoint(false);
                  }}
                >
                  Cancel
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    const next = resetConfirm
                      ? normalizeDraft(question, {
                          files: question.starter_files,
                          answer: "",
                          written_workspace: createWorkspace(question),
                        })
                      : normalizeDraft(question, checkpoint!);
                    setFiles(next.files);
                    setLegacyAnswer(next.answer);
                    setWorkspace(next.written_workspace ?? undefined);
                    setActiveFile((previous) => draftTab(next.files, previous));
                    setResetConfirm(false);
                    setShowCheckpoint(false);
                  }}
                >
                  {resetConfirm
                    ? "Reset draft to starter files"
                    : "Restore checkpoint to draft"}
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
