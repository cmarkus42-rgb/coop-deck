# SETUP.md: setting up Coop Deck, for a coding agent

This file is for a coding agent (Claude Code, Codex, opencode, pi or similar) that a person has asked to set up Coop Deck on their computer. It leads you through one session: from an empty machine to a deck that runs, starts at login, knows the person's projects, and has the optional parts and further computers the person wants.

The guide for people is in `anleitung/en/00-einrichtung.md` (German: `anleitung/de/00-einrichtung.md`); the deck shows it under “Guide”. Read it once as well: it is what the person will read, and your work should match it.

**Language.** This file is in English. Talk to the person in their language: the one they wrote to you in, or the one they asked for. The deck itself speaks German or English (setting `anzeigesprache`); pick the one closer to the person.

## Ground rules

1. **One round of questions, then work.** Look around first (Phase 1), then ask everything you need in a single message (Phase 2), each question with your own proposal. After that, only stop where the person has to act (see rule 4). Do not interview them one question at a time.
2. **Nothing installed without consent.** Missing packages, Homebrew, a CLI, a model download: name it in Phase 2 and install only what the person agreed to. Use `sudo` only after an explicit yes, and say what for.
3. **Secrets are not yours.** Bot tokens, gateway keys, the address of the phone access (it contains a key), SSH private keys and passwords: you never ask for them, never read them from files, never print them. The person types them into the deck's window or into their own terminal. If someone pastes a secret into the chat anyway, do not repeat it; recommend replacing it (for a Telegram bot: `/revoke` at `@BotFather`), because it is now in the transcript.
4. **Stop only where a person is needed:** a password, a permission dialog of the system, a secret, a click in the deck's window, a decision you cannot make for them. Say exactly what to do and where, then wait. Batch these stops where you can.
5. **Sensitive settings need a click, by design.** Some settings only take effect after the person confirms them in the deck's window (R-71): Telegram, phone access, the design system folder, the Piper program, the remote-control program, a gateway or a non-local helper model, and the home of a project. Set them with `coop einstellung setze`, then tell the person to click “Apply” in the Inbox. Never work around this by editing the deck's state files. If the core restarts before they click, the change lapses; set it again.
6. **Use the deck's own commands.** Change settings with `coop einstellung`, not by editing `einstellungen.json`. List other computers with `coop rechner`, not by editing files.
7. **Check every step.** Each step below ends with a check and the expected result. If the result differs, stop, show the output, and fix the cause or ask. Do not move on with a broken step.
8. **Idempotent.** If something is already there (a clone, the app, the service, a setting), check it and keep it. If an older deck is installed, this is an update: replace in place, do not create a second copy.
9. **Leave nothing hanging.** Do not leave `npm start` or the core attached to your own session; the app and the service run on their own.
10. **Your sandbox.** Several steps need network access, write to `~/Library` or `~/.config`, and talk to the core on `127.0.0.1`. If your CLI runs commands in a sandbox (Codex with `CODEX_SANDBOX_NETWORK_DISABLED=1`, for example), ask the person up front for the permission or mode that allows this.

## Facts you will need

| | macOS | Linux |
|---|---|---|
| State folder (`STATE`) | `~/Library/Application Support/coop-deck` | `${XDG_DATA_HOME:-~/.local/share}/coop-deck` |
| `coop` outside a session | `STATE/bin/coop`; it exists once a core has run | same |
| App | `npm run app` builds `Coop Deck.app` (Apple silicon only) | `npm run app:linux` builds an AppImage |
| App output folder | `release/` in the source, or the first line of `release.lokal` in the source, or `COOP_DECK_RELEASE=<folder>` for one run | same |
| Core at login | `coop kern dienst ein`: LaunchAgent `~/Library/LaunchAgents/dev.coopdeck.kern.plist` | systemd user unit `~/.config/systemd/user/coop-deck-kern.service` |
| Logs | `STATE/kern.log` (core), `STATE/fenster.log` (window) | same |

`coop` answers in the language of the deck. This file quotes its English wording; exit codes are the same in both languages.

Buttons and places in the window, as this file names them and as the German interface shows them:

