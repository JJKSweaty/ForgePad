import type { Roadmap } from "./dashboardData";

/** A contact per exercise. The highlighted contact follows the actual next question. */
export function PathSignal({
  path,
  current,
}: {
  path: Roadmap;
  current?: string;
}) {
  const steps = path.steps;
  if (!steps.length || steps.length > 64) return null;
  const cols = Math.max(4, Math.ceil(steps.length / 3));
  const pitch = 288 / cols;
  return (
    <svg
      aria-hidden="true"
      className="path-signal"
      viewBox="0 0 324 100"
      fill="none"
    >
      {steps.map((step, i) => {
        const row = Math.floor(i / cols);
        const col = row % 2 === 0 ? i % cols : cols - 1 - (i % cols);
        const x = 18 + pitch * (col + 0.5),
          y = 18 + row * 32;
        const active = step.question_id === current;
        const complete = [
          "mastered",
          "solved",
          "self_reviewed",
          "passed",
        ].includes(step.status);
        const dy = row % 2 === 0 ? 1 : -1;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            {i < steps.length - 1 &&
              (i % cols === cols - 1 ? (
                <path
                  d={`M0 0h${dy * pitch * 0.5}l${dy * 8} 8v16l${-dy * 8} 8H0`}
                  stroke="var(--border-strong)"
                />
              ) : (
                <path d={`M0 0h${dy * pitch}`} stroke="var(--border-strong)" />
              ))}
            {active && <circle r="10" stroke="var(--accent)" />}
            <circle
              r={active ? 5 : 3.5}
              fill={active || complete ? "var(--accent)" : "var(--bg)"}
              stroke={active || complete ? "var(--accent)" : "var(--muted)"}
              strokeWidth="1.4"
            />
          </g>
        );
      })}
    </svg>
  );
}
