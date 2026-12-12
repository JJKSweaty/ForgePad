import type { Question, Draft, Attempt, Goal, Session } from "./api";
import { calendarDate } from "./learning";

type Path = {
  id: string;
  title: string;
  description: string;
  question_ids: string[];
};
type Event = {
  id: string;
  kind: string;
  created_at: string;
  content?: string;
  action?: string;
  state?: string;
};
type Interview = Session & { tick: number; events: Event[] };
type State = {
  drafts: Record<string, Draft>;
  flags: Record<string, { archived?: boolean; bookmarked?: boolean }>;
  attempts: Attempt[];
  goals: Goal[];
  sessions: Interview[];
};
const key = "bitready.private-web.v1";
const initial: State = {
  drafts: {},
  flags: {},
  attempts: [],
  goals: [],
  sessions: [],
};
const id = () => crypto.randomUUID();
const catalog = fetch("/catalog.json", { credentials: "same-origin" }).then(
  async (response) => {
    if (!response.ok)
      throw new Error("Practice library could not load. Reload the page.");
    return response.json() as Promise<{ questions: Question[]; paths: Path[] }>;
  },
);
const stages = [
  "INTRODUCTION",
  "QUESTION",
  "CLARIFICATION",
  "SOLVING",
  "FOLLOW_UP",
  "REVIEW",
  "COMPLETE",
];
function finish(s: Interview, q: Question) {
  s.state = "COMPLETE";
  s.paused = false;
  s.report = {
    candidate_responses: s.transcript.filter((t) => t.role === "candidate")
      .length,
    what_to_review: q.rubric,
    score: null,
  };
}
function interviewAction(
  s: Interview,
  q: Question,
  type: string,
  content: string,
  now: string,
) {
  if (s.state === "COMPLETE") return;
  if (s.paused && !["resume", "finish"].includes(type))
    throw new Error("Resume the interview first.");
  const say = (role: string, content: string) => {
    s.transcript.push({ role, content, created_at: now });
    s.events.push({ id: id(), kind: role, content, created_at: now });
  };
  if (type === "message") {
    if (!content.trim()) throw new Error("Write a response first.");
    say("candidate", content.trim());
  }
  if (type === "pause" || type === "resume") s.paused = type === "pause";
  if (type === "finish") finish(s, q);
  if (type === "start" || type === "advance") {
    if (type === "advance") {
      if (
        s.state === "FOLLOW_UP" &&
        s.follow_up_index + 1 < q.follow_ups.length
      )
        s.follow_up_index++;
      else s.state = stages[stages.indexOf(s.state) + 1];
    }
    const prompts: Record<string, string> = {
      INTRODUCTION:
        "Introduce your approach, then choose Next stage for the question.",
      QUESTION: q.prompt,
      CLARIFICATION: "What assumptions and constraints matter here?",
      SOLVING: "Walk through your solution and its tradeoffs.",
      FOLLOW_UP:
        q.follow_ups[s.follow_up_index] || "How would you verify your design?",
      REVIEW: "What would you change after testing?",
    };
    if (s.state === "COMPLETE") finish(s, q);
    else say("interviewer", prompts[s.state]);
  }
  s.events.push({
    id: id(),
    kind: "control",
    action: type,
    state: s.state,
    created_at: now,
  });
}