| English | German |
|---|---|
| Settings | Einstellungen |
| Inbox | Eingang |
| Apply (a sensitive setting, in the Inbox) | Übernehmen |
| Accept (a home, in the Inbox) | Übernehmen |
| Telegram → Test message | Telegram → Probenachricht |
| Sessions may report results via Telegram (coop melden) | Sessions dürfen Ergebnisse über Telegram melden (coop melden) |
| Phone and tablet → Copy address | Handy und Tablet → Adresse kopieren |
| Helper model for tables of contents | Hilfsmodell für Inhaltsverzeichnisse |
| Computers | Rechner |
| Set home … (right-click on a project) | Heimat festlegen … |
| Remove from list … (right-click on a project) | Aus der Liste entfernen … |
| Guide | Anleitung |

Your shell state does not survive between commands. Write paths out in full each time, quoted: the macOS state folder contains a space.

**`coop einstellung` and the project it runs in.** Outside a deck session, `coop` acts on the project in `COOP_PROJEKT`, else the nearest folder with `.coop/` above the working directory, else the working directory itself. The deck must already know that folder as a project (a folder inside a project counts); `coop` does not add folders by itself, so a session cannot turn a foreign folder into a project. Hints and questions about setting changes are written into that project's `.coop/`. So the person adds the source folder of the deck once in the window (step 5), and you run every `coop einstellung` and `coop melden` from there (`cd <source> && …`). The deck lists that folder as a project “coop-deck”; its `.coop/hinweise/` and `.coop/fragen/` are ignored by git. Tell the person in the final report that they can remove it from the list with a right-click → “Remove from list …”; no file is deleted.

**Commands are German words** in every language of the deck: `kern` = core, `dienst ein` = service on, `einstellung setze` = set setting, `zeige` = show, `liste` = list, `rechner` = computer, `neu` = new, `verbinden` = connect. `coop hilfe` lists them all, `coop einstellung liste` every setting with its key, value and whether it is secret or sensitive.

## Phase 1: look around (change nothing)

Run these and note the results. None of them changes anything.

```bash
uname -sm                                   # Darwin arm64 / Darwin x86_64 / Linux x86_64 …
sw_vers 2>/dev/null; cat /etc/os-release 2>/dev/null | head -3
echo "$SHELL"
git --version
node -v                                     # needs v22 or newer
tmux -V
for c in claude codex opencode pi; do printf '%s: ' "$c"; command -v "$c" || echo missing; done
command -v brew apt-get dnf pacman zypper 2>/dev/null
for c in whisper-cli ffmpeg say espeak-ng piper tailscale; do printf '%s: ' "$c"; command -v "$c" || echo missing; done
```

An existing deck:

```bash
ls -d ~/Library/Application\ Support/coop-deck ~/.local/share/coop-deck 2>/dev/null
ls -d "/Applications/Coop Deck.app" ~/Applications/"Coop Deck.app" 2>/dev/null
"$HOME/Library/Application Support/coop-deck/bin/coop" kern status 2>/dev/null \
  || "${XDG_DATA_HOME:-$HOME/.local/share}/coop-deck/bin/coop" kern status 2>/dev/null
```

Also note: whether the place the person named for the source is inside a synced folder (iCloud Drive, Dropbox, OneDrive, Google Drive); which folders in the home directory look like project collections (names only, for example `~/code`, `~/src`, `~/Projects`, `~/work`, each with a few git repositories inside); the system's host name (`scutil --get ComputerName` on macOS, `hostname` on Linux); whether an SSH key exists (`ls ~/.ssh/*.pub`, names only, never the private key); `~/.ssh/config` host aliases (`grep -i '^host ' ~/.ssh/config`).

Windows: the deck runs only inside WSL, as a Linux program. If you are on native Windows, say so and stop.

## Phase 2: one round of questions

Put everything into one message. Give a proposal for each point, based on what you found, so the person can answer “yes to all” or correct single points. Mark what you assumed. Leave out what does not apply (for example the Dock on Linux).

