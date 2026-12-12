# BitReady release notes

## 0.3.19 — 2026-12-12

### Improved
- Keep the design workspace usable when narrow interview controls wrap onto multiple lines.

### Fixed
- Give the diagram editor and written answer room to scroll so the toolbar and word count no longer cover Add component on small screens.

## 0.3.18 — 2026-12-12

### Fixed
- Updated Vite to 6.4.6 and the frontend test dependency ws to 8.23.2 to resolve both dependency audit findings.

## 0.3.17 — 2026-12-12

### Improved
- Refresh the local compiler with Set up / repair runner in Settings → Workspace & data.

### Fixed
- Prevent intermittent crashes when running sanitizer-enabled C and C++ exercises on Linux. BitReady now detects outdated default runner images before practice.

## 0.3.16 — 2026-12-12

### Improved
- Open the JSON examples, portable AI prompt and reviewed publication flow directly from Add question in the online library.

### Fixed
- Browser authoring no longer redirects to a desktop-only settings page. The native app retains its full composer and separate JSON import.
- Accept the configured Vercel branch address for validation and publishing while rejecting unrelated preview hosts.

## 0.3.15 — 2026-12-12

### Improved
- Generate a portable question prompt, try C and theory packages, inspect starter files before publishing, and open the new exercise directly.

### Fixed
- Fresh alignment, debounce and bit-reversal exercises now include editable function bodies without changing saved drafts. Incomplete imported starter files prompt a correction before publication.

## 0.3.14 — 2026-12-12

### Improved
- Primary actions now use grayscale, with quiet ink-blue for focus, selection and the app mark.

### Fixed
- Keep desktop inference off in the browser edition. Prepared hints, written practice and guided mock interviews remain available without connecting a model.

## 0.3.13 — 2026-12-12

### Improved
- BitReady brings a slate and sage interface, a new pulse icon, and a matching macOS window and application name. Existing local data, deep links and helper tools keep their original identifiers.
- Focus the code editor from compact results with Option/Alt + Shift + E. Run and Submit now explain their different effects on progress.
- Start from a prompt in the question composer. Unsubmitted input recovers on this device, and staged questions can be reviewed before publication.

### Fixed
- Switching written response sections now returns to your selection and scroll position. Keep more vertical space in the editor by placing save state next to the question metadata.
- Prevent a downgrade when an existing ForgePad installation is newer and preserve that application when installing BitReady.

## 0.3.12 — 2026-12-12

### Improved
- A new workspace puts the next exercise first, maps each learning path as a circuit trace and pairs a narrow navigation rail with ink and paper themes.
- Browse a ruled exercise index with persistent filters or jump to a roadmap chapter directly. Progress keeps goals visible before the first attempt.
- Distinguish the brief, editor and test results at a glance.

### Fixed
- Restoring a checkpoint now keeps the active source file instead of switching to a header.

## 0.3.11 — 2026-12-12

### Improved
- Pick up a draft, follow a learning path, or find a question that fits a 15-minute break directly from the redesigned dashboard.
- Filter the library by estimated duration, see progress at a glance and use clearer keyboard-accessible actions.
- Recover from individual loading errors without losing other workspace data. Search opens the saved draft or interview when available.

### Fixed
- Prevent outdated import validation from approving changed JSON and start a timed interview on the selected path in the browser.

## 0.3.10 — 2026-10-18

### Improved
- Simplify sidebar navigation, remove workspace-status clutter, and make the upper-left sidebar control easier to reach.

### Fixed
- Keep the sidebar toggle clear of branding, with a stable 44px target in expanded and hidden layouts. Group Settings and appearance controls in a compact footer and move the app version to Settings.

## 0.3.9 — 2026-10-17

### Added
- Separately saved Theory, Design and Investigation sections, including confidence and optional reflection.
- An architecture diagram editor with labeled components and connections, keyboard/list editing, pan/zoom, undo/redo, and immutable submitted snapshots in Progress and interview replay.

### Improved
- Make Practice fill the available viewport with independently scrolling problem and work panes, persistent primary actions, compact checkpoint/More controls and Problem / Workspace tabs in narrow windows.
- Make coding results collapsible and resizable, preserving editor space and switching to an editor/results view in short windows.
- Include sections and diagrams in autosave, revision-aware checkpoints, local recovery and export. Share the existing OpenRouter coaching configuration and include bounded diagram context.

