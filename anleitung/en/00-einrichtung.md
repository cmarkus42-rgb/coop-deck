# Setup

This chapter puts the deck on a computer with everything that belongs to it: the app, a core that starts when you log in, your project folders, and if you like dictation, reading aloud, Telegram, phone access and further computers. There are two ways. You can hand the work to a coding CLI, or you can walk through the steps yourself. Both end up in the same place.

## What you need

- **macOS or Linux.** Windows only through WSL, where the deck is a Linux program. The deck is developed on macOS. On Linux the core tests run in CI; the window itself has seen little use there so far.
- **git, Node 22 and tmux.** tmux carries the sessions; without it none will run.
- **At least one CLI on your path:** Claude Code (`claude`), Codex (`codex`), opencode (`opencode`) or pi (`pi`).
- **A place for the source outside synced folders** (iCloud, Dropbox, OneDrive). A build writes well over a thousand files at once. If the source does live in such a folder, at least put the built app elsewhere (see below).

There is no download yet. The deck is built from source and is not signed with a developer ID.

## Way 1: a coding CLI sets it up

The source contains a file `SETUP.md`. It is written for agents and leads a CLI session step by step through the whole setup, with a check after every step. Open Claude Code, Codex, opencode or pi in a terminal and give it this task:

```text
Set up Coop Deck on this computer for me, with everything it can do.
Source: https://github.com/cmarkus42-rgb/coop-deck
First ask me only where the source should go, and clone it there.
Then read SETUP.md in the root folder and follow it step by step.
Talk to me in English.
```

The session then goes like this:

1. It looks around without changing anything: system, Node, tmux, which CLIs are there, whether a deck is already running.
2. It asks you **all its questions in one round**: where your projects live, what you and this computer should be called, which of the optional parts you want, whether other computers join in, and what it may install. It proposes an answer to each.
3. Then it works through and only stops where it needs you: a password, a permission of the system, a secret such as your Telegram bot's token, a click in the deck's window.
4. At the end it tells you what runs, what is still open, how to start the deck and where this guide is.

The session installs nothing without your consent and only uses `sudo` if you allow it. You type secrets in yourself; the session never sees them.

## Way 2: by hand

### Get the source and check it

```bash
git clone https://github.com/cmarkus42-rgb/coop-deck.git
cd coop-deck
npm ci                 # once; also fetches Electron
npm test               # core tests, need tmux
npm run typecheck
```

### Build the app and put it in the Dock (macOS)

```bash
npm run app
```

The app appears as `Coop Deck.app` under `release/mac-arm64/`. Choose the output folder with `COOP_DECK_RELEASE=<folder> npm run app` for one run, or permanently in the first line of a file `release.lokal` in the source; that file stays out of the repository. `npm run app` builds for Apple silicon. On a Mac with an Intel processor, start the deck from source with `npm start`.

Move the app to `/Applications` (or `~/Applications`) and from there into the Dock. Keep only one copy: an older deck that starts next to a newer one is turned away, and the deck asks you to remove the old app together with its Dock entry. The app brings its own Node; the `coop` command runs on it.

### AppImage and launcher (Linux)

```bash
npm run app:linux      # builds an AppImage in the output folder
```

The deck does not add itself to the application menu. A small file `coop-deck.desktop` in `~/.local/share/applications/` that points to the AppImage is all it takes.

### Start the core at login

The deck consists of a window and a core (see [First steps](01-start.md)). The core holds sessions, inbox, Telegram and phone access; as a service it runs from login on, with or without a window.

- **macOS:** open the app once. After that the `coop` command sits in the state folder, and you set up the service:
  ```bash
  ~/Library/Application\ Support/coop-deck/bin/coop kern dienst ein
  ```
- **Linux:** set up the service from the source, not from the AppImage. An AppImage runs from a different temporary folder every time it starts, and the service would lose track of its program.
  ```bash
  npm run build
  node dist/cli/coop.js kern dienst ein
  ```
  The service then starts the core from this folder, so do not move or delete it. The window from the AppImage connects to the running core.

Set up the service from a terminal in which `tmux` and your CLIs are found: it takes over that terminal's search path. Afterwards `coop kern status` says `Service: set up`. More in [The coop command](10-befehl-coop.md), section “The core”.

### Project folders and names

Under **{{ui.einstellungen}}** → **{{ui.einst.b.ordner}}** you list the folders your projects live in; the deck looks there for directories with code or an instruction file and copies nothing. **{{ui.verzeichnisHinzufuegen}}** at the bottom left takes in a single project. The same dialog holds your name, as the agents call you, and the name of this computer, as other computers show it.