1. **Language** of the deck: German or English. Proposal: the language of this conversation.
2. **Your name**, as the agents in the deck should call you (setting `name`).
3. **Name of this computer**, as other computers show it (setting `rechner.name`). Proposal: the system's computer name.
4. **Project folders**: the folders the deck searches for projects (setting `wurzeln`). Proposal: the collection folders you found.
5. **Source location**: already chosen. If it is inside a synced folder: propose an output folder for the built app outside it (written to `release.lokal`), or moving the source.
6. **App**: macOS: build the app, put it in `/Applications` (proposal) or `~/Applications`, and add it to the Dock? Linux: build the AppImage and add a menu entry?
7. **Core at login** (`coop kern dienst ein`). Proposal: yes. Linux: also keep it running when logged out (`loginctl enable-linger`, may ask for a password)? Proposal: no.
8. **Sessions without confirmation prompts** (`ohneRueckfragen`): on by default, so CLIs in the deck do not ask before each step. Keep it on, or switch it off?
9. **Optional parts**, each yes or no:
   - **Dictation** (local speech recognition): needs `whisper-cli`, `ffmpeg` and a Whisper model. Proposal for the model: `ggml-base.bin` (about 150 MB, quick) or `ggml-large-v3-turbo.bin` (about 1.6 GB, better). Recognition language: German, English or `auto`.
   - **Reading aloud**: the system voice (`say` on macOS; `espeak-ng` on Linux, may need installing), or a Piper voice the person already has.
   - **Telegram**: sessions report results to the person's phone. The person needs a bot from `@BotFather` and types the token into the deck's window themselves.
   - **Phone access**: a page on the phone to answer questions and deliver photos and audio. Needs an HTTPS forwarder in the person's own network, such as Tailscale.
   - **Design systems**: a collection folder with one folder per system (each with `tokens.json`). Which folder?
   - **Helper model** for the tables of contents of project folders: an OpenAI-compatible address, ideally local (address and model name).
10. **Further computers**: which ones (SSH target or alias), macOS or Linux, does the deck already run there? Set it up there too, and if so: from a CLI on that machine, or from here over SSH (needs consent for each command you run there)? Should each computer reach the other (both directions)? Are there projects that live on several computers (they will need a home)?
11. **Permissions**: may you install missing packages (list them with the exact command), and may you use `sudo` where needed (say where)?

Then summarise the plan in a few lines and start once the person agrees.

## Phase 3: the steps

### Step 1. Requirements

Install what is missing and agreed:

- **macOS**: Homebrew is the usual way. If it is missing, its installer asks for the admin password: the person runs it in their own terminal. Then `brew install git node@22 tmux`. `node@22` is keg-only; the deck finds it under `/opt/homebrew/opt/node@22/bin`, but for this session put it first in the path of each command: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`. If `git` comes from the Command Line Tools, `xcode-select --install` opens a system dialog: the person clicks.
- **Linux**: `git` and `tmux` from the distribution (`sudo apt-get install -y git tmux`, `sudo dnf install -y git tmux`, …, with consent). Node 22: if the distribution's Node is older, use what the person prefers (nvm, fnm, their package source); do not add a third-party package source without asking.
- **A CLI**: at least one of `claude`, `codex`, `opencode`, `pi` must be on the path. You are probably running in one; check that its command is found. A newly installed CLI needs its own login, which the person does.

Check: `node -v` shows v22 or newer, `tmux -V` and `git --version` answer, at least one CLI is found.

### Step 2. Source

Clone (or, if the clone exists, `git -C <source> pull`):

```bash
git clone https://github.com/cmarkus42-rgb/coop-deck.git "<source>"
cd "<source>" && npm ci
```

If the source is in a synced folder and the person chose an output folder elsewhere, write that folder into the first line of `<source>/release.lokal`.

Check, in `<source>`:

```bash
npm test
npm run typecheck
```

Expect: both end without failures. `npm test` needs tmux and takes a few minutes. If something fails, show the failing test and stop.

### Step 3. App (macOS)

On a Mac with an Intel processor there is no app script (`npm run app` builds for Apple silicon only). Tell the person, run `npm run build`, set up the core in step 4 from the source as on Linux (`node dist/cli/coop.js kern dienst ein`), and in step 5 let the person open the window with `npm start` in a terminal of their own.

```bash
cd "<source>" && npm run app
```

The build prints `App-Ausgabe: <folder>`; the app is `<folder>/mac-arm64/Coop Deck.app`. Install it where the person agreed, replacing an older copy:

```bash
ditto "<folder>/mac-arm64/Coop Deck.app" "/Applications/Coop Deck.app"
```

Keep exactly one copy. If an older copy lives elsewhere, tell the person and offer to move it to the Trash (with consent): an older deck that starts next to a newer one is turned away.

Dock (if wanted): the person can drag the app into the Dock, or, with consent, you add it and restart the Dock:

```bash
defaults write com.apple.dock persistent-apps -array-add \
  '<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>/Applications/Coop Deck.app</string><key>_CFURLStringType</key><integer>0</integer></dict></dict></dict>'
