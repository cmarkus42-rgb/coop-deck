# Coop Deck

A workspace for working with coding CLIs on things that last longer than one chat. The session runs on the left (Claude Code, Codex, opencode or pi). On the right sits the artifact you are both working on: a roadmap, a project sheet, a document, a running page. You point at what you mean, the agent shows you what it means, and what you decide together stays in the project as plain files.

![The deck: a session on the left, the roadmap of the project on the right](docs/bilder/en/deck.png)

Deutsch: [README.de.md](README.de.md). The interface is available in German and English; commands and the identifiers in the source are German.

## The idea

Working with an agent in a terminal is a conversation, and conversations scroll away. The plan from this morning, the three decisions from yesterday and the list of what is still open live in a chat history that the next session cannot see and that another tool cannot read.

The deck keeps these things as **artifacts**: readable files in the project under `.coop/`, each with a view next to the session.

- **They outlive the session.** A new session starts with a briefing that names the project sheet, the artifacts and the last handover. It picks up where the previous one stopped.
- **They are not tied to one tool.** Start an item of the roadmap with Claude Code today and with Codex tomorrow; both read and write the same files through the same small command. Use the CLI that fits the task or the one that has quota left.
- **You point instead of describing.** Mark a spot in the view and add a sentence. The session receives a text that says what is meant, where, and what you said about it. A picture is attached, but the text alone is enough.
- **The agent can talk back.** With the command `coop` (or the same functions as MCP tools) it opens an artifact at a certain spot, leaves a note, asks a question with options, or updates the roadmap. What waits for you is collected in one inbox across all projects.
- **Everything is a file.** No database and no account. Artifacts can be read, diffed and committed like the rest of the project, and an agent without the command can still take part by reading and writing them.

![A requirements document with two numbered marks; below it the feedback that goes to the session](docs/bilder/en/rueckmeldung.png)

| Inbox across projects | Page for the phone |
|---|---|
| ![Inbox with a request to the phone, a note and two questions](docs/bilder/en/eingang.png) | ![The inbox on the phone: a question with options, a field for your own text and a dictate button](docs/bilder/en/handy.png) |

