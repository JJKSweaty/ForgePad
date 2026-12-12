import type { Dispatch, SetStateAction } from "react";
import type { LibraryFilters } from "./libraryFilters";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check,
  Bookmark,
  ChevronRight,
  Download,
  FileJson,
  MoreHorizontal,
  Plus,
  Search,
  Upload,
  X,
} from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import * as Dialog from "@radix-ui/react-dialog";
import { api, download, message, post, readable } from "./api";
import { QuestionStatus } from "./QuestionStatus";
import {
  clearAuthoringRecovery,
  readRecoveredText,
  writeAuthoringRecovery,
} from "./questionAuthoringRecovery";
import "./authoring-instrument.css";
import type { Question } from "./api";
import { questionAction, questionState, stateLabels } from "./learning";
import "./library-instrument.css";
import { native } from "./native";

const importRecoveryKey = "forgepad.authoring.import.v1";

export function QuestionBank({
  questions,
  onPractice,
  refresh,
  onAuthor,
  onSession,
  filters,
  onFiltersChange,
}: {
  questions: Question[];
  onPractice: (id: string, version?: number) => void;
  refresh: () => Promise<void>;
  onAuthor?: () => void;
  onSession?: (id: string) => void;
  filters: LibraryFilters;
  onFiltersChange: Dispatch<SetStateAction<LibraryFilters>>;
}) {
  const desktopAuthor = native ? onAuthor : undefined;
  const {
    query,
    type,
    difficulty,
    topic,
    status,
    bookmarked,
    archived,
    sort,
    minutes,
  } = filters;
  const update = <K extends keyof LibraryFilters>(
    key: K,
    value: LibraryFilters[K],
  ) => onFiltersChange((current) => ({ ...current, [key]: value }));
  const setQuery = (value: string) => update("query", value);
  const setType = (value: string) => update("type", value);
  const setDifficulty = (value: string) => update("difficulty", value);
  const setTopic = (value: string) => update("topic", value);
  const setStatus = (value: string) => update("status", value);
  const setBookmarked = (value: boolean) => update("bookmarked", value);
  const setArchived = (value: boolean) => update("archived", value);
  const setMinutes = (value: number) => update("minutes", value);
  const setSort = (value: string) => update("sort", value);
  const [search, setSearch] = useState(() => query.trim().toLowerCase()),
    [importing, setImporting] = useState(false),
    [error, setError] = useState(""),
    [page, setPage] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const statusPrefix = useId();
  const results = useRef<HTMLElement>(null);
  function changePage(next: number) {
    setPage(next);
    results.current?.scrollIntoView({ block: "start" });
    results.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim().toLowerCase()), 180);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    setPage(0);
  }, [
    search,
    type,
    difficulty,
    topic,
    status,
    bookmarked,
    archived,
    sort,
    minutes,
  ]);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.key === "/" &&
        !document.querySelector('[role="dialog"]') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !target.closest("input,textarea,select,[contenteditable=true]")
      ) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const topics = useMemo(
    () => [...new Set(questions.flatMap((q) => q.topics))].sort(),
    [questions],
  );
  const filtered = useMemo(
    () =>
      questions
        .filter(
          (q) =>
            (archived || !q.archived) &&
            (!bookmarked || q.bookmarked) &&
            (!minutes || q.duration_minutes <= minutes) &&
            (!type || q.type === type) &&
            (!difficulty || q.difficulty === difficulty) &&
            (!topic || q.topics.includes(topic)) &&
            (!status || questionState(q) === status) &&
            `${q.title} ${q.description} ${q.topics.join(" ")} ${q.language}`
              .toLowerCase()
              .includes(search),
        )
        .sort((a, b) => {
          if (sort === "title") return a.title.localeCompare(b.title);
          if (sort === "duration")
            return (
              a.duration_minutes - b.duration_minutes ||
              a.title.localeCompare(b.title)
            );
          if (sort === "difficulty")
            return (
              ["beginner", "intermediate", "advanced", "expert"].indexOf(
                a.difficulty,
              ) -
                ["beginner", "intermediate", "advanced", "expert"].indexOf(
                  b.difficulty,
                ) || a.title.localeCompare(b.title)
            );
          return (
            (b.last_activity_at ?? "").localeCompare(
              a.last_activity_at ?? "",
            ) || a.title.localeCompare(b.title)
          );
        }),
    [
      questions,
      archived,
      bookmarked,
      type,
      difficulty,
      topic,
      status,
      search,
      sort,
      minutes,
    ],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 40)),
    current = Math.min(page, pages - 1);
  const chips: [string, () => void][] = [];
  if (minutes) chips.push([`Up to ${minutes} min`, () => setMinutes(0)]);
  if (query) chips.push([`Search: ${query}`, () => setQuery("")]);
  if (type) chips.push([readable(type), () => setType("")]);
  if (difficulty) chips.push([difficulty, () => setDifficulty("")]);
  if (topic) chips.push([topic, () => setTopic("")]);
  if (status)
    chips.push([
      stateLabels[status as keyof typeof stateLabels],
      () => setStatus(""),
    ]);
  if (bookmarked) chips.push(["Bookmarked", () => setBookmarked(false)]);
  if (archived) chips.push(["Including archived", () => setArchived(false)]);
  const clear = () => {
    setMinutes(0);
    setQuery("");
    setType("");
    setDifficulty("");
    setTopic("");
    setStatus("");
    setBookmarked(false);
    setArchived(false);
  };
  const open = (q: Question) =>
    q.session_id && onSession
      ? onSession(q.session_id)
      : onPractice(
          q.id,
          questionState(q) === "in_progress" ? q.draft_version : undefined,
        );
  async function patch(q: Question, changes: Record<string, boolean>) {
    setError("");
    try {
      await api(`/questions/${encodeURIComponent(q.id)}`, {
        method: "PATCH",
        body: JSON.stringify(changes),
      });
      await refresh();
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <div className="page library-page instrument-library">
      <div className="instrument-index-head">
        <div>
          <p className="instrument-eyebrow">Practice index / 01</p>
          <h2>Question Library</h2>
          <p className="instrument-index-deck">
            Find a firmware exercise and get straight to work.
          </p>
        </div>
        <div className="button-row">
          {desktopAuthor && (
            <button className="primary" onClick={desktopAuthor}>
              <Plus size={15} />
              Add question
            </button>
          )}
          <button
            className={desktopAuthor ? "secondary" : "primary"}
            data-import-entry
            onClick={() => setImporting(true)}
          >
            {desktopAuthor ? (
              <>
                <Upload size={14} /> Import JSON
              </>
            ) : (
              <>
                <Plus size={15} /> Add question
              </>
            )}
          </button>
          <Popover.Root>
            <Popover.Trigger
              className="icon-button"
              aria-label="Library actions"
            >
              <MoreHorizontal size={18} />
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                className="action-menu"
                align="end"
                sideOffset={6}
              >
                <Popover.Close onClick={() => setImporting(true)}>
                  <Upload size={14} />
                  Import questions
                </Popover.Close>
                <Popover.Close
                  onClick={() =>
                    void api("/questions/export/all")
                      .then((d) => download("forgepad-questions.json", d))
                      .catch((e) => setError(message(e)))
                  }
                >
                  <Download size={14} />
                  Export questions
                </Popover.Close>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </div>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="instrument-library-grid">
        <aside
          className="instrument-refinery"
          aria-label="Refine the question library"
        >
          <p className="instrument-rail-label">Refine the index</p>
          <div className="library-filters">
            <label className="search-field">
              <Search size={16} />
              <input
                ref={input}
                aria-label="Search questions"
                placeholder="Find a question by title, topic or keyword"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <kbd aria-hidden="true">/</kbd>
            </label>
            <div className="library-switches">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={bookmarked}
                  onChange={(e) => setBookmarked(e.target.checked)}
                />
                Bookmarked
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={archived}
                  onChange={(e) => setArchived(e.target.checked)}
                />
                Show archived
              </label>
            </div>
            <div className="filters">
              <select
                aria-label="Question type"
                value={type}
                onChange={(e) => setType(e.target.value)}
              >
                <option value="">All types</option>
                {["coding", "theory", "debugging", "design", "code_review"].map(
                  (x) => (
                    <option key={x} value={x}>
                      {readable(x)}
                    </option>
                  ),
                )}
              </select>
              <select
                aria-label="Difficulty"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
              >
                <option value="">All difficulties</option>
                {["beginner", "intermediate", "advanced", "expert"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <select
                aria-label="Topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              >
                <option value="">All topics</option>
                {topics.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <select
                aria-label="Progress status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">All states</option>
                {Object.entries(stateLabels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                aria-label="Practice time limit"
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
              >
                <option value={0}>Any length</option>
                {[15, 30, 45].map((n) => (
                  <option key={n} value={n}>
                    Up to {n} min
                  </option>
                ))}
              </select>
              <select
                aria-label="Sort questions"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                {Object.entries({
                  recent: "Recent activity",
                  difficulty: "Difficulty",
                  title: "Title",
                  duration: "Duration",
                }).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </aside>
        <div className="instrument-ledger">
          {chips.length > 0 && (
            <div
              className="filter-chips"
              role="group"
              aria-label="Active library filters"
            >
              {chips.map(([label, remove], i) => (
                <button
                  key={`${i}-${label}`}
                  onClick={remove}
                  aria-label={`Remove filter ${label}`}
                >
                  {label}
                  <X size={12} />
                </button>
              ))}
              <button className="text-button" onClick={clear}>
                Clear filters
              </button>
            </div>
          )}
          <div className="list-caption instrument-ledger-caption">
            <span role="status">
              {filtered.length}{" "}
              {filtered.length === 1 ? "question" : "questions"}
            </span>
            <span>
              {
                filtered.filter((q) => questionState(q) === "in_progress")
                  .length
              }{" "}
              in progress ·{" "}
              {
                filtered.filter((q) => questionState(q) === "needs_review")
                  .length
              }{" "}
              to review
            </span>
          </div>
          {filtered.length > 0 && (
            <div className="instrument-ledger-key" aria-hidden="true">
              <span>Exercise</span>
              <span>Topics</span>
              <span>Progress</span>
              <span>Action</span>
            </div>
          )}
          <section
            ref={results}
            tabIndex={-1}
            className="question-list dense-list"
            aria-label="Question Library"
          >
            {filtered.slice(current * 40, current * 40 + 40).map((q) => (
              <article
                className={`library-row progress-${questionState(q)} ${q.archived ? "archived" : ""}`}
                key={q.id}
                data-progress={questionState(q)}
              >
                <button
                  className="row-open-target"
                  onClick={() => open(q)}
                  aria-label={`${questionAction(q)} ${q.title}`}
                  aria-describedby={`${statusPrefix}-${q.id}`}
                  title={`${questionAction(q)} ${q.title}`}
                />
                <QuestionStatus status={questionState(q)} marker />
                <div className="library-row-title">
                  <h3>{q.title}</h3>
                  <div className="library-row-meta">
                    <span>{readable(q.type)}</span>
                    <span>{q.difficulty}</span>
                    <span>{q.duration_minutes} min</span>
                  </div>
                </div>
                <span
                  className="library-row-topics"
                  title={q.topics.join(" · ")}
                >
                  {q.topics.join(" · ")}
                </span>
                <div
                  className="question-status-stack"
                  id={`${statusPrefix}-${q.id}`}
                >
                  <QuestionStatus status={questionState(q)} />
                  {q.has_completed && questionState(q) !== "completed" && (
                    <small className="completion-history">
                      <Check size={12} aria-hidden="true" />
                      Previously completed
                    </small>
                  )}
                </div>
                <span className="row-action-label">
                  {questionAction(q)}
                  <ChevronRight size={15} />
                </span>
                <button
                  className={`bookmark-button row-control ${q.bookmarked ? "selected" : ""}`}
                  aria-label={`${q.bookmarked ? "Remove bookmark from" : "Bookmark"} ${q.title}`}
                  aria-pressed={!!q.bookmarked}
                  onClick={() => void patch(q, { bookmarked: !q.bookmarked })}
                >
                  <Bookmark
                    size={17}
                    fill={q.bookmarked ? "currentColor" : "none"}
                  />
                </button>
                <Popover.Root>
                  <Popover.Trigger
                    className="icon-button row-control"
                    aria-label={`Actions for ${q.title}`}
                  >
                    <MoreHorizontal size={17} />
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      className="action-menu"
                      align="end"
                      sideOffset={5}
                    >
                      <Popover.Close
                        onClick={() => void patch(q, { archived: !q.archived })}
                      >
                        {q.archived ? "Unarchive" : "Archive"}
                      </Popover.Close>
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
              </article>
            ))}
            {!filtered.length && (
              <div className="compact-empty">
                <strong>No matching questions</strong>
                <p>
                  {chips.length
                    ? "Your active filters returned no questions. Remove a filter or clear filters to see more."
                    : "Add or import a question to start practicing."}
                </p>
                {chips.length > 0 && (
                  <button onClick={clear}>Clear filters</button>
                )}
              </div>
            )}
          </section>
          {pages > 1 && (
            <nav className="pagination" aria-label="Question pages">
              <button
                disabled={current === 0}
                onClick={() => changePage(current - 1)}
              >
                Previous
              </button>
              <span>
                {current + 1} / {pages}
              </span>
              <button
                disabled={current + 1 === pages}
                onClick={() => changePage(current + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </div>
      </div>
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onPublished={refresh}
          onPractice={onPractice}
        />
      )}
    </div>
  );
}
function ImportDialog({
  onClose,
  onPublished,
  onPractice,
}: {
  onPractice: (id: string, version?: number) => void;
  onClose: () => void;
  onPublished: () => Promise<void>;
}) {
  const [source, setSource] = useState(
      () => readRecoveredText(importRecoveryKey) ?? "",
    ),
    [idea, setIdea] = useState(""),
    [difficulty, setDifficulty] = useState("intermediate"),
    [duration, setDuration] = useState(30),
    [language, setLanguage] = useState("c"),
    [kind, setKind] = useState("coding"),
    [prompt, setPrompt] = useState(""),
    [busy, setBusy] = useState(false),
    [errors, setErrors] = useState<string[]>([]),
    [preview, setPreview] = useState<{
      valid: boolean;
      question?: Question;
      token?: string;
      errors: string[];
    } | null>(null),
    [published, setPublished] = useState(false),
    [recoveryAvailable, setRecoveryAvailable] = useState(true);
  const written = kind === "theory" || kind === "design";
  const [copyStatus, setCopyStatus] = useState("");
  const promptField = useRef<HTMLTextAreaElement>(null);
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const errorHeading = useRef<HTMLDivElement>(null);
  const openingControl = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (preview?.valid) previewHeading.current?.focus();
  }, [preview]);
  useEffect(() => {
    if (errors.length) errorHeading.current?.focus();
  }, [errors]);
  // A validation token must never outlive the text that was checked.
  const sourceRevision = useRef(0);
  function editSource(text: string) {
    sourceRevision.current += 1;
    setSource(text);
    if (text)
      setRecoveryAvailable(writeAuthoringRecovery(importRecoveryKey, text));
    else clearAuthoringRecovery(importRecoveryKey);
    setErrors([]);
    setPreview(null);
  }
  async function loadExample(example: "coding" | "theory") {
    if (
      source.trim() &&
      !window.confirm("Replace your current JSON with a worked example?")
    )
      return;
    const revision = sourceRevision.current;
    setBusy(true);
    try {
      const module =
        example === "coding"
          ? await import("./importExamples/coding.json")
          : await import("./importExamples/theory.json");
      if (revision === sourceRevision.current) {
        editSource(JSON.stringify(module.default, null, 2));
        sourceInput.current?.focus();
      }
    } catch (e) {
      setErrors([message(e)]);
    } finally {
      setBusy(false);
    }
  }
  async function validate() {
    const revision = sourceRevision.current;
    setBusy(true);
    setErrors([]);
    setPreview(null);
    try {
      let question: unknown;
      try {
        question = JSON.parse(source);
      } catch {
        setErrors([
          "This is not valid JSON. Paste the complete package without Markdown code fences, or load a .json file.",
        ]);
        return;
      }
      if (
        !question ||
        typeof question !== "object" ||
        Array.isArray(question)
      ) {
        setErrors([
          "Paste one JSON question object, not a list or a plain-text prompt.",
        ]);
        return;
      }
      const pack = question as Record<string, unknown>;
      if (pack.type === "coding" || pack.test_config) {
        const files = Object.entries(pack.starter_files ?? {});
        const cpp = pack.language === "cpp";
        const reference = new Map(
          Object.entries(pack.reference_solution ?? {}),
        );
        if (
          files.length &&
          reference.size === files.length &&
          files.every(([name, code]) => reference.get(name) === code)
        ) {
          setErrors([
            "starter_files: replace the complete reference with a non-solving stub.",
          ]);
          return;
        }
        if (
          !files.some(
            ([name, body]) =>
              (cpp ? /\.(?:cpp|cc)$/ : /\.c$/).test(name) &&
              typeof body === "string" &&
              /\{[\s\S]*\}/.test(
                body.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ""),
              ),
          )
        ) {
          setErrors([
            `starter_files: supply an editable ${cpp ? "solution.cpp" : "solution.c"} (or equivalent) with the exact function signature and stub body, not just a header.`,
          ]);
          return;
        }
      }
      const result = await post<{
        valid: boolean;
        question?: Question;
        token?: string;
        errors: string[];
      }>("/imports/validate", { question });
      if (sourceRevision.current !== revision) return;
      setPreview(result);
      setErrors(result.errors ?? []);
    } catch (e) {
      if (sourceRevision.current === revision) setErrors([message(e)]);
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!preview?.token) return;
    setBusy(true);
    try {
      await post("/imports/publish", { token: preview.token });
      setPublished(true);
      clearAuthoringRecovery(importRecoveryKey);
      await onPublished();
    } catch (e) {
      setErrors([message(e)]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="record-overlay" />
        <Dialog.Content
          className="record-dialog instrument-import"
          aria-describedby="import-description"
          onOpenAutoFocus={(event) => {
            openingControl.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            if (sourceInput.current) {
              event.preventDefault();
              sourceInput.current.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (openingControl.current?.isConnected)
              openingControl.current.focus();
            else
              document
                .querySelector<HTMLButtonElement>("[data-import-entry]")
                ?.focus();
          }}
        >
          <header className="import-dialog-heading">
            <div>
              <p className="authoring-kicker">Question library / Import</p>
              <Dialog.Title>Import a question</Dialog.Title>
            </div>
            <Dialog.Close
              className="icon-button"
              aria-label="Close dialog"
              disabled={busy}
            >
              <X size={17} />
            </Dialog.Close>
          </header>
          <Dialog.Description
            id="import-description"
            className="import-description"
          >
            Paste or load one JSON package. Validate it, review what will be
            added, then publish.
          </Dialog.Description>
          {published ? (
            <div className="empty">
              <Check size={30} />
              <h3>Question published</h3>
              <p>It is now available in your question bank.</p>
              {preview?.question && (
                <button
                  className="primary"
                  onClick={() => {
                    onClose();
                    onPractice(preview.question!.id, preview.question!.version);
                  }}
                >
                  Open question
                </button>
              )}
              <button onClick={onClose}>Done</button>
            </div>
          ) : (
            <div className="import-working">
              <div className="button-row import-examples">
                <span>Start with an example</span>
                <button
                  disabled={busy}
                  onClick={() => void loadExample("coding")}
                >
                  C function
                </button>
                <button
                  disabled={busy}
                  onClick={() => void loadExample("theory")}
                >
                  Theory
                </button>
              </div>
              <details
                className="import-generator"
                onChangeCapture={() => {
                  setPrompt("");
                  setCopyStatus("");
                }}
              >
                <summary>Generate an authoring prompt</summary>
                <p>
                  Describe a problem, then copy the resulting prompt to your
                  preferred AI. Paste its JSON below. No text is sent to a model
                  here.
                </p>
                <fieldset
                  disabled={busy}
                  className="generator-options"
                  style={{ border: 0, padding: 0, margin: 0 }}
                >
                  <label>
                    Difficulty
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value)}
                    >
                      <option value="beginner">Easy</option>
                      <option value="intermediate">Medium</option>
                      <option value="advanced">Hard</option>
                    </select>
                  </label>
                  <label>
                    Duration
                    <select
                      value={duration}
                      onChange={(e) => setDuration(Number(e.target.value))}
                    >
                      {[15, 30, 45].map((n) => (
                        <option key={n} value={n}>
                          {n} minutes
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Language
                    <select
                      value={written ? "independent" : language}
                      disabled={written}
                      onChange={(e) => setLanguage(e.target.value)}
                    >
                      {written && (
                        <option value="independent">Independent</option>
                      )}
                      <option value="c">C11</option>
                      <option value="cpp">C++17</option>
                    </select>
                  </label>
                  <label>
                    Type
                    <select
                      value={kind}
                      onChange={(e) => setKind(e.target.value)}
                    >
                      {["coding", "theory", "debugging", "design"].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                </fieldset>
                <div className="inline-form">
                  <input
                    aria-label="Question idea"
                    disabled={busy}
                    maxLength={5000}
                    placeholder="e.g. A fixed-size ring buffer for UART bytes"
                    value={idea}
                    onChange={(e) => setIdea(e.target.value)}
                  />
                  <button
                    disabled={!idea.trim() || busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const result = await post<{ prompt: string }>(
                          "/generator-prompt",
                          {
                            idea,
                            difficulty,
                            duration_minutes: duration,
                            language: written ? "independent" : language,
                            type: kind,
                          },
                        );
                        setPrompt(result.prompt);
                      } catch (e) {
                        setErrors([message(e)]);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Generate prompt
                  </button>
                </div>
                {prompt && (
                  <>
                    <textarea
                      ref={promptField}
                      aria-label="Generated authoring prompt"
                      rows={8}
                      value={prompt}
                      readOnly
                    />
                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(prompt);
                          setCopyStatus("Copied");
                        } catch {
                          promptField.current?.focus();
                          promptField.current?.select();
                          setCopyStatus(
                            "Prompt selected. Use ⌘C or Ctrl+C to copy.",
                          );
                        }
                      }}
                    >
                      Copy prompt
                    </button>
                    <span role="status">{copyStatus}</span>
                  </>
                )}
              </details>
              <div className="section-header compact-header">
                <label htmlFor="question-json">Question JSON</label>
                <div className="button-row">
                  <button
                    className="text-button"
                    onClick={() =>
                      void api("/schema")
                        .then((schema) =>
                          download("bitready-question-schema.json", schema),
                        )
                        .catch((e) => setErrors([message(e)]))
                    }
                  >
                    <FileJson size={14} />
                    Schema
                  </button>
                  <label className="file-button">
                    <Upload size={14} />
                    Load file
                    <input
                      type="file"
                      accept=".json,application/json"
                      disabled={busy}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        e.target.value = "";
                        const revision = ++sourceRevision.current;
                        setPreview(null);
                        setBusy(true);
                        try {
                          const text = await file.text();
                          if (sourceRevision.current === revision)
                            editSource(text);
                        } catch (e) {
                          if (sourceRevision.current === revision)
                            setErrors([message(e)]);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
              <textarea
                ref={sourceInput}
                id="question-json"
                aria-describedby="import-source-meta"
                spellCheck={false}
                className="code-input"
                rows={12}
                placeholder={
                  '{\n  "schema_version": "1.0",\n  "id": "your-question",\n  ...\n}'
                }
                value={source}
                readOnly={busy && !!preview?.token}
                onChange={(e) => editSource(e.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    (event.metaKey || event.ctrlKey) &&
                    !event.nativeEvent.isComposing &&
                    !busy &&
                    source.trim()
                  ) {
                    event.preventDefault();
                    void validate();
                  }
                }}
              />
              <p id="import-source-meta" className="import-source-meta">
                {source.length.toLocaleString()} characters ·{" "}
                {recoveryAvailable
                  ? "Unpublished text recovers on this device."
                  : "Local recovery unavailable; copy the text before closing."}
              </p>
              {errors.length > 0 && (
                <div
                  className="error-banner"
                  ref={errorHeading}
                  role="alert"
                  tabIndex={-1}
                >
                  <ul>
                    {errors.map((error, i) => (
                      <li key={i}>{error}</li>
                    ))}
                  </ul>
                </div>
              )}
              {preview?.valid && (
                <div className="validation-preview">
                  <h3 ref={previewHeading} tabIndex={-1}>
                    <Check size={18} />
                    Validation passed
                  </h3>
                  <strong>
                    {preview.question?.title ?? "Question package"}
                  </strong>
                  <p>{preview.question?.description}</p>
                  {Object.entries(preview.question?.starter_files ?? {}).map(
                    ([name, code]) => (
                      <details key={name}>
                        <summary>Starter · {name}</summary>
                        <pre className="authoring-preview-text">{code}</pre>
                      </details>
                    ),
                  )}
                  {preview.question?.test_config && (
                    <p>
                      {preview.question.test_config.tests.length} public tests ·
                      Reference passed
                    </p>
                  )}
                  {!!preview.question?.prompt && (
                    <details>
                      <summary>Read the full question</summary>
                      <div className="authoring-preview-text">
                        {preview.question.prompt}
                      </div>
                    </details>
                  )}
                  <p>
                    {preview.question?.type} · {preview.question?.difficulty} ·{" "}
                    {preview.question?.duration_minutes} minutes
                  </p>
                </div>
              )}
              <div className="modal-actions">
                <Dialog.Close disabled={busy}>Close</Dialog.Close>
                {preview?.valid && preview.token ? (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => void publish()}
                  >
                    {busy ? "Publishing…" : "Confirm and publish"}
                  </button>
                ) : (
                  <button
                    className="primary"
                    disabled={busy || !source.trim()}
                    onClick={() => void validate()}
                  >
                    {busy ? "Validating…" : "Validate package"}
                    {!busy && <kbd aria-hidden="true">⌘/Ctrl ↵</kbd>}
                  </button>
                )}
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