killall Dock
```

Check: `ls "/Applications/Coop Deck.app/Contents/Resources/app/dist/kern/coop-deck-kern.js"` exists.

### Step 3 (Linux). AppImage and launcher

```bash
cd "<source>" && npm run app:linux && npm run build
```

The AppImage lands in the output folder (`release/` unless set otherwise). If the person wants a menu entry, write `~/.local/share/applications/coop-deck.desktop` with `Name=Coop Deck`, `Exec=<full path to the AppImage>`, `Icon=<source>/build/icon.png`, `Type=Application`, `Categories=Development;`. Some distributions need FUSE 2 for AppImages; if it does not start, tell the person what the error says.

Check: the AppImage is executable (`chmod +x` if not), and `<source>/dist/kern/coop-deck-kern.js` exists.

### Step 4. Core at login

Run this from a command whose path finds `tmux` and the CLIs (check with `command -v tmux claude codex opencode pi` in the same command). The service takes over that path. If your own path lacks them, run it through the person's login shell: `"$SHELL" -lc '…'`.

- **macOS**, with the app's own program (the same thing `STATE/bin/coop` does, but it works before any core has run):
  ```bash
  ELECTRON_RUN_AS_NODE=1 "/Applications/Coop Deck.app/Contents/MacOS/Coop Deck" \
    "/Applications/Coop Deck.app/Contents/Resources/app/dist/cli/coop.js" kern dienst ein
  ```
  Use the path where the app actually lives. Do not set up the service from a copy in the build output folder.
- **Linux**, from the source with the system Node (not from the AppImage: it runs from a temporary folder that changes with every start):
  ```bash
  cd "<source>" && node dist/cli/coop.js kern dienst ein
  ```
  The service now runs the core from `<source>`: tell the person not to move or delete that folder. If agreed: `loginctl enable-linger "$USER"`.

`--trocken` shows the service file without installing it, if you want to show it first.

Check, after a few seconds:

```bash
"<STATE>/bin/coop" kern status
```

Expect: exit code 0, `Core running` (or `Kern läuft`), and `Service: set up (launchd …)` or `(systemd …)`. If not, read the last lines of `<STATE>/kern.log`.

If the person declined the service: start the core once with the app (macOS: `open -a "Coop Deck"`) or `node dist/cli/coop.js kern start` (Linux), and check the same way.

### Step 5. Open the window

- macOS: `open -a "Coop Deck"`
- Linux: start the AppImage detached (`setsid "<AppImage>" >/dev/null 2>&1 &`), or ask the person to start it from the menu.

Check: `"<STATE>/bin/coop" kern status` shows `Window: connected` (`Fenster: verbunden`). Tell the person the window is open; from now on clicks in it are possible.

Then ask the person for one click: **Add directory** (`Verzeichnis hinzufügen`) at the bottom of the project bar, and choose the source folder. `coop` outside a session only works in a folder the deck already knows as a project, and it never adds one by itself (see below). Check: `cd "<source>" && "<STATE>/bin/coop" artefakt liste` answers without “is not a project of the deck”.

### Step 6. Basic settings

From the source folder, in one call:

```bash
cd "<source>" && "<STATE>/bin/coop" einstellung setze \
  anzeigesprache en \
  name "<the person's name>" \
  rechner.name "<computer name>" \
  wurzeln '["~/code","~/work"]'