### Fixed
- Keep primary controls reachable in laptop and phone windows without scrolling the whole document, including embedded interview workspaces.
- Preserve old written answers unchanged, prevent legacy clients from silently discarding structured work, and keep database migrations monotonic.
- Keep dictation and transcript cleanup tied to the active answer section; wait for speech finalization before changing sections or submitting.

## 0.3.8 — 2026-10-17

### Fixed
- Practice coaching now honors the enabled OpenRouter key and model used by interviews, with accurate provider labels and no silent local fallback after cloud errors.

### Improved
- Use the full Dashboard width for activity, keep the sidebar toggle in a stable upper-left location, and share OpenRouter settings with the practice reasoning coach.

## 0.3.7 — 2026-10-17

### Improved
- Make question progress unmistakable with status icons, badges, and row accents; improve spacing across Library, Dashboard, Progress, and Roadmaps.

### Fixed
- Stop daily activity dates inheriting column-header formatting; align counts and keep the table at a readable width.
- Contain narrow-screen attempt history scrolling and keep question titles, status cues, and actions readable as layouts resize.

## 0.3.6 — 2026-10-17

### Improved
- Show live transcripts while speaking and capture quieter voice answers with a short lead-in, faster previews, and microphone level feedback.

### Fixed
- Preserve quiet word onsets and short pauses during dictation, and keep the newest live preview when the local model is busy.

## 0.3.5 — 2026-10-17

### Improved
- Prioritize next actions and learning-path progress above a compact activity calendar, with keyboard guidance and a numerical daily-count view.
- Clarify all-time attempt and completion totals, current reviews due, and unavailable duration metrics.

### Fixed
- Make inactive date filtering explicit with All dates, and keep inclusive Since dates and displayed timestamps in the profile timezone.
- Preserve Question Library filters during navigation and keep active filters visible when no questions match.

## 0.3.4 — 2026-10-16

### Improved
- Restore colorful C/C++ syntax and make every test visible, with a shared authoring contract for complete reference/starter code and justified edge-case coverage.

### Fixed
- Run and Submit execute the same complete suite; Submit records an attempt. Legacy test labels no longer hide cases or diagnostics.
- New executable questions require 8–30 distinct visible cases, at least two normal and three boundary cases; duplicate stimuli and hidden cases are rejected.
- HeyClicky can retrieve the shared schema and full authoring contract through `forgepad_get_authoring_prompt`.

## 0.3.3 — 2026-10-16

### Improved
- Connect Dashboard, Question Library, and Progress with persisted learning states, compact controls, versioned retries, and review history.

### Fixed
- Keep submitted code, question versions, completion totals, review evidence, and resumable drafts consistent across the three learning pages.
- Restore older-version drafts and submit retries against their original version in both native and browser workspaces.
- Move confirmed practice-data deletion to Settings → Data Management; preserve published questions.

## 0.3.2 — 2026-10-16

### Improved
- Neutral light and dark themes, a clearer question-to-workspace practice flow, visible autocomplete guidance, and an upper-left sidebar control.

### Fixed
- Browser CI starts the compiler worker with the test server's Python interpreter, including on hosted runners without a local virtual environment.
- Local desktop installation verifies the new signed app before replacing the installed build and moves older ForgePad copies to Trash.

## 0.3.1 — 2026-10-16

### Improved
- A more comfortable coding workspace with local C/C++ autocomplete, remembered resizable panels and a hideable sidebar, explicit autosave and checkpoint controls, and line-linked compiler diagnostics.

## 0.3.0 — 2026-10-15

### Added
- Dedicated workspaces for coding, system design, theory, and debugging questions.
- An optional local reasoning coach in Hints and editable live Parakeet dictation.
- One-button compiler setup and repair, automatic reconnection, and recovery of ForgePad's own compiler VM.
- Browser tests covering real compiler submissions, saved written answers, interview controls, and replay.
- Checked Mac downloads, checksums, and automatic releases after the verification workflow passes.

### Improved
- A blue and violet palette, a brighter light theme, matching code editor colors, and a new app icon.
- Cleaner progress panels, fewer explanatory captions, and simpler runner settings.
- HeyClicky can work with drafts, question workspaces, and interview controls through the local connector.

### Fixed
- Compiler connection selection, missing VM file sharing, and command lookup that could request unrelated Desktop permissions.
- Draft navigation and written interview response persistence.
- The native speech build error that blocked GitHub verification.
- Outdated test dependencies with published security advisories.

### Requirements
- Apple Silicon Mac running macOS 14 or later.
- Docker Desktop, or Docker with Colima, for C/C++ execution. The first runner setup needs internet access.
- Local speech models are downloaded separately in Settings. AI coaching is optional.
