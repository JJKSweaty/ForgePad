# BitReady · A desk for firmware practice

The question is the home screen. The next exercise takes the headline, not a score or a welcome message. The adjacent trace is drawn from the selected roadmap: a contact for each exercise, a ring for the current one and ink blue for completed work. Counts remain readable as text and a progress bar. Compact screens drop the trace rather than shrink the type.

## Reference decisions

- [Linear’s design refresh](https://linear.app/now/behind-the-latest-design-refresh): distinguish navigation from working content through hierarchy and contrast. BitReady keeps a narrow fixed rail, quiet top bar and one stronger rule above the working list.
- [Raycast’s redesign](https://www.raycast.com/blog/a-fresh-look-and-feel) and [action panel](https://manual.raycast.com/action-panel): keep frequent actions visible, put less frequent choices in context and show the search and completion shortcuts next to their controls.
- [Zed’s project panel](https://zed.dev/docs/project-panel): separate the persistent index from the object being edited. The question library has an independent filter rail, roadmaps have an ordered chapter index and the editor keeps its file tabs within Source.
- [Warp’s blocks](https://docs.warp.dev/terminal/blocks/): keep a run and its output visually related. The lower workbench owns test results and execution controls; the problem and the solution keep their own reading positions.

No reference assets or page layouts are embedded. The pulse mark and roadmap trace are native SVG. Flat ink and paper surfaces, monochrome primary actions and ink-blue focus and selection, system text fonts and monospaced metadata work without external font downloads. Error, review and success states keep distinct labels and colors.

## Daily editing

Select **Focus editor** or press Option/Alt + Shift + E to return to code from a compact results view. Control + Space opens completion; Control + M switches whether Tab inserts indentation or moves focus. Run checks the solution without recording an attempt. Submit runs the same tests and records the outcome.

## Review checklist

1. Start with an empty profile, then reopen a saved draft. Check the headline, duration, path and overview against recorded data.
2. Try a 15-minute session, change the library filters, jump to a roadmap chapter and return to the same question.
3. At 960 × 640 and a larger laptop size, toggle the sidebar, inspect Results, save and restore a checkpoint, and check both color themes.
4. Before shipping a Mac build, verify the Tauri service, sandboxed compiler, speech, signing and installation on macOS. Browser tests do not certify these integrations.