```

`wurzeln` replaces the whole list; give it as a JSON array. Add `ohneRueckfragen nein` if the person wants the confirmation prompts. None of these is sensitive: they apply at once, and the deck shows a note about the change.

Check:

```bash
cd "<source>" && "<STATE>/bin/coop" einstellung liste
```

Expect: the four keys with the new values. The window lists the projects found in the project folders.

### Step 7. Optional parts

Do only those the person chose. Run every `coop` command from `<source>`.

**Dictation.**
- macOS: `brew install whisper-cpp ffmpeg` (provides `whisper-cli`). Linux: `ffmpeg` from the distribution; `whisper-cli` from the distribution if it has it, otherwise built from https://github.com/ggml-org/whisper.cpp and placed in `~/.local/bin` (the deck searches there).
- The model, into a folder outside synced folders (proposal: `~/.local/share/whisper/`):
  ```bash
  mkdir -p ~/.local/share/whisper && curl -L --fail -o ~/.local/share/whisper/ggml-base.bin \
    https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin
  ```
- `coop einstellung setze sprache.modell "<absolute path to the .bin>" sprache.sprache de` (or `en`, `auto`).
- Check: on macOS, `say -o /tmp/coop-probe.wav --data-format=LEI16@16000 "Hello from the deck"` and `whisper-cli -m "<model>" -f /tmp/coop-probe.wav -nt` print the sentence; on Linux, `espeak-ng -w /tmp/coop-probe.wav "Hello from the deck"` and convert with `ffmpeg -i /tmp/coop-probe.wav -ar 16000 -ac 1 /tmp/coop-probe16.wav` first. Delete the files afterwards. The person allows the microphone at the first dictation in the deck (a system dialog).

**Reading aloud.**
- Linux: `espeak-ng` if missing (with consent).
- `coop einstellung setze sprache.ausgabe ja`. For a Piper voice the person already has: `sprache.stimme "<path to .onnx>"`, and if `piper` is not on the path, `sprache.piper "<path>"` (sensitive: the person clicks “Apply” in the Inbox).
- Check: `coop sagen "The deck can speak."` prints that it was said; ask the person whether they heard it.

**Telegram.** You never see the token.
- Tell the person: create a bot with `@BotFather` in Telegram and keep the token; send the bot one message; get your own numeric chat ID (for example from `@userinfobot`). Then in the deck: “Settings” → “Telegram”, enter token and chat ID, tick “Sessions may report results via Telegram (coop melden)”, save, and click “Test message”.
- Wait until they say it is done.
- Check: `coop einstellung zeige telegram.token --json` shows `"gesetzt": true`; `coop einstellung zeige telegram.an` shows `ja`. Then `coop melden "Coop Deck is set up."` should answer that it went to Telegram; ask the person whether it arrived.

**Phone access.**
- The access listens only on this computer. Setting up the HTTPS forwarder (for example `tailscale serve` pointing to `http://127.0.0.1:<port>`) is a change to the person's network: do it only with consent, following the forwarder's own documentation. `coop einstellung zeige mobil.port` gives the port.
- `coop einstellung setze mobil.an ja mobil.adresse "https://<address the phone reaches>"`. Sensitive: the person clicks “Apply” in the Inbox.
- The address for the phone contains a key. Do not fetch or print it. The person copies it in “Settings” → “Phone and tablet” → “Copy address”, opens it on the phone and adds it to the home screen.
- Check: `coop einstellung zeige mobil.an` shows `ja` after the click; the person confirms the page opens on the phone.

**Design systems.**
- `coop einstellung setze designOrdner '["<folder>"]'`. Sensitive: click “Apply”.
- Check: `coop design liste` lists the systems in the folder.

**Helper model.**
- A local model: `coop einstellung setze helfer.lokal.url http://127.0.0.1:<port>/v1 helfer.lokal.modell "<model>" helfer.an ja`. An address that is a name (not numbers) or outside the own network, and every gateway setting, is sensitive: click “Apply”. A gateway key is a secret: the person types it in “Settings” → “Helper model for tables of contents”.
- Check: `coop einstellung probe helfer` prints a sentence from the model.

### Step 8. Further computers

For each computer the person named. Call it `<target>` (an SSH target such as `user@host` or an alias from `~/.ssh/config`) and `<name>` (the name in the deck).

