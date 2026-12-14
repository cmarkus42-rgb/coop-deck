# Changelog

## Unreleased

- Fixed: after switching projects, tabs of artifacts with the same id in both projects (the file browser, the project sheet, the handover) kept showing the previous project under the new project's name, and edits there went to the previous project. Views now belong to their project.
- Fixed: clicking a second project while the first was still opening could end in the first. The last choice counts. A session that finishes starting after a switch no longer takes the place of the one in front.
- Fixed: a web artifact whose service started after the tab stayed empty until reloaded by hand. The deck now tries again at growing intervals.
- Fixed: when the deck lost its tmux client, a running session was shown as ended, and resuming started the same conversation a second time next to it. The deck reconnects. A failed screen snapshot no longer leaves the terminal empty for good.
- Fixed: `coop uebergabe` and `coop roadmap neu` replaced the whole file when it could not be read at that moment (half synchronised or damaged), and opening a project did the same to `.coop/project.json`. Nothing is written in that case now.
- Security: the deck's own cookie, which carries the key to its interface, no longer goes to other services on 127.0.0.1 shown as artifacts. Cookies are not separated by port, so every such service received it.
- Security: an approval question a session asked while the deck was closed, or while the deck wrongly listed it as ended, now blocks queued tasks and voice input as well. The hook leaves its message in the session's run folder and the deck catches up at start; before, the Enter key of a task could have confirmed the question.
- Conflict copies of a file synchronisation no longer appear as second questions or notes in the inbox.
- Sessions speak: `coop sagen "<text>"` (and the MCP tool `coop_sagen`) has the deck read a short text aloud, without a banner or notification. While reading aloud is on, the briefing asks the session to say what matters itself, in short sentences and without code or paths, so that work by voice alone is possible; the written answer stays complete. Two levels under Voice: brief (results and direct answers, default) and everything relevant (prose instead of lists, at most four or five sentences, announces longer steps, asks before reading out long lists), or off. Only the session voice goes to (pinned, otherwise in front) is heard; announcements queue instead of cutting each other off, and “stop” ends the queue too. The approach and the speaking rules come from cipher-mux-electron (same author, MIT).
- Listening (⌘⇧H): the microphone stays open, pauses cut what you say into sentences, and each one is typed into the session. A session can be pinned as the target for voice, so it keeps receiving text while another tab or project is in front; otherwise the focused session does. Short commands work without the word “Deck” when spoken on their own: send, clear, new line, copy, paste, scroll, next session, microphone off and more, in German and English (can be switched off). A session waiting for an approval receives nothing from listening. While the deck reads aloud, only a word that stops it counts. The voice is rendered to a file and played inside the deck window, so the microphone's echo cancellation removes it and a normally spoken “stop” gets through; before, `say` and `afplay` played past it and “stop” had to be shouted. Optionally every sentence is submitted right away. Speech detection uses Silero VAD through onnxruntime-web, bundled and local; it adds about 17 MB. The approach comes from cipher-mux-electron and another project by the same author.
- Security: messages the deck queues for a session (feedback, answers, tasks) are no longer typed while the CLI waits for an approval; their Enter key could have confirmed the question. Claude Code now reports approval questions through its PermissionRequest hook, at once instead of after six seconds.
- Security: listing a project's files no longer lets git fetch missing objects. In a project folder with a prepared `.git/config`, opening the file browser could otherwise run a command named there. All file routes of the deck now share one list of names that are never served; `.envrc` and names such as `.github.token` were each missing on one of them.
- Claude Code sessions that switch conversation inside the CLI (`/resume`, `/clear`) stay in step with the deck: the hook passes on the conversation id and name Claude Code gives it, so resuming continues the conversation that actually ran, and a tab still carrying its start name (“Claude Code 4”) takes the name of the resumed conversation as soon as it opens. If that conversation only has a number itself, the name the deck used for it earlier applies. A `/rename` in the CLI now reaches the tab as well. Before, such a tab kept its number and resuming opened the empty conversation from the start.
- A second, plain design next to NeonCipher: **BlueCollar**, chosen under Design in the settings, with a dark and a light theme (`bc-night`, `bc-day`). Neutral surfaces, thin lines, one accent colour, no capitals or cut corners; text keeps 7:1 on every surface. Interface, type pages, terminal and the phone page follow. New setting for the terminal colours: colour-safe replaces red, green, yellow and cyan so that red and green stay apart with a red-green deficiency, in every design. Colours taken from the Local Deck (same author, MIT). `coop bild --thema` knows the new ids.
- File browser as a built-in artifact of every project (button with the folder in the tab bar on the right): tree of the project folder with keyboard navigation and name search, viewers for Markdown, source code with line numbers and colours, JSON, CSV, images, audio, video and PDF, and editing for text with a conflict check against changes made elsewhere. `coop zeigen <file> --ref <line>` and file paths in the terminal open it at the line; a frame across lines gives a reference such as `src/app.ts:13-16`. It never opens `.git/` or files whose name suggests credentials, and does not write below `.coop/`. Long lines wrap, with a switch to turn that off. In the tree: new file and folder, rename (F2), move by dragging, move to the system trash after a confirmation, drop files and folders from outside, paste files or an image from the clipboard; nothing is ever overwritten. No new dependency. See `docs/dateibrowser.md`.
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
