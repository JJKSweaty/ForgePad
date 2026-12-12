import { browserPreview } from "./webMode";
import { defaultLibraryFilters } from "./libraryFilters";
import { flushDrafts } from "./drafts";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ChevronRight,
  Code2,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  Sun,
  TrendingUp,
} from "lucide-react";
import { api, message } from "./api";
import { nativeEvents } from "./native";
import { modeNames, questionMode } from "./questionMode";
import { questionState } from "./learning";
import type { Health, Progress, Question } from "./api";
import { Dashboard } from "./Dashboard";
import { CommandPalette } from "./CommandPalette";
const Practice = lazy(() => import("./Practice"));
const Interview = lazy(() => import("./Interview"));
const QuestionBank = lazy(() =>
  import("./QuestionBank").then((m) => ({ default: m.QuestionBank })),
);
const ProgressPage = lazy(() =>
  import("./ProgressPage").then((m) => ({ default: m.ProgressPage })),
);
const RoadmapsPage = lazy(() =>
  import("./RoadmapsPage").then((m) => ({ default: m.RoadmapsPage })),
);
const AuthoringPage = lazy(() =>
  import("./AuthoringPage").then((m) => ({ default: m.AuthoringPage })),
);
const SettingsPage = lazy(() =>
  import("./SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
export type Page =
  | "dashboard"
  | "questions"
  | "practice"
  | "interview"
  | "progress"
  | "roadmaps"
  | "settings";
const navigation = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "practice", label: "Practice", icon: Code2 },
  { id: "progress", label: "Progress", icon: TrendingUp },
] as const;
const emptyProgress: Progress = {
  attempts: [],
  due_reviews: [],
  weak_topics: [],
  goals: [],
  summary: {},
};
type WorkspaceResource = "questions" | "progress" | "health";
type ResourceErrors = Partial<Record<WorkspaceResource, string>>;
const resourceLabels = {
  questions: "Questions",
  progress: "Progress",
  health: "Runner status",
} as const;

