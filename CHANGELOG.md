# Changelog

## Unreleased

- Questionnaire and variant choice show that the answers were sent: the button locks, the time is shown, and it unlocks when an answer changes. Before, nothing happened visibly until the session finished its step, and pressing again delivered the request several times. An identical request that is still waiting for a session is no longer queued twice.

## 0.0.4

- Security: the screen snapshot no longer travels raw through the tmux control channel. A program in a session could print a line that looked like the end of the reply block (`%end …`), cut the snapshot short and have the rest read as messages from tmux, for example `%exit`. The screen now goes through a tmux buffer and a private temporary file. See `docs/befunde/tmux-blockende.md`.
- The header and the bar above the artifact show icons only. An arrow to the left of the icons unfolds the labels; the choice is kept per bar, and a bar falls back to icons while the window is too narrow for the words. The dictation button shows its state in the icon, and the bar above the artifact no longer wraps as early.
- Hyperlinks a CLI prints in the terminal (OSC 8) open as a tab on the right, like typed URLs and file paths; before, a click opened a separate window. The deck no longer opens browser windows of its own.

## 0.0.3

- Fixed: switching from day back to a dark theme left open artifact tabs in the dark theme that was active when they last loaded (for example ember under a night deck). They reload now.
- Screenshots in the README from a demo project, in English and German; `npm run bildschirmfotos` makes them again from a second deck with its own state folder.
- Terminal font size: slider in the settings, ⌘+ / ⌘− / ⌘0 with the focus in a terminal.
- Design systems as artifacts: a system lives in its own folder, is assigned to projects, and the briefing names its tokens and components. The deck itself follows the NeonCipher system, with night, dusk, ember (a warm third night in umber and sand) and day.
- Projects as units of their own: fixed identifier in `.coop/project.json`, own name, found again after renaming or moving; publication, licence and location with the rules that follow from them; further folders with a role.
- Table of contents per project folder (tree, headings, sizes, dates) for the briefing; an optional helper model adds one sentence per entry.
- Connector for web artifacts of your own services (`window.coopDeck`): linking per session, feedback from the page prefilled.
- Tab bar with arrows and a list when the tabs overflow.
- Handovers can be clicked away as done; the briefing takes the newest open one.
- Terminal: tmux output read as bytes (no more replacement characters), resizing settled together with tmux.
- `coop bild --fenster` renders the deck itself, with dialogs and themes.
- Claude Code sessions carry the tab's name in the CLI too (prompt box, `/resume` list): updated with the next prompt and on resume. Session numbers are no longer handed out twice after a session was removed.

## 0.0.2

- Built-in guide: button “Guide” opens eleven how-to chapters as a tab, in German or English. The same chapters are generated to `docs/anleitung/` for GitHub. Names of buttons come from the texts of the interface; a test fails when the guide falls behind.
- Session tabs carry the topic instead of the CLI name: the session sets it with `coop sitzung thema`, a double-click renames a tab by hand, and a name given by hand stays.
- The project chooser shows hidden directories.
- Volume for reading aloud.
- Questions leave the inbox when they are settled in the conversation, withdrawn by the session or cleared by hand.
- Shared services: a project offers a local service to all projects; after confirmation every briefing names it. `coop dienst liste | starte`.

## 0.0.1

First public version.

- Project spaces that point at existing directories; nothing is copied.
- Sessions with Claude Code, Codex, opencode and pi in tmux, with a briefing per session; the state of a session (working, finished, needs approval) is reported by the CLI itself.
- Artifacts as files under `.coop/`: roadmap, project sheet, questionnaire, variant choice, review, handover, document, web preview, free HTML; local services per project.
- Feedback with marks, sent to a session as readable text; history per artifact with before and after.
- Back channel for agents: the `coop` command and an MCP server with the same functions.
- Inbox across projects; search and command palette.
- Changes made in the roadmap view reach the session at the push of a button.
- Photos and spoken notes from the phone: `coop anfordern`, a page for the phone served by the deck, audio transcribed locally.
- The inbox on the phone: sessions that are done or waiting, questions answered by picking an option, notes.
- Reading aloud with a Piper voice, with a pronunciation table next to the model; reported results are spoken too.
- `coop melden`: a session reports a result via a Telegram bot, or as a notification.
- Project list: projects with running sessions and favorites always in view, the rest in a list that folds away; single projects can be hidden.
- New project from a template; import of a finished HTML page as a free artifact.
- Dictation with local speech recognition, voice commands, speech output, Bluetooth remote.
- Project content is served sandboxed and cannot reach the interface of the deck.
- Linux: runtime state follows XDG, the command key is Ctrl+Shift, the shell is the user's own, speech output uses `espeak-ng`; CI runs the core tests on Ubuntu. Not yet tried by hand on a Linux desktop.
