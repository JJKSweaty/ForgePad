import type { Draft, Question } from "./api";

// Published v1 packages are immutable. Only repair their exact shipped
// placeholder for new work and the user's explicit "Reset to starter" action.
const templates: Record<string, [string, string]> = {
  "align-up": [
    "bool align_up(uint32_t value,uint32_t alignment,uint32_t *out)",
    "false",
  ],
  "debounce-state": [
    "bool debounce_update(Debouncer *state,bool raw,uint32_t now,uint32_t delay)",
    "false",
  ],
  "reverse-bits": ["uint32_t reverse_bits(uint32_t value)", "0"],
};
const placeholder =
  '#include "exercise.h"\n/* Implement the declared function. */\n';

export function practiceStarters(q: Question, d: Draft): [Question, Draft] {
  const files = q.starter_files;
  if (
    q.version !== 1 ||
    q.type !== "coding" ||
    !Object.hasOwn(templates, q.id) ||
    files?.["exercise.c"] !== placeholder
  )
    return [q, d];
  const [signature, fallback] = templates[q.id];
  if (!files["exercise.h"]?.includes(signature + ";")) return [q, d];
  const starter = {
    ...files,
    "exercise.c": `#include "exercise.h"\n\n${signature} {\n    /* TODO: implement the contract. */\n    return ${fallback};\n}\n`,
  };
  const fresh =
    !d.updated_at &&
    !d.answer &&
    Object.keys(d.files).length === Object.keys(files).length &&
    Object.entries(files).every(([name, content]) => d.files[name] === content);
  return [
    { ...q, starter_files: starter },
    fresh ? { ...d, files: starter } : d,
  ];
}