/** No server emulation outside this allowlist. All unsuccessful writes reject. */
export async function browserRequest(
  path: string,
  init?: RequestInit,
): Promise<unknown> {
  const { questions, paths } = await catalog;
  const url = new URL(path, location.origin);
  const route = url.pathname,
    [, resource, target, sub] = route.split("/").map(decodeURIComponent);
  const method = init?.method ?? "GET";
  const input = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  const now = new Date().toISOString();
  const data: State = JSON.parse(
    localStorage.getItem(key) ?? JSON.stringify(initial),
  );
  const persist = () => localStorage.setItem(key, JSON.stringify(data));
  const zone =
    url.searchParams.get("timezone") ||
    localStorage.getItem("forgepad.v2.timezone") ||
    Intl.DateTimeFormat().resolvedOptions().timeZone;
  const day = (date: string) => calendarDate(date, zone);
  for (const s of data.sessions) {
    if (s.state === "COMPLETE" || s.paused) continue;
    const seconds = Math.max(0, Math.floor((Date.now() - s.tick) / 1000));
    if (seconds) {
      s.tick += seconds * 1000;
      s.remaining_seconds = Math.max(0, s.remaining_seconds - seconds);
      if (!s.remaining_seconds)
        finish(
          s,
          questions.find((q) => q.id === s.question_id)!,
        );
      persist();
    }
  }
  const completed = new Set(
    data.attempts
      .filter((a) => a.confidence === "confident")
      .map((a) => a.question_id),
  );
  const enriched = questions.map((q): Question => {
    const draft = data.drafts[q.id],
      attempts = data.attempts.filter((a) => a.question_id === q.id),
      recent = attempts[0];
    const session = data.sessions.find(
      (s) => s.question_id === q.id && s.state !== "COMPLETE",
    );
    const changed =
      !!draft &&
      (draft.answer.trim() !== "" ||
        JSON.stringify(draft.files) !== JSON.stringify(q.starter_files));
    const pending =
      session || (changed && (!recent || recent.answer !== draft.answer));
    return {
      ...q,
      ...data.flags[q.id],
      session_id: session?.id,
      draft_version: draft?.question_version,
      attempt_count: attempts.length,
      has_completed: completed.has(q.id),
      last_activity_at: draft?.updated_at ?? recent?.created_at,
      progress_status: pending
        ? "in_progress"
        : recent
          ? recent.confidence === "confident"
            ? "completed"
            : "needs_review"
          : "not_started",
    };
  });
  const byId = (qid: string) => enriched.find((q) => q.id === qid);
  const summary = {
    attempts: data.attempts.length,
    completed_questions: completed.size,
    due_reviews: 0,
  };
  const reviews = enriched
    .filter((q) => q.progress_status === "needs_review")
    .map((q) => ({
      question_id: q.id,
      title: q.title,
      reason: "Revisit your self-assessment",
      last_attempted_at: q.last_activity_at,
    }));
  summary.due_reviews = reviews.length;
  if (route === "/health")
    return {
      status: "ok",
      hosting: "browser",
      storage: "browser",
      runner: { available: false },
      ai: { available: false },
      speech: { available: false },
    };
  if (route === "/integrations/github")
    return { connected: false, calendar: null };
  if (route === "/questions" || route === "/questions/export/all")
    return enriched;
  if (resource === "questions") {
    const q = byId(target);
    if (!q) throw new Error("Question not found");
    if (method === "PATCH") {
      data.flags[target] = { ...data.flags[target], ...input };
      persist();
      return { ...q, ...data.flags[target] };
    }
    if (method === "GET") return q;
  }
  if (resource === "drafts") {
    const q = byId(target);
    if (!q) throw new Error("Question not found");
    const sid = url.searchParams.get("session_id") ?? input.session_id;
    const draftKey = sid ? target + ":" + sid : target;
    if (method === "PUT") {
      const old = data.drafts[draftKey];
      if (
        !old ||
        JSON.stringify([old.files, old.answer, old.written_workspace]) !==
          JSON.stringify([input.files, input.answer, input.written_workspace])
      ) {
        data.drafts[draftKey] = { ...input, updated_at: now };
        persist();
      }
    }
    return data.drafts[draftKey] ?? { answer: "", files: q.starter_files };
  }
  if (route === "/progress")
    return {
      attempts: data.attempts,
      summary,
      goals: data.goals,
      due_reviews: reviews,
      weak_topics: [],
    };
  if (resource === "attempts") {
    if (target) return data.attempts.find((a) => a.id === target);
    const q = byId(input.question_id);
    if (!q || q.has_tests || !input.answer?.trim())
      throw new Error("Only written self-assessments can be submitted here.");
    const a = {
      ...input,
      id: id(),
      title: q.title,
      question_title: q.title,
      created_at: now,
      type: q.type,
      topics: q.topics,
      assessment_basis: "self_assessment",
    };
    data.attempts.unshift(a);
    persist();
    return a;
  }
  if (resource === "goals") {
    if (method === "DELETE")
      data.goals = data.goals.filter((g) => g.id !== target);
    else if (target)
      data.goals = data.goals.map((g) =>
        g.id === target ? { ...g, ...input } : g,
      );
    else data.goals.unshift({ id: id(), status: "active", ...input });
    persist();
    return data.goals.find((g) => g.id === target) ?? data.goals[0];
  }
  if (resource === "interviews") {
    if (!target && method === "GET") return data.sessions;
    const s = data.sessions.find((i) => i.id === target);
    if (s) {
      if (sub === "replay") return { session: s, events: s.events };
      if (sub === "events") {
        interviewAction(
          s,
          byId(s.question_id)!,
          input.type,
          input.content,
          now,
        );
        persist();
      }
      return s;
    }
    if (target || method !== "POST") throw new Error("Interview not found.");
    const q = input.question_id
      ? byId(input.question_id)
      : enriched.find(
          (q) =>
            !q.archived && (input.kind === "mixed" || q.type === input.kind),
        );
    if (!q) throw new Error("No available question matches that selection.");
    const created: Interview = {
      id: id(),
      question_id: q.id,
      state: stages[0],
      duration_minutes: input.duration_minutes,
      started_at: now,
      tick: Date.now(),
      remaining_seconds: input.duration_minutes * 60,
      paused: false,
      transcript: [],
      follow_up_index: 0,
      events: [],
    };
    interviewAction(created, q, "start", "", now);
    data.sessions.unshift(created);
    persist();
    return created;
  }
  if (resource === "activity" || route === "/dashboard") {
    const events = data.attempts.map((a) => ({
      id: a.id,
      kind: "attempt",
      occurred_at: a.created_at,
      question_id: a.question_id,
      title: a.title,
    }));
    const buckets = new Map<string, typeof events>();
    for (const e of events) {
      const date = day(e.occurred_at);
      const group = buckets.get(date) ?? [];
      group.push(e);
      buckets.set(date, group);
    }
    if (target) return { events: buckets.get(target) ?? [] };
    const today = day(now),
      date = new Date(today + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() + 6 - date.getUTCDay() - 363);
    const days = Array.from({ length: 364 }, () => {
      const label = date.toISOString().slice(0, 10),
        group = buckets.get(label) ?? [];
      date.setUTCDate(date.getUTCDate() + 1);
      return {
        date: label,
        activity: group.length,
        attempts: 0,
        solved: new Set(
          group
            .filter(
              (e) =>
                data.attempts.find((a) => a.id === e.id)?.confidence ===
                "confident",
            )
            .map((e) => e.question_id),
        ).size,
        active_seconds: 0,
        future: label > today,
      };
    });
    let streak = 0;
    for (const d of [...days].reverse()) {
      if (d.future) continue;
      if (!d.activity) break;
      streak++;
    }
    const roadmaps = paths.map((p) => {
      const steps = p.question_ids.map((qid, i) => {
        const q = byId(qid);
        return {
          question_id: qid,
          title: q?.title ?? qid,
          topics: q?.topics ?? [],
          available: !!q && !q.archived,
          order: i + 1,
          status: completed.has(qid)
            ? "self_reviewed"
            : (q?.progress_status ?? "not_started"),
        };
      });
      const solved = steps.filter((step) =>
        completed.has(step.question_id),
      ).length;
      return {
        ...p,
        steps,
        total: steps.length,
        solved,
        mastered: 0,
        mastery_rule:
          "Confident self-assessments count as solved. No automatic grading or mastery credit is available in this preview.",
        completion_percent: steps.length ? (solved * 100) / steps.length : 0,
      };
    });
    const active = data.sessions.find((s) => s.state !== "COMPLETE");
    const available = enriched.filter((q) => !q.archived);
    const pending = available
      .filter((q) => q.progress_status === "in_progress")
      .sort((a, b) =>
        (b.last_activity_at ?? "").localeCompare(a.last_activity_at ?? ""),
      )[0];
    const q = active
      ? byId(active.question_id)
      : (pending ??
        available.find((q) => !completed.has(q.id)) ??
        available[0]);
    return {
      timezone: zone,
      today,
      range_start: days[0].date,
      days,
      metrics: {
        ...summary,
        questions_solved: completed.size,
        current_streak: streak,
        mock_interviews_completed: data.sessions.filter(
          (s) => s.state === "COMPLETE",
        ).length,
        practice_seconds: 0,
      },
      tracking: { available: false },
      roadmaps,
      recent_activity: events.slice(0, 8),
      due_reviews: reviews,
      continuation: {
        kind: active ? "session" : pending ? "draft" : q ? "question" : "empty",
        question: q ?? null,
        session: active ?? null,
        roadmap_id: roadmaps[0].id,
        roadmap_title: roadmaps[0].title,
        last_activity_at: q?.last_activity_at,
      },
      generated_at: now,
    };
  }
  if (route === "/data/export") return data;
  if (route === "/data" && method === "DELETE") {
    localStorage.removeItem(key);
    sessionStorage.removeItem("forgepad.session");
    for (const k of Object.keys(localStorage))
      if (/^forgepad\.v1\.(recovery|checkpoint)\./.test(k))
        localStorage.removeItem(k);
    return {};
  }
  throw new Error("This feature is available in the desktop app.");
}