Mind **{{ui.einst.frei}}**: it is on by default, so sessions do not ask before every step. If you want to keep the CLI's confirmation prompts, switch it off; it can also be turned off per start in the **{{ui.neueSitzung}}** dialog.

## Optional parts

Each part stands on its own; you can add it later as well.

| Part | What it needs | Where it is described |
|---|---|---|
| **{{ui.diktat}}** | `whisper-cli` and `ffmpeg` on the path, a Whisper model (`ggml-….bin`), its path under **{{ui.einst.b.stimme}}**. At the first dictation the system asks for the microphone. | [Dictation and reading aloud](08-diktat-und-vorlesen.md) |
| Reading aloud | `say` (macOS, built in) or `espeak-ng` (Linux); a Piper voice if you prefer. **{{ui.einst.sprechProbe}}** plays a sentence. | [Dictation and reading aloud](08-diktat-und-vorlesen.md) |
| **{{ui.einst.b.telegram}}** | A bot of your own from `@BotFather`, its token and your chat ID. **{{ui.einst.telegramProbe}}** checks it. | [Messages via Telegram](07-telegram.md) |
| **{{ui.einst.b.handy}}** | A forwarder with HTTPS in your own network, such as `tailscale serve`. You get the address for the phone with **{{ui.einst.mobilKopieren}}**. | [Phone and tablet](06-handy-und-tablet.md) |
| Design systems | A collection folder holding one folder with `tokens.json` per system. | [Artifacts](03-artefakte.md) |
| **{{ui.einst.b.helfer}}** | A model behind an OpenAI-compatible address, ideally a local one. | [Sessions](02-sessions.md) |

## A second computer

The deck gets onto the other computer the same way: the same steps there, by hand or with a CLI on that machine. For the deck here to reach it, you need:

1. **SSH without a password prompt.** A key, set up for instance with `ssh-copy-id`; that is the last time you type the other computer's password. Confirm its host key once with `ssh <target>`. On a Mac, switch on “Remote Login” under System Settings → General → Sharing.
2. **The computer listed in the deck:** under **{{ui.einstellungen}}** → **{{ui.einst.b.rechner}}**, the SSH target and **{{einst.rechner.hinzufuegen}}**, or `coop rechner neu <target>`. The deck tests right away and says what is missing.
3. **If you also sit at the other one:** list this computer in the deck there in the same way. The connection always starts from the deck you are sitting at.
4. **A home per project.** If a project lies on both computers, decide which one runs it: right-click in the sidebar → **{{ui.pm.heimat}}**. It takes effect only once someone has agreed in the window on both computers (**{{ui.heimat.ja}}** in the inbox there). No session can do that for you.

Everything else is in [Several computers](12-mehrere-rechner.md).

## What you confirm in the window

Some things only take effect after your click in the deck's window, even when a session entered them. That is on purpose: whatever gives a session more rights, sends data out or would let a program start outside its sandbox should not happen without you. During setup this mainly concerns:

- switching on Telegram, its token and chat ID,
- switching on phone access and its address,
- the collection folder of the design systems,
- the program for Piper voices,
- a gateway for the helper model, or a model outside your own network,
- the home of a project (on both computers).

Such changes wait as a question in the **{{ui.eingang}}**; only **{{einst.frage.ja}}** applies them. If the deck restarts before you answer, the change lapses. The full list is in [The coop command](10-befehl-coop.md).

Permissions of the system need your click too: the microphone at the first dictation and, on macOS, Input Monitoring for a remote control.

## Updating later

In the source run `git pull`, then `npm ci` and `npm run app` (Linux: `npm run app:linux` and `npm run build`). Replace the app in the same place. If the old core is still running afterwards, the window restarts it and says so briefly; sessions and services survive that.

## When something does not work

- `coop kern status` tells you whether the core runs, with its build, port and whether a window is connected. Outside a session, `coop` lives in the state folder under `bin/coop`.
- `kern.log` in the state folder holds what the core itself says, `fenster.log` the errors of the window. The state folder is `~/Library/Application Support/coop-deck/` on macOS and `~/.local/share/coop-deck/` on Linux.
- `coop hilfe` lists all commands, `coop einstellung liste` all settings with their values.
- If the core running as a service cannot find a CLI, that CLI was not on the path when you set it up. Set up the service again from a terminal in which it is found.
- Another computer does not connect: `coop rechner test <name>` goes through the requirements in order and marks what is missing with ✗.

The guide is built into the deck under **{{ui.hilfe}}** at the top right.