1. **The deck there.** Either the person runs the same setup there (paste the same prompt into a CLI on that machine), or, with consent, you run steps 1 to 4 there over SSH. On a Mac, setting up the service over SSH can fail when nobody is logged in at the screen; then it waits, because the deck here starts the core there when it connects. On Linux note the folder of the source there: the deck here needs it (`--deck`).
2. **SSH without a password prompt.**
   - Check first: `ssh -o BatchMode=yes <target> true`. Exit code 0: done.
   - No key yet (`ls ~/.ssh/*.pub` is empty): with consent, `ssh-keygen -t ed25519`; whether to set a passphrase is the person's choice, and they type it. On macOS a passphrase can go into the keychain: `ssh-add --apple-use-keychain ~/.ssh/id_ed25519`.
   - Copy the key: the person runs `ssh-copy-id <target>` in their own terminal and types the password there once.
   - Host key unknown (“Host key verification failed”): the person runs `ssh <target>` once, compares the fingerprint and confirms. Do not turn off host key checking.
   - On a Mac as target, “Remote Login” must be on (System Settings → General → Sharing); on Linux an SSH server must run. The person switches that on.
   - Check again: `ssh -o BatchMode=yes <target> true` exits with 0.
3. **List it in the deck.** On macOS there the deck is found by itself; on Linux there give the folder:
   ```bash
   "<STATE>/bin/coop" rechner neu <target> --name <name>
   "<STATE>/bin/coop" rechner neu <target> --name <name> --deck "<source folder there>"   # Linux there
   ```
   Expect: `Listed as <name>` and a test with ✓ for SSH, the deck there, tmux and the CLIs there, and `Everything is there.` A ✗ names what is missing: fix it, then `coop rechner test <name>`.
4. **Connect.** `coop rechner verbinden <name>`. Expect: `connected to the core there`. Then `coop rechner projekte <name>` lists the projects there. If there are none yet, add one: `coop rechner projekt <name> '~/<path there>'` (quote it, so the shell here does not expand `~`).
5. **The other direction**, if wanted: the same on the other computer, with this computer as target (this one then needs SSH access from there, and on a Mac “Remote Login”).
6. **Home of shared projects.** For each project that lies on both computers, the person decides which one is its home. This takes a click in the window on both computers, and you cannot shorten it. Tell the person: right-click the project in the sidebar → “Set home …”, choose, and then accept with “Accept” in the Inbox on the other computer. Alternatively you start it from the project folder with `coop projekt heimat hier` (or `coop projekt heimat <name>`); then the person confirms in the Inbox here and there. Moving the home away only works while no session of that project runs here.
   - Check: `cd "<project>" && "<STATE>/bin/coop" projekt heimat` names the home.

### Step 9. What the person still does in the window

Collect every open click in one message, in the person's language, with the exact place:

- “Apply” in the Inbox for each sensitive setting you set (list them by key).
- Telegram token and chat ID, if not done yet.
- The microphone permission at the first dictation; on macOS, Input Monitoring if a remote control is used.
- The home of shared projects, on both computers.

Check afterwards with `coop einstellung zeige <key>` for each sensitive key.

## Phase 4: report

End with a short report in the person's language:

- **What runs**: the app and where it lives; the core as a service (or not); the version (`coop kern status`); project folders and how many projects the deck found; which optional parts work and how you checked them; which computers are connected.
- **What is open**: everything that still waits for the person (clicks, secrets, permissions), and anything that failed, with the reason.
- **How to start**: macOS: the Dock or `open -a "Coop Deck"`; Linux: the menu entry or the AppImage. The core is already running if the service is set up.
- **Where to read on**: the guide in the deck under “Guide” at the top right (first chapter “Setup”), or `docs/anleitung/en/README.md` in the source.
- **Tidying up**: the source folder appears in the deck as project “coop-deck”; right-click → “Remove from list …” removes it from the list without deleting anything.
- **Updating later**: `git pull`, `npm ci`, `npm run app` (Linux: `npm run app:linux` and `npm run build`), replace the app in the same place; the window offers to restart an older core.

When something goes wrong later: `coop kern status`, `STATE/kern.log`, `STATE/fenster.log`, `coop hilfe`.