| Questionnaire | Review |
|---|---|
| ![A questionnaire with three questions, options and the agent's proposals](docs/bilder/en/fragebogen.png) | ![A review with four findings, each with severity, location and a proposal](docs/bilder/en/review.png) |

The screenshots show a demo project, with a plain terminal standing in for a CLI session. `npm run bildschirmfotos` makes them again, in English and German (`docs/bilder/`).

## What is in it

- **Sessions** run in tmux on their own server, so they survive closing the window. Each session gets a briefing with the project sheet, the artifacts of the project and the rules for working together. The CLIs report by themselves whether they are working, done or waiting for approval; for pi this is the least tested.
- **Artifact types**: roadmap, project sheet, questionnaire, variant selection, review, handover, document. Typed artifacts separate data from presentation, so the agent edits a small JSON or Markdown file and never the view. Free HTML pages and local services of a project (a dev server, a viewer) sit next to them as tabs. A project can offer one of its services to all projects; once you confirm it, every session learns about it in its briefing.
- **Roadmap with sessions**: every item has an ID that never changes, acceptance criteria and a status. A session can be started on an item and gets that item in its briefing.
- **Feedback** with numbered marks on any view, sent to a session as readable text; a history per artifact with before and after.
- **Inbox** across all projects: sessions that are done or need approval, open questions, notes.
- **From the phone**: a session asks for photos or a spoken note with `coop anfordern`; you deliver from a page on your phone and the session gets the file paths, with speech transcribed locally. The same page shows the inbox: answer a question by tapping an option, with text of your own or dictated, read the artifacts of a project, or follow a running session. Off by default.
- **Reports where you are**: with `coop melden` a session that has waited for a build or a test run tells you through a Telegram bot you set up, or as a notification on the computer.
- **Voice**: dictation with local speech recognition, reading notes aloud with the system voice or a Piper voice of your own, an optional Bluetooth remote.
- **Several computers**: take another Mac or Linux machine in over SSH and work on its projects and sessions from here. Each project has one home computer, agreed in the window on both sides, so two machines never write the same files; move the home when you travel, and work offline at home.
- **Tools on every computer**: mark a project as a tool, and each of its works gets its own home while the tool and its services run on every machine. Sessions in a tool's folder start on any computer; away from where the tool is developed, the briefing says so.
- **Updates from another computer**: a computer follows the app running on a connected one. It fetches that commit over the existing connection, builds it with its own signature and offers **Swap now**; one fallback version stays next to the app. `coop aktualisierung` does the same from the terminal.
- **Web sessions**: besides the CLIs, a web app of an agent can stand on the left instead of a terminal, starting with Mammouth. It reaches the project through a connector you add in the app; the deck types nothing into the page.
- **Two windows if you like**: detach the artifact area into a window of its own, move it to a second screen, and snap it back on. On a laptop, one button brings the other window to the front.
- **Five colour schemes** from the NeonCipher design system: Night, Dusk, Ember, Day and Scuba, a yellow window around dark terminals. Tool projects carry a colour of their own in each.
- **Compact display for small screens**, in every scheme: small headings, rows instead of cards, buttons as text. On by choice, or automatically while the window sits on a screen up to full HD.
- **Services and projects managed by right-click**: start, stop, restart, switch off or remove a service and read its last output; rename, favour, hide or remove a project without touching its files.
- **Search and command palette**, project templates, import of a finished HTML page as an artifact.

Nothing is sent to a server of this project. If you set up a Telegram bot, the messages your sessions report go to Telegram. Speech recognition and speech output use programs installed on your machine.

## Coop Deck and cipher-mux

The deck has a sibling: [cipher-mux](https://github.com/cmarkus42-rgb/cipher-mux-electron), a cockpit that runs many agent sessions side by side in a grid, with roles, a development process and voice. The two answer different questions.

| | cipher-mux | Coop Deck |
|---|---|---|
| Question | How do I run and coordinate many agent sessions? | How do an agent and I work on the same thing? |
| On screen | A grid of up to 21 sessions | One session next to one artifact |
| Centre of gravity | Sessions, roles, process | Artifacts that persist as files in the project |
| Direction | You instruct, agents work in parallel | Both sides point, ask and answer |
| CLIs | Claude Code first; Codex CLI and opencode alongside | Claude Code, Codex, opencode and pi; each gets the briefing and the back channel |

The deck is a new code base, not a fork. It takes the tmux control-mode parser and the experience with typing into a pty from cipher-mux. If you want to orchestrate, look at cipher-mux; if you want to sit next to one agent and look at the same roadmap, this is the place. They do not depend on each other and can be used side by side.

## Status

Version 0.0.8, built and used daily by one person. It works for that person's projects; expect rough edges elsewhere.

- Developed on macOS. On Linux the core tests run in CI, but the window itself has not been tried by hand there yet. Windows only through WSL.
- If the project lives in a synced folder (iCloud, Dropbox, OneDrive), put the output elsewhere: one build writes well over a thousand files at once. `COOP_DECK_RELEASE=<folder> npm run app` sets it for one run; to keep it, write the folder into the first line of a file `release.lokal` in the project, which stays out of the repository.

The app is not signed with a developer ID. There is no download yet; you build it from source.
- Commands, file formats and status values are German words in both interface languages (`coop zeigen`, `in-arbeit`). `coop hilfe` and the briefing explain them.
- Issues and pull requests are welcome in English or German. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Requirements

macOS or Linux, Node 22, tmux, and at least one of the four CLIs on your path. Optional: `whisper-cli` and `ffmpeg` for dictation; for speech output `say` (macOS) or `espeak-ng` (Linux), or a Piper voice of your own (`piper` plus an `.onnx` model, set in the settings).

| | macOS | Linux |
|---|---|---|
| Runtime state | `~/Library/Application Support/coop-deck/` | `$XDG_DATA_HOME/coop-deck/`, by default `~/.local/share/coop-deck/` |
| Command key | ⌘ (⌘K, ⌘⇧D, ⌘⌥1–3) | Ctrl+Shift (Ctrl+Shift+K, Ctrl+Shift+D), Ctrl+Alt+1–3. Ctrl alone stays with the terminal. |
| App bundle | `npm run app` | `npm run app:linux` (AppImage) |

## Run

The short way: paste this into the coding CLI of your choice (Claude Code, Codex, opencode, pi).

```text
Set up Coop Deck on this computer for me, with everything it can do.
Source: https://github.com/cmarkus42-rgb/coop-deck
First ask me only where the source should go, and clone it there.
Then read SETUP.md in the root folder and follow it step by step.
Talk to me in English.
```

[SETUP.md](SETUP.md) is written for the agent. It checks the requirements, asks all its questions in one round, then builds and installs the app, starts the core at login, enters your project folders and, if you want them, sets up dictation, reading aloud, Telegram, phone access and further computers. It stops only where you are needed: a password, a permission, a secret, a click in the deck's window. The same setup for people, step by step, is the first chapter of the guide: [Setup](docs/anleitung/en/00-einrichtung.md).

By hand:

```bash
npm install        # once
npm start          # builds and opens the window
npm test           # core tests, needs tmux
npm run typecheck
```

As an app:

```bash
npm run app        # builds release/mac-arm64/Coop Deck.app (ad hoc signed)
npm run dmg        # disk image
```

The app is not signed with a developer ID. On another Mac, open it the first time with right-click → Open.

Ad hoc signed, every rebuild is a new program to macOS, and it forgets the app's permissions (Local Network, Microphone, Notifications). With a self-signed code signing identity of your own (`COOP_DECK_SIGNATUR=<name>` or the first line of `signatur.lokal`) they survive rebuilds; see the guide, chapter “First steps”.

On first start the deck knows no project. Add a single directory, or list the folders that contain your projects in the settings. The deck opens projects in place and copies nothing.

## How to use it

The guide is built into the deck: the button **Guide** at the top right opens it as a tab next to your session, in the language of the interface. The same chapters are here: [guide in English](docs/anleitung/en/README.md), [Anleitung auf Deutsch](docs/anleitung/de/README.md).

Both come from one source (`anleitung/`). Names of buttons and the command list are filled in from the texts of the interface, and a test fails when the interface gains something the guide does not mention.

## Where things live

| Place | Content |
|---|---|
| `<project>/.coop/` | Artifacts, feedback, notes and questions of a project. Readable files, versionable with git. |
| `~/Library/Application Support/coop-deck/` (Linux: `~/.local/share/coop-deck/`) | Runtime state: project and session registers, briefings per session, the `coop` command. |
| `src/core/` | The core without Electron, running as a process of its own: projects, sessions (tmux), protocol, roadmap, local server, other computers (`src/core/fern/`). |
| `src/shell/` | The Electron shell and the marking layer that runs in every view. |
| `src/ui/` | The interface (Preact, xterm.js). |
| `src/cli/` | The `coop` command and the MCP server. |
| `mobil/` | The page for the phone, served by its own small server (`src/core/mobil.ts`). |
| `typen/` | The type library: per type a template, a view and a short guide for agents (`AGENT.md`). |

## The coop command

On the path in every session of the deck. `coop hilfe` lists everything; the most important ones:

```
coop zeigen <artifact|file|url> [--ref <reference>]
coop hinweis "<text>" [--artefakt <id>] [--ref <reference>]
coop frage "<title>" --option "A::Title::Explanation" … [--warten]
coop bild <artifact|url>
coop melden "<one or two sentences>"
coop dienst liste | starte <name>
coop rechner liste
coop projekt heimat [hier|<computer>]
coop einstellung liste | zeige <key> | setze <key> <value>
coop anfordern "<what you need>" [--art foto|ton|beides] [--warten]
coop roadmap liste | zeige R-3 | status R-3 in-arbeit --notiz "…" | neu "<title>"
coop uebergabe "<state>" --offen "…" --naechster "…"
coop rueckmeldung erledigt <id> --notiz "…"
```

The same functions exist as an MCP server (`coop mcp`). The deck hands it to Claude Code, Codex and opencode at start without touching their configuration.

## Adding an artifact type

A folder `typen/<name>/` with `typ.json` (name, purpose), `index.html` plus script, `vorlage.json` and `AGENT.md`. The page includes `/lib/basis.css` and `/lib/coop.js`, reads its data with `coop.laden()` and writes with `coop.aendern(fn)`. Content you should be able to point at carries `data-coop-ref` and `data-coop-label`.

## Security

Content from a project counts as foreign: free artifacts and project files are served sandboxed and cannot reach the interface of the deck. Nothing a page sends is typed verbatim into a session. Details and how to report a problem: [SECURITY.md](SECURITY.md).

## License

MIT, see `LICENSE`. Bundled third-party software and fonts: `NOTICE`.

## Origin

The tmux parser (`src/core/tmux/parser.ts`) comes from [cipher-mux](https://github.com/cmarkus42-rgb/cipher-mux-electron), as do the empirical values for typing into a pty. The idea of pointing at something instead of describing it comes from a small viewer for CAD work, where pointing at a part turned out to be faster than naming it.
