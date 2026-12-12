import { useEffect, useState } from "react";
import { ArrowRight, Clock, Play, Route } from "lucide-react";
import { api, message, post } from "./api";
import { native } from "./native";
import { QuestionStatus } from "./QuestionStatus";
import { ProgressMeter } from "./ui";
import type { DashboardData, Roadmap } from "./dashboardData";
import type { Question } from "./api";
import "./library-instrument.css";
/** Keep browser selections on the chosen path. The native service has its own
 * selector; the HTTP service accepts a question_id, not a roadmap_id. */
export function nextBrowserStep(
  roadmap: Roadmap,
  questions: Question[],
  due: string[],
  timed = false,
) {
  const available = roadmap.steps.filter(
    (step) =>
      step.available &&
      !questions.some((q) => q.id === step.question_id && q.archived),
  );
  return (
    available.find((step) => due.includes(step.question_id)) ??
    available.find((step) =>
      ["not_started", "needs_review"].includes(step.status),
    ) ??
    available.find(
      (step) => !["mastered", "self_reviewed"].includes(step.status),
    ) ??
    available.find((step) => step.status !== "mastered") ??
    (timed ? available[0] : undefined)
  );
}

export function DesktopFeature() {
  return (
    <div className="page">
      <div className="empty">
        <Route size={30} />
        <h2>Open the Signal Reps desktop app</h2>
        <p>
          This workflow uses the native Rust service and your local workspace.
        </p>
        <p>
          The browser edition still supports the question bank, editor, and
          existing history.
        </p>
      </div>
    </div>
  );
}
export function RoadmapsPage({
  onPractice,
  questions,
  onInterview,
}: {
  questions: Question[];
  onPractice: (id: string, version?: number) => void;
  onInterview: (id: string) => void;
}) {
  const [due, setDue] = useState<string[]>([]);
  const [roadmaps, setRoadmaps] = useState<Roadmap[]>([]),
    [selected, setSelected] = useState(
      sessionStorage.getItem("forgepad.roadmap") ??
        "complete-firmware-interview",
    ),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    void (
      native
        ? api<Roadmap[]>("/roadmaps")
        : api<DashboardData>("/dashboard").then((d) => {
            setDue(d.due_reviews.map((review) => review.question_id));
            return d.roadmaps;
          })
    )
      .then(setRoadmaps)
      .catch((e) => setError(message(e)))
      .finally(() => setLoading(false));
  }, []);

  const roadmap = roadmaps.find((r) => r.id === selected) ?? roadmaps[0];
  const groups = roadmap ? topicGroups(roadmap.steps) : [];
  const chapterId = (index: number) => `roadmap-chapter-${index + 1}`;
  function openStep(id: string) {
    const q = questions.find((item) => item.id === id);
    if (q?.session_id) onInterview(q.session_id);
    else
      onPractice(
        id,
        q?.progress_status === "in_progress" ? q.draft_version : undefined,
      );
  }
  async function next(timed = false) {
    if (!roadmap) return;
    setBusy(true);
    setError("");
    try {
      const step = native
        ? undefined
        : nextBrowserStep(roadmap, questions, due, timed);
      if (!native && !step) {
        setError(
          "No unfinished questions on this path. Choose an exercise below to review.",
        );
        return;
      }
      if (native) await post(`/roadmaps/${roadmap.id}/activate`, {});
      if (timed) {
        const r = await post<{ id: string }>("/interviews", {
          ...(native
            ? { roadmap_id: roadmap.id }
            : { question_id: step!.question_id }),
          duration_minutes: 30,
          kind: "mixed",
        });
        onInterview(r.id);
      } else if (step) openStep(step.question_id);
      else {
        const next = await api<{ question: { id: string } }>(
          `/roadmaps/${roadmap.id}/next`,
        );
        openStep(next.question.id);
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page roadmap-page instrument-roadmaps">
      <div className="instrument-index-head">
        <div>
          <p className="instrument-eyebrow">Preparation index / 02</p>
          <h2>Preparation roadmaps</h2>
          <p className="instrument-index-deck">
            Build the fundamentals one topic at a time, then rehearse under a
            timer.
          </p>
        </div>
        <button
          className="primary"
          disabled={!roadmap || busy}
          onClick={() => void next()}
        >
          <Play size={15} />
          Continue roadmap
        </button>
      </div>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {loading && (
        <p role="status" className="instrument-roadmap-state">
          Loading learning paths…
        </p>
      )}
      {!loading && !roadmap && !error && (
        <p className="instrument-roadmap-state">
          No learning paths are available.
        </p>
      )}
      <div className="instrument-roadmap-grid">
        <aside className="instrument-roadmap-index" aria-label="Roadmap index">
          <div className="roadmap-picker">
            <label className="instrument-rail-label" htmlFor="roadmap-path">
              Learning path
            </label>
            <select
              disabled={busy || !roadmaps.length}
              id="roadmap-path"
              value={roadmap?.id ?? ""}
              onChange={(e) => {
                setError("");
                setSelected(e.target.value);
                sessionStorage.setItem("forgepad.roadmap", e.target.value);
              }}
            >
              {!roadmaps.length && <option value="">No available paths</option>}
              {roadmaps.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
            {roadmap && (
              <div className="roadmap-picker-progress">
                <span>
                  {roadmap.solved} / {roadmap.total} solved · {roadmap.mastered}{" "}
                  mastered
                </span>
                <ProgressMeter
                  value={roadmap.completion_percent}
                  label="Learning path completion"
                />
              </div>
            )}
          </div>
          {groups.length > 0 && (
            <nav
              className="instrument-chapter-index"
              aria-label="Chapters on this path"
            >
              <p className="instrument-rail-label">On this path</p>
              {groups.map((group, i) => (
                <button
                  key={group.title}
                  onClick={() => {
                    const heading = document.getElementById(chapterId(i));
                    heading?.focus({ preventScroll: true });
                    heading?.scrollIntoView({ block: "start" });
                  }}
                >
                  <span aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {group.title}
                </button>
              ))}
            </nav>
          )}
        </aside>
        {roadmap && (
          <section className="instrument-course">
            <div className="instrument-course-heading">
              <div>
                <h2>{roadmap.title}</h2>
                <p>{roadmap.description}</p>
              </div>
              <button disabled={busy} onClick={() => void next(true)}>
                <Clock size={15} />
                30-minute interview
              </button>
            </div>
            <details className="roadmap-rule">
              <summary>How mastery works</summary>
              <p>{roadmap.mastery_rule}</p>
            </details>
            <div className="roadmap-steps">
              {groups.map((group, i) => (
                <section className="topic-node" key={group.title}>
                  <div className="topic-node-heading">
                    <span className="topic-node-marker" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h3 tabIndex={-1} id={chapterId(i)}>
                        {group.title}
                      </h3>
                      <p>
                        {i
                          ? `Recommended foundation: ${groups[i - 1].title}`
                          : "Start here · no prerequisites"}
                      </p>
                    </div>
                    <span>
                      {
                        group.steps.filter((s) =>
                          ["solved", "mastered"].includes(s.status),
                        ).length
                      }{" "}
                      / {group.steps.length} solved
                    </span>
                  </div>
                  <div className="topic-questions">
                    {group.steps.map((step) => (
                      <button
                        key={step.question_id}
                        disabled={!step.available}
                        className={`question-row roadmap-step ${step.status}`}
                        onClick={() => openStep(step.question_id)}
                      >
                        <span className="step-number">
                          <QuestionStatus
                            status={
                              step.available ? step.status : "unavailable"
                            }
                            marker
                          />
                        </span>
                        <span className="row-main">
                          <strong>{step.title ?? step.question_id}</strong>
                          <small>{step.topics?.join(" · ")}</small>
                        </span>
                        <span className="step-status">
                          <QuestionStatus
                            status={
                              step.available ? step.status : "unavailable"
                            }
                          />
                        </span>
                        <ArrowRight size={14} />
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function topicGroups(steps: Roadmap["steps"]) {
  const definitions = [
    {
      title: "C and memory foundations",
      ids: ["volatile-atomicity", "vector-table", "little-endian-read"],
    },
    {
      title: "Bits and integer safety",
      ids: [
        "register-field",
        "popcount32",
        "saturating-add",
        "align-up",
        "reverse-bits",
      ],
    },
    {
      title: "Time and state machines",
      ids: ["timer-rollover", "sequence-window", "debounce-state"],
    },
    {
      title: "Buffers and data integrity",
      ids: ["bounded-ring", "frame-checksum", "crc8-atm", "sample-lower-bound"],
    },
    {
      title: "Peripheral interfaces",
      ids: [
        "uart-frame-recovery",
        "spi-sensor",
        "i2c-stuck-low",
        "adc-average",
      ],
    },
    {
      title: "Concurrency and system design",
      ids: [
        "dma-cache",
        "priority-inversion",
        "boot-power-loss",
        "sensor-pipeline",
        "linux-serial",
      ],
    },
  ];
  const assigned = new Set(definitions.flatMap((g) => g.ids));
  return [
    ...definitions.map((g) => ({
      title: g.title,
      steps: steps.filter((s) => g.ids.includes(s.question_id)),
    })),
    {
      title: "Additional exercises",
      steps: steps.filter((s) => !assigned.has(s.question_id)),
    },
  ].filter((g) => g.steps.length);
}
