import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, Search, X } from "lucide-react";
import type { Question } from "./api";
import type { Page } from "./App";
export function CommandPalette({
  open,
  onOpenChange,
  questions,
  onQuestion,
  onNavigate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  questions: Question[];
  onQuestion: (question: Question) => void;
  onNavigate: (page: Page) => void;
}) {
  const [query, setQuery] = useState(""),
    [index, setIndex] = useState(0);
  const options = useRef(new Map<string, HTMLButtonElement>());
  const returnFocus = useRef<HTMLElement | null>(null);
  const choosing = useRef(false);
  const keyboardScroll = useRef(false);
  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
    }
  }, [open]);
  const pages: { id: Page; title: string }[] = [
    { id: "dashboard", title: "Dashboard" },
    { id: "roadmaps", title: "Practice / Roadmaps" },
    { id: "questions", title: "Practice / Question Library" },
    { id: "interview", title: "Practice / Mock Interview" },
    { id: "progress", title: "Progress" },
    { id: "settings", title: "Settings" },
  ];
  const items = [
    ...pages
      .filter(
        (p) => !query || p.title.toLowerCase().includes(query.toLowerCase()),
      )
      .map((p) => ({
        id: `page-${p.id}`,
        title: p.title,
        detail: "Go to",
        action: () => onNavigate(p.id),
      })),
    ...questions
      .filter(
        (q) =>
          !q.archived &&
          (!query ||
            `${q.title} ${q.topics.join(" ")}`
              .toLowerCase()
              .includes(query.toLowerCase())),
      )
      .slice(0, 10)
      .map((q) => ({
        id: `question-${q.id}`,
        title: q.title,
        detail: q.topics.slice(0, 2).join(" · "),
        action: () => onQuestion(q),
      })),
  ];
  const active = Math.min(index, Math.max(0, items.length - 1));
  const activeId = items[active]?.id;
  useEffect(() => {
    if (!open || !keyboardScroll.current) return;
    keyboardScroll.current = false;
    if (activeId)
      options.current.get(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId, open]);
  function choose(i: number) {
    const item = items[i];
    if (item) {
      choosing.current = true;
      onOpenChange(false);
      item.action();
    }
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="command-dialog"
          aria-describedby="command-description"
          onOpenAutoFocus={() => {
            choosing.current = false;
            returnFocus.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!choosing.current && returnFocus.current?.isConnected)
              returnFocus.current.focus({ preventScroll: true });
          }}
        >
          <Dialog.Title className="sr-only">Search Signal Reps</Dialog.Title>
          <Dialog.Description className="sr-only" id="command-description">
            Search questions and workspace pages. Use arrow keys to choose and
            Enter to open.
          </Dialog.Description>
          <div className="command-input">
            <Search size={18} />
            <input
              aria-label="Search questions and pages"
              role="combobox"
              aria-expanded={true}
              aria-controls="command-results"
              aria-activedescendant={
                activeId ? `command-${activeId}` : undefined
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              placeholder="Search questions or go to…"
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = Math.max(
                    0,
                    Math.min(
                      active + (e.key === "ArrowDown" ? 1 : -1),
                      items.length - 1,
                    ),
                  );
                  if (items.length && next !== active) {
                    keyboardScroll.current = true;
                    setIndex(next);
                  }
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  choose(active);
                }
              }}
            />
            <Dialog.Close className="icon-button" aria-label="Close search">
              <X size={16} />
            </Dialog.Close>
          </div>
          <div
            className="command-results"
            id="command-results"
            role="listbox"
            aria-label="Search results"
          >
            {items.map((item, i) => (
              <button
                role="option"
                aria-selected={active === i}
                id={`command-${item.id}`}
                key={item.id}
                ref={(button) => {
                  if (button) options.current.set(item.id, button);
                  else options.current.delete(item.id);
                }}
                onPointerEnter={() => setIndex(i)}
                onClick={() => choose(i)}
              >
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.detail}</small>
                </span>
                <ArrowUpRight size={15} />
              </button>
            ))}
            {!items.length && <p>No matching questions or pages.</p>}
          </div>
          <div className="command-footer">
            <span>↑ ↓ navigate</span>
            <span>↵ open</span>
            <span>esc close</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
