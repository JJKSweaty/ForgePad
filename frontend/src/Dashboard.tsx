import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Clock,
  Code2,
  Timer,
  MessagesSquare,
  ListFilter,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { useLearningTimezone } from "./useLearningTimezone";
import { shortDate } from "./learning";
import { api, message, post } from "./api";
import { native, nativeEvents } from "./native";
import { duration, eventLabel } from "./dashboardData";
import type {
  Continuation,
  DashboardData,
  GitHubStatus,
} from "./dashboardData";
import { PathSignal } from "./PathSignal";
import { Heatmap } from "./Heatmap";
import { EmptyState, PageHeader, ProgressMeter } from "./ui";
export function Dashboard({
  onPractice,
  onSession,
  onRoadmap,
  onSettings,
  onBrowse,
  onProgress,
  onInterview,
  refreshToken,
}: {
  onPractice: (id: string, version?: number) => void;
  onSession: (id: string) => void;
  onRoadmap: (id: string) => void;
  onSettings: () => void;
  onBrowse: (topic?: string, minutes?: number) => void;
  onInterview: () => void;
  refreshToken: number;
  onProgress: () => void;
}) {
  const [data, setData] = useState<DashboardData | null>(null),
    [github, setGithub] = useState<GitHubStatus | null>(null),
    [error, setError] = useState(""),
    [continuing, setContinuing] = useState(false);
  const timezone = useLearningTimezone();
  const request = useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const d = await api<DashboardData>(
        `/dashboard?timezone=${encodeURIComponent(timezone)}`,
      );
      if (id !== request.current) return;
      setData(d);
      setError("");
    } catch (e) {
      if (id === request.current) setError(message(e));
    }
  }, [timezone]);
  useEffect(() => {
    let live = true;
    void load();
    void api<GitHubStatus>("/integrations/github")
      .then((g) => {
        if (live) setGithub(g);
      })
      .catch(() => {
        /* GitHub is optional; local rendering never waits on it. */
      });
    let dispose: (() => void) | undefined;
    void nativeEvents((event) => {
      if (
        [
          "workspace_changed",
          "run_complete",
          "session_updated",
          "activity_changed",
        ].includes(event.type)
      )
        void load();
      if (event.type === "github_changed")
        void api<GitHubStatus>("/integrations/github")
          .then(setGithub)
          .catch((e) => setError(message(e)));
    }).then((fn) => {
      if (live) dispose = fn;
      else fn();
    });
    return () => {
      live = false;
      request.current += 1;
      dispose?.();
    };
  }, [load, refreshToken]);
  const navigate = (next: Continuation) => {
    if (next.kind === "session" && next.session) onSession(next.session.id);
    else if (next.question)
      onPractice(
        next.question.id,
        next.kind === "draft" ? next.question.version : undefined,
      );
    else onBrowse();
  };
  async function continuePractice() {
    setContinuing(true);
    setError("");
    try {
      const fresh = await api<DashboardData>(
        `/dashboard?timezone=${encodeURIComponent(timezone)}`,
      );
      setData(fresh);
      navigate(fresh.continuation);
    } catch (e) {
      setError(message(e));
    } finally {
      setContinuing(false);
    }
  }
  async function continueRoadmap(id: string) {
    setContinuing(true);
    setError("");
    try {
      if (native) {
        await post(`/roadmaps/${id}/activate`, {});
        const next = await api<{ question: { id: string } }>(
          `/roadmaps/${id}/next`,
        );
        onPractice(next.question.id);
      } else onRoadmap(id);
    } catch (e) {
      setError(message(e));
    } finally {
      setContinuing(false);
    }
  }
  async function syncGithub() {
    try {
      setGithub(await post<GitHubStatus>("/integrations/github/refresh", {}));
    } catch (e) {
      setError(message(e));
    }
  }
  if (!data)
    return (
      <div className="page dashboard-page">
        <PageHeader title="Dashboard" />
        {error ? (
          <div className="error-banner" role="alert">
            {error}
            <button onClick={() => void load()}>Retry</button>
          </div>
        ) : (
          <div className="dashboard-loading" role="status">
            Loading your preparation record…
          </div>
        )}
      </div>
    );
  const c = data.continuation,
    q = c.question,
    m = data.metrics,
    path = data.roadmaps.find((r) => r.id === c.roadmap_id) ?? data.roadmaps[0];
  const resume = c.kind === "session" || c.kind === "draft";
  const upcomingReviews = data.due_reviews.filter(
    (review) => review.question_id !== q?.id,
  );
  const weak = data.recommendations?.weak_topics.slice(0, 2) ?? [];
  const goals =
    data.recommendations?.goals
      .filter((goal) => goal.status !== "complete")
      .slice(0, 2) ?? [];
  const hasSuggestions =
    upcomingReviews.length > 0 || weak.length > 0 || goals.length > 0;
  return (
    <div className="page dashboard-page">
      <h1 className="sr-only">Dashboard</h1>
      {error && (
        <div className="error-banner" role="alert">
          {error}
          <button onClick={() => void load()}>Retry</button>
        </div>
      )}
      <div className="study-focus">
        <section className="continue-practice" aria-labelledby="continue-title">
          <div className="continue-copy">
            <div className="section-kicker">
              <time className="dashboard-date" dateTime={data.today}>
                {new Intl.DateTimeFormat(undefined, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                }).format(new Date(data.today + "T12:00:00Z"))}
              </time>
              {c.kind === "session"
                ? "Mock interview"
                : c.kind === "draft"
                  ? "Continue draft"
                  : "Up next"}
              {q && (
                <span>
                  {q.type.replaceAll("_", " ")} · {q.difficulty}
                </span>
              )}
            </div>
            <h2 id="continue-title">
              {q?.title ?? "Choose your first question"}
            </h2>
            {q ? (
              <div className="continue-meta">
                <span>
                  <Clock size={13} />
                  {c.session
                    ? c.session.paused
                      ? "Paused"
                      : `${Math.ceil(c.session.remaining_seconds / 60)} min remaining`
                    : `${q.duration_minutes} min`}
                </span>
                {q.topics.length > 0 && (
                  <span>{q.topics.slice(0, 3).join(" · ")}</span>
                )}
              </div>
            ) : (
              <p>Browse the library or import your own exercise.</p>
            )}
          </div>
          <div className="continue-row">
            <button
              className="primary"
              disabled={continuing}
              onClick={() => void continuePractice()}
            >
              {continuing
                ? "Opening…"
                : resume
                  ? "Resume"
                  : q
                    ? "Start Practice"
                    : "Browse questions"}
              <ArrowRight size={16} />
            </button>
            {c.last_activity_at && (
              <span>Last active {shortDate(c.last_activity_at, timezone)}</span>
            )}
            {!resume &&
              q &&
              data.due_reviews.some(
                (review) => review.question_id === q.id,
              ) && <span>Review due</span>}
          </div>
        </section>
        <section
          className="dashboard-roadmaps"
          aria-labelledby="roadmaps-title"
        >
          <div className="path-heading">
            <h2 id="roadmaps-title">Your learning path</h2>
            <button
              className="text-button"
              onClick={() => onRoadmap(path?.id ?? c.roadmap_id)}
            >
              All roadmaps <ArrowRight size={13} />
            </button>
          </div>
          {path ? (
            <>
              <h3>{path.title}</h3>
              <PathSignal path={path} current={q?.id} />
              <ProgressMeter
                value={path.completion_percent}
                label={`${path.title} completion`}
              />
              <div className="path-details">
                <span>
                  <strong>
                    {path.solved} / {path.total}
                  </strong>{" "}
                  solved · {path.mastered} mastered
                </span>
                <button
                  className="text-button"
                  disabled={continuing}
                  onClick={() => void continueRoadmap(path.id)}
                >
                  {native ? "Continue" : "View path"} <ChevronRight size={14} />
                </button>
              </div>
            </>
          ) : (
            <p>No learning paths available.</p>
          )}
        </section>
      </div>
      <section className="study-actions" aria-label="Recommended next actions">
        <button onClick={() => onBrowse()}>
          <ListFilter size={15} />
          Question Library
        </button>
        <button onClick={() => onBrowse("", 15)}>
          <Timer size={15} />
          15 min or less
        </button>
        <button onClick={onInterview}>
          <MessagesSquare size={15} />
          Mock Interview
        </button>
        {data.due_reviews.length > 0 && (
          <button onClick={onProgress}>
            <RotateCcw size={15} />
            {data.due_reviews.length} due for review
          </button>
        )}
      </section>
      {hasSuggestions && (
        <section
          className="study-suggestions"
          aria-label="Personalized practice"
        >
          {upcomingReviews.slice(0, 2).map((r) => (
            <button
              key={r.question_id}
              onClick={() => onPractice(r.question_id)}
            >
              Review {r.title}
              <ArrowRight size={13} />
            </button>
          ))}
          {weak.map((t) => (
            <button key={t.topic} onClick={() => onBrowse(t.topic)}>
              Revisit {t.topic} ({t.needs_review})<ArrowRight size={13} />
            </button>
          ))}
          {goals.map((g) => (
            <button
              key={g.id}
              onClick={() =>
                g.question_id
                  ? onPractice(g.question_id)
                  : g.topic
                    ? onBrowse(g.topic)
                    : onProgress()
              }
            >
              Goal: {g.title}
              <ArrowRight size={13} />
            </button>
          ))}
        </section>
      )}
      <section className="metric-strip" aria-label="Preparation overview">
        <Metric
          label="Questions completed"
          value={m.completed_questions?.toLocaleString() ?? "—"}
          note="Unique questions passed or confidently self-assessed, all time"
        />
        {data.tracking.available === false ? (
          <Metric
            label="Mock interviews"
            value={m.mock_interviews_completed.toLocaleString()}
            note="Completed sessions, all time"
          />
        ) : (
          <Metric
            label="Practice time"
            value={duration(m.practice_seconds)}
            note="Focused practice time, excluding idle gaps"
          />
        )}
        <Metric
          label="Submitted attempts"
          value={m.attempts?.toLocaleString() ?? "—"}
          note="All saved attempts, including repeat submissions"
        />
        <Metric
          label="Current streak"
          value={`${m.current_streak} ${m.current_streak === 1 ? "day" : "days"}`}
          note="Consecutive days with recorded activity"
        />
      </section>
      <Heatmap
        days={data.days}
        timezone={timezone}
        github={github}
        onSettings={onSettings}
        onSync={syncGithub}
        onPractice={onPractice}
        onSession={onSession}
      />
      <div className="dashboard-bottom">
        <section aria-labelledby="recent-title">
          <div className="section-header">
            <h2 id="recent-title">Recent activity</h2>
          </div>
          {data.recent_activity.length ? (
            <div className="compact-records">
              {data.recent_activity.slice(0, 5).map((e) => (
                <button
                  className="record-row"
                  disabled={!e.question_id && !e.session_id}
                  key={e.id}
                  onClick={() => {
                    if (e.session_id) onSession(e.session_id);
                    else if (e.question_id) onPractice(e.question_id);
                  }}
                >
                  <span className="record-symbol">
                    <Code2 size={15} />
                  </span>
                  <span className="row-main">
                    <strong>{e.title ?? eventLabel(e.kind)}</strong>
                    <small>{eventLabel(e.kind)}</small>
                  </span>
                  <time>
                    {new Intl.DateTimeFormat(undefined, {
                      month: "short",
                      day: "numeric",
                      timeZone: timezone,
                    }).format(new Date(e.occurred_at))}
                  </time>
                  <ArrowRight size={13} />
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              title="No practice recorded yet"
              description="Your submissions and completed interviews will appear here."
            />
          )}
        </section>
        <section aria-labelledby="reviews-title">
          <div className="section-header">
            <h2 id="reviews-title">Reviews due</h2>
            <span className="subtle-count">{data.due_reviews.length} due</span>
          </div>
          {data.due_reviews.length ? (
            <div className="compact-records">
              {data.due_reviews.slice(0, 5).map((r) => (
                <button
                  className="record-row"
                  key={r.question_id}
                  onClick={() => onPractice(r.question_id)}
                >
                  <span className="record-symbol">
                    <RotateCcw size={15} />
                  </span>
                  <span className="row-main">
                    <strong>{r.title}</strong>
                    <small>Scheduled from your last attempt</small>
                  </span>
                  <ArrowRight size={13} />
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              title="No reviews due"
              description="Review dates are scheduled from your recorded attempts."
            />
          )}
        </section>
      </div>
    </div>
  );
}
function Metric({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="dashboard-metric" title={note}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small className="sr-only">{note}</small>
    </div>
  );
}