export default function App() {
  const [page, setPage] = useState<Page>("dashboard"),
    [questions, setQuestions] = useState<Question[]>([]),
    [progress, setProgress] = useState<Progress>(emptyProgress),
    [health, setHealth] = useState<Health | null>(null),
    [resourceErrors, setResourceErrors] = useState<ResourceErrors>({}),
    [navigationError, setNavigationError] = useState(""),
    [eventError, setEventError] = useState(""),
    [ready, setReady] = useState({ questions: false, progress: false }),
    [dashboardRefresh, setDashboardRefresh] = useState(0),
    [navigationCount, setNavigationCount] = useState(0),
    [routeInstance, setRouteInstance] = useState(0),
    [selected, setSelected] = useState(
      () => localStorage.getItem("forgepad.v1.question") ?? "",
    ),
    [version, setVersion] = useState<number | undefined>(),
    [theme, setTheme] = useState(
      () => localStorage.getItem("forgepad.v1.theme") ?? "light",
    ),
    [resolvedTheme, setResolvedTheme] = useState("light"),
    [sidebarHidden, setSidebarHidden] = useState(
      () => localStorage.getItem("forgepad.sidebar.hidden") === "true",
    ),
    [search, setSearch] = useState(false),
    [libraryFilters, setLibraryFilters] = useState(defaultLibraryFilters);
  const latestRequest = useRef({ questions: 0, progress: 0, health: 0 });
  const latestNavigation = useRef(0);
  const main = useRef<HTMLElement>(null);
  const sidebarButton = useRef<HTMLButtonElement>(null);
  const sidebarInteraction = useRef(false);
  useEffect(() => {
    if (!sidebarInteraction.current) return;
    sidebarButton.current?.focus();
    sidebarInteraction.current = false;
  }, [sidebarHidden]);
  const loadResource = useCallback(
    async <T,>(
      resource: WorkspaceResource,
      path: string,
      apply: (value: T) => void,
    ) => {
      const request = ++latestRequest.current[resource];
      try {
        const value = await api<T>(path);
        if (request !== latestRequest.current[resource]) return;
        apply(value);
        setResourceErrors((errors) => ({ ...errors, [resource]: undefined }));
      } catch (error) {
        if (request !== latestRequest.current[resource]) return;
        setResourceErrors((errors) => ({
          ...errors,
          [resource]: message(error),
        }));
      } finally {
        if (
          resource !== "health" &&
          request === latestRequest.current[resource]
        )
          setReady((current) =>
            current[resource] ? current : { ...current, [resource]: true },
          );
      }
    },
    [],
  );
  const refresh = useCallback(async () => {
    await Promise.all([
      loadResource("questions", "/questions", setQuestions),
      loadResource("progress", "/progress?compact=true", setProgress),
    ]);
  }, [loadResource]);
  const environment = useCallback(
    () => void loadResource("health", "/health", setHealth),
    [loadResource],
  );
  const refreshAll = useCallback(() => {
    setDashboardRefresh((value) => value + 1);
    void refresh();
    environment();
  }, [refresh, environment]);
  useEffect(() => {
    void refresh();
    environment();
    const timer = window.setInterval(() => {
      if (!document.hidden) environment();
    }, 30000);
    const focus = () => environment();
    window.addEventListener("focus", focus);
    window.addEventListener("forgepad:runner", focus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
      window.removeEventListener("forgepad:runner", focus);
    };
  }, [refresh, environment]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const value =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
      document.documentElement.dataset.theme = value;
      setResolvedTheme(value);
    };
    apply();
    localStorage.setItem("forgepad.v1.theme", theme);
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  const navigate = useCallback(
    (target: Page, prepare?: () => void, reopen = false) => {
      const request = ++latestNavigation.current;
      void flushDrafts()
        .then(() => {
          if (request !== latestNavigation.current) return;
          prepare?.();
          const destination =
            target === "practice" && !prepare ? "questions" : target;
          setNavigationError("");
          setPage(destination);
          setNavigationCount((count) => count + 1);
          if (reopen) setRouteInstance((instance) => instance + 1);
          if (["questions", "progress", "dashboard"].includes(destination))
            void refresh();
        })
        .catch((error) => {
          if (request === latestNavigation.current)
            setNavigationError(`Draft could not be saved: ${message(error)}`);
        });
    },
    [refresh],
  );
  useEffect(() => {
    if (!navigationCount) return;
    if (main.current) {
      main.current.focus({ preventScroll: true });
      main.current.scrollTop = 0;
      main.current.scrollLeft = 0;
      const shell = main.current.parentElement;
      if (shell) shell.scrollTop = 0;
    }
    window.scrollTo({ top: 0 });
  }, [navigationCount]);
  const practice = useCallback(
    (id: string, revision?: number) => {
      navigate("practice", () => {
        setSelected(id);
        setVersion(revision);
        localStorage.setItem("forgepad.v1.question", id);
      });
    },
    [navigate],
  );
  const openSession = useCallback(
    (id: string) => {
      navigate(
        "interview",
        () => sessionStorage.setItem("forgepad.session", id),
        true,
      );
    },
    [navigate],
  );
  const openRoadmap = useCallback(
    (id: string) => {
      navigate(
        "roadmaps",
        () => sessionStorage.setItem("forgepad.roadmap", id),
        true,
      );
    },
    [navigate],
  );
  const openQuestion = useCallback(
    (question: Question) => {
      if (question.session_id) openSession(question.session_id);
      else
        practice(
          question.id,
          questionState(question) === "in_progress"
            ? question.draft_version
            : undefined,
        );
    },
    [openSession, practice],
  );
  function settings(section = "general") {
    navigate(
      "settings",
      () => sessionStorage.setItem("forgepad.settings.section", section),
      true,
    );
  }
  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    void nativeEvents((event) => {
      if (!live) return;
      if (
        (event.type === "runner_changed" ||
          event.type === "run_complete" ||
          event.type === "workspace_changed") &&
        (event.type !== "workspace_changed" ||
          event.data?.path?.startsWith("/settings/"))
      )
        environment();
      if (event.type === "navigate" && event.data) {
        const t = event.data;
        if (t.action === "question" || t.action === "practice") practice(t.id);
        else if (t.action === "roadmap") openRoadmap(t.id);
        else if (t.action === "interview" || t.action === "report")
          openSession(t.id);
        else navigate("dashboard");
      }
      if (
        ["workspace_changed", "run_complete", "session_started"].includes(
          event.type,
        )
      )
        void refresh();
    }, true)
      .then((fn) => {
        if (live) stop = fn;
        else fn();
      })
      .catch((error) => {
        if (live) setEventError(message(error));
      });
    return () => {
      live = false;
      stop?.();
    };
  }, [refresh, environment, practice, navigate, openRoadmap, openSession]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((v) => !v);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const inPractice = [
    "questions",
    "roadmaps",
    "practice",
    "interview",
  ].includes(page);
  const activePage = inPractice ? "practice" : page;
  const selectedQuestion = questions.find(
    (question) => question.id === selected,
  );
  const practiceTabs: { id: Page; label: string }[] = [
    { id: "questions", label: "Question Library" },
    { id: "roadmaps", label: "Roadmaps" },
    { id: "interview", label: "Mock Interview" },
    ...(selected
      ? [
          {
            id: "practice" as Page,
            label: selectedQuestion
              ? modeNames[questionMode(selectedQuestion)]
              : "Question workspace",
          },
        ]
      : []),
  ];
  const title =
    page === "settings"
      ? "Settings"
      : navigation.find((n) => n.id === activePage)?.label;
  const loading =
    (page === "questions" && !ready.questions) ||
    (page === "progress" && !ready.progress);
  const syncErrors = Object.entries(resourceErrors).filter(
    (entry): entry is [WorkspaceResource, string] => Boolean(entry[1]),
  );
  function toggleSidebar() {
    sidebarInteraction.current = true;
    const hidden = !sidebarHidden;
    setSidebarHidden(hidden);
    localStorage.setItem("forgepad.sidebar.hidden", String(hidden));
  }
  return (
    <div className={`app ${sidebarHidden ? "sidebar-hidden" : ""}`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <button
        className="icon-button sidebar-toggle"
        ref={sidebarButton}
        aria-label={sidebarHidden ? "Show sidebar" : "Hide sidebar"}
        aria-controls="workspace-sidebar"
        aria-expanded={!sidebarHidden}
        title={sidebarHidden ? "Show sidebar" : "Hide sidebar"}
        onClick={toggleSidebar}
      >
        {sidebarHidden ? (
          <PanelLeftOpen size={19} />
        ) : (
          <PanelLeftClose size={19} />
        )}
      </button>
      <aside className="sidebar" id="workspace-sidebar" hidden={sidebarHidden}>
        <nav aria-label="Main navigation">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${activePage === id ? "active" : ""}`}
              aria-current={activePage === id ? "page" : undefined}
              aria-label={label}
              onClick={() => navigate(id)}
              title={label}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            className={`nav-item ${activePage === "settings" ? "active" : ""}`}
            aria-current={activePage === "settings" ? "page" : undefined}
            aria-label="Settings"
            onClick={() => settings()}
          >
            <Settings size={17} />
            <span>Settings</span>
          </button>
          <button
            className="icon-button appearance-toggle"
            aria-label={`Use ${resolvedTheme === "dark" ? "light" : "dark"} appearance`}
            title={`Use ${resolvedTheme === "dark" ? "light" : "dark"} appearance`}
            onClick={() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
            }
          >
            {resolvedTheme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="brand"
              onClick={() => navigate("dashboard")}
              aria-label="BitReady dashboard"
            >
              <svg
                width="25"
                height="25"
                viewBox="0 0 32 32"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2 17h5l4-12 7 22 4-14 3 4h5" />
              </svg>
              <span>BitReady</span>
            </button>
            <ChevronRight size={13} />
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <button
              className="search-trigger"
              aria-label="Search"
              onClick={() => setSearch(true)}
            >
              <Search size={14} />
              <span>Search</span>
              <kbd>⌘ K</kbd>
            </button>
            {browserPreview ? (
              <span className="preview-identity">
                Browser preview • this browser only
              </span>
            ) : (
              <button
                className="runner-status"
                title="Runner settings"
                onClick={() => settings("compiler")}
              >
                <span
                  className={`status-dot ${health?.runner.available ? "" : "muted"}`}
                />
                {resourceErrors.health
                  ? "Runner status unavailable"
                  : !health
                    ? "Checking runner…"
                    : health.runner.available
                      ? "Runner ready"
                      : "Set up runner"}
              </button>
            )}{" "}
            <button
              className="icon-button"
              aria-label="Refresh workspace"
              onClick={refreshAll}
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </header>
        <main id="main" ref={main} tabIndex={-1} aria-label={title}>
          {syncErrors.length > 0 && (
            <div className="error-banner" role="alert">
              <div>
                {syncErrors.map(([resource, error]) => (
                  <div key={resource}>
                    {resourceLabels[resource]}: {error}
                  </div>
                ))}
              </div>
              <button onClick={refreshAll}>Retry</button>
            </div>
          )}
          {navigationError && (
            <div className="error-banner" role="alert">
              {navigationError}
            </div>
          )}
          {eventError && (
            <div className="error-banner" role="alert">
              Live updates: {eventError}
            </div>
          )}
          {loading ? (
            <div className="page dashboard-loading" role="status">
              Opening workspace…
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="page dashboard-loading" role="status">
                  Opening {title?.toLowerCase()}…
                </div>
              }
            >
              {inPractice && (
                <div className="practice-hub-header">
                  <div className="hub-heading sr-only">
                    <h1>Practice</h1>
                  </div>
                  <nav className="hub-tabs" aria-label="Practice modes">
                    {practiceTabs.map((tab) => (
                      <button
                        key={tab.id}
                        aria-current={page === tab.id ? "page" : undefined}
                        className={page === tab.id ? "active" : ""}
                        onClick={() =>
                          tab.id === "practice"
                            ? practice(selected, version)
                            : navigate(tab.id)
                        }
                      >
                        {tab.label}
                      </button>
                    ))}
                  </nav>
                </div>
              )}
              <div className={inPractice ? "practice-hub-content" : undefined}>
                {page === "dashboard" && (
                  <Dashboard
                    refreshToken={dashboardRefresh}
                    onInterview={() => navigate("interview")}
                    onPractice={practice}
                    onSession={openSession}
                    onProgress={() => navigate("progress")}
                    onRoadmap={openRoadmap}
                    onSettings={() => settings("github")}
                    onBrowse={(topic = "", minutes = 0) =>
                      navigate("questions", () =>
                        setLibraryFilters({
                          ...defaultLibraryFilters,
                          topic,
                          minutes,
                        }),
                      )
                    }
                  />
                )}
                {page === "roadmaps" && (
                  <RoadmapsPage
                    questions={questions}
                    key={routeInstance}
                    onPractice={practice}
                    onInterview={openSession}
                  />
                )}
                {page === "questions" && (
                  <QuestionBank
                    questions={questions}
                    filters={libraryFilters}
                    onFiltersChange={setLibraryFilters}
                    onSession={openSession}
                    onPractice={practice}
                    refresh={refresh}
                    onAuthor={
                      browserPreview ? undefined : () => settings("authoring")
                    }
                  />
                )}
                {page === "practice" &&
                  (selected ? (
                    <Practice
                      key={`${selected}:${version ?? "latest"}`}
                      questionId={selected}
                      questionVersion={version}
                      theme={resolvedTheme}
                      onSaved={refresh}
                      onBrowse={() => navigate("questions")}
                    />
                  ) : (
                    <div className="page">
                      <h1>Practice</h1>
                      <div className="empty-state">
                        <strong>Choose a question to begin</strong>
                        <p>
                          Browse the library or continue your preparation
                          roadmap.
                        </p>
                        <button
                          className="primary"
                          onClick={() => navigate("roadmaps")}
                        >
                          Open roadmaps <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                {page === "interview" && (
                  <Interview
                    key={routeInstance}
                    questions={questions}
                    health={health}
                    theme={resolvedTheme}
                    onSettings={() => settings("audio")}
                  />
                )}
                {page === "progress" && (
                  <ProgressPage
                    onBrowse={(topic = "", minutes = 0) =>
                      navigate("questions", () =>
                        setLibraryFilters({
                          ...defaultLibraryFilters,
                          topic,
                          minutes,
                        }),
                      )
                    }
                    onDashboard={() => navigate("dashboard")}
                    progress={progress}
                    questions={questions}
                    refresh={refresh}
                    onPractice={practice}
                  />
                )}
                {page === "settings" && (
                  <SettingsPage
                    key={routeInstance}
                    theme={theme}
                    onTheme={setTheme}
                    onReset={refresh}
                    authoring={
                      <AuthoringPage
                        questions={questions}
                        refresh={refresh}
                        onBrowse={() => navigate("questions")}
                      />
                    }
                  />
                )}
              </div>
            </Suspense>
          )}
        </main>
      </div>
      <CommandPalette
        open={search}
        onOpenChange={setSearch}
        questions={questions}
        onQuestion={openQuestion}
        onNavigate={navigate}
      />
    </div>
  );
}
