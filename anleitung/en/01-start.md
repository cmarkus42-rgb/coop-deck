# First steps

Coop Deck is a workspace for working with coding CLIs. On the left the session runs in a terminal; on the right is what you are talking about: the roadmap, the project sheet, a document or the running page. In between there is a channel in both directions: the session shows you something and asks, you mark and answer.

## Open a project

A project is a directory on your machine. The deck opens it in place and copies nothing.

1. Click **{{ui.verzeichnisHinzufuegen}}** at the bottom left and choose the folder. The dialog shows hidden folders too.
2. Or list the folders that contain your projects under **{{ui.einstellungen}}** → **{{ui.einst.b.ordner}}**. The deck looks there for directories with code or an instruction file.
3. For something new, **{{ui.neuesProjekt}}** creates a folder from a template, with a project sheet and a roadmap.

The project gets a folder `.coop/`. Everything the deck keeps about the project lives there as readable files.

## Name, details and further folders

A project is an entity of its own, not just its folder. **{{ui.pj.knopf}}** in the footer opens its details:

- **{{ui.pj.name}}** is the name in the bar and in the briefing. It does not depend on the folder; left empty, the folder name applies.
- **{{ui.pj.kennung}}** is stored in `.coop/project.json` and travels with the folder. If you rename the main folder or move it within the project folders from the settings, the deck finds it again under the same identifier, with artifacts, sessions and settings. If it ends up elsewhere, add it with **{{ui.verzeichnisHinzufuegen}}**; the identifier still counts.
- The identifier is written to the file once you open the project and it has a `.coop/` folder. A project the deck has never opened counts as a new one after a move.
- A copy of the folder starts out with the same identifier. As long as the original is still there, it becomes a project of its own and gets its own identifier as soon as the deck writes into it.
- Confirmed services belong to a path: after a move the deck asks once again.
- Only a project whose identifier the deck wrote itself, and whose old folder is gone, is moved. A foreign folder carrying the same identifier does not take over an existing project. After a move, sessions only get the further folders again once you have saved **{{ui.pj.knopf}}**.

Under **{{ui.pj.angaben}}** you set **{{ui.pj.stand}}** ({{ui.pj.stand.privat}}, {{ui.pj.stand.vorbereitet}}, {{ui.pj.stand.veroeffentlicht}}), **{{ui.pj.lizenz}}** and **{{ui.pj.ort}}**. They live in `.coop/project.json` and travel with the project. Every session reads them in the briefing. The project sheet shows them above the requirements, together with the rules that follow from them. If the project is not private, a basic rule is added: nothing personal and nothing machine-specific in the project. You can switch it off. Write your own meta requirements as requirements in the project sheet.

**{{ui.pj.weitere}}** are folders next to the main folder, such as documents or a neighbouring project, each with a role ({{ui.pj.rolle.lesen}} or {{ui.pj.rolle.schreiben}}) and one sentence on what it is for. The briefing lists them. Claude Code gets access to them at start, Codex to those marked {{ui.pj.rolle.schreiben}}. The paths belong to this machine: they are stored with the deck's data, not in the project. A folder that is currently missing is marked as such.

## Window and core

The deck has two parts: the window and the core. The core holds projects, sessions, inbox, services, Telegram and the phone access. The window starts it if none is running and connects to it. When you close the window, the core keeps running: sessions keep working, `coop frage`, `coop hinweis` and `coop melden` arrive, services keep running. The next time you open the window, everything is there again. If the core crashes, the open window starts it again; the sessions keep running in tmux anyway.

Without a window, what only a window can do is missing: images for `coop bild` and the system theme. Notifications are then shown by the system itself (on Linux with `notify-send`). Stopping, starting and setting it up as a service: see [The coop command](10-befehl-coop.md), section “The core”.

If after an update the running core is still the old one, the window restarts it without asking and then says briefly from which build to which. Sessions keep running in tmux, and so do services the core started: the new core takes them over and can stop and restart them. Only a core up to 0.0.5 still ends its services on restart; the notice names them. If the running core is newer than the window (an older app was opened), it stays, and the window only says so.

## The self-built app and macOS permissions

`npm run app` signs the app ad hoc. To macOS every rebuild is then a new program, and it forgets what you allowed the app: Local Network, Microphone, Notifications. The core runs as the same program (the app, started as Node), so the app's permissions apply to it as well. If Local Network is missing after a rebuild, the core can no longer reach other computers over SSH (“Operation timed out”) until you allow it again in System Settings under Privacy & Security.

The remedy is a fixed code signing identity on this computer. Create it once:

1. Open Keychain Access (via Spotlight), then in the menu **Keychain Access → Certificate Assistant → Create a Certificate…**
2. Choose a name, for example “Coop Deck Signing”. Identity type: self-signed root. Certificate type: **Code Signing**. Create; it goes into the “login” keychain.
3. Check: `security find-identity -v -p codesigning` must show the name. If it does not, open the certificate in Keychain Access, under **Trust** set **Code Signing** to “Always Trust”, and check again.

You set it like the output folder: `COOP_DECK_SIGNATUR="Coop Deck Signing" npm run app` uses it for one run; to keep it, write the name (or the fingerprint from the list above) into the first line of a file `signatur.lokal` in the project, which stays out of the repository. The environment variable takes precedence over the file. On the first signing the keychain asks whether `codesign` may use the key; “Always Allow” spares you the question on every build. After the build the script checks with `codesign` that the app really carries this identity. If it does not, for instance because a build over SSH was not allowed to use the key, it stops and moves the output aside as `mac-arm64.unsigniert` (if `codesign` itself fails, as `mac-arm64.abgebrochen`), so nobody puts it in place of the running app. Then build once at the computer itself and answer the question with “Always Allow”.

Before building, the script checks whether the keychain holding the identity is open. A locked keychain stops the build at once and names the command to unlock it, instead of failing minutes later at the signing step. If the identity lives in a keychain of its own made only for this signature and that keychain has an empty password, the script unlocks it itself; this way a computer that updates itself keeps building after a restart. It never tries a password on the login keychain.

With an identity, the build signs the app with it, including its helpers and frameworks. macOS then recognises the app by bundle ID and certificate instead of by a checksum of its contents, and permissions survive rebuilds. The first app built this way asks once more. If the build cannot find the identity you set, it stops with a message instead of carrying on ad hoc: otherwise the permissions would be lost again without notice. Without the setting it builds ad hoc as before. Nothing is notarised, and the hardened runtime stays off; a self-signed certificate is trusted on this computer only, not on other Macs.

The deck tells you itself how the running app is signed. If it is only signed ad hoc, **{{ui.einstellungen}}** → **{{ui.einst.b.rechner}}** shows a note at the top that permissions are lost with every rebuild. Signed with a fixed identity, on Linux or when started from source (`npm start`), the note does not appear. `coop kern status` names the signature in the line `Signature`: fixed, ad hoc or unknown. `coop rechner test <name>` names that of the deck on another Mac; an older deck there says nothing about it, and the line then reads “unknown”. By hand: `codesign -d -r- "/Applications/Coop Deck.app"` shows only a checksum for ad hoc (`designated => cdhash H"…"`), and bundle ID and certificate for a fixed signature (`designated => identifier "dev.coopdeck.app" and certificate leaf = H"…"`).

## The first session

1. Choose the project in the bar on the left.
2. Start a session with one of the CLIs. The deck finds Claude Code, Codex, opencode and pi if they are on your path.
3. At start the session receives a briefing: the project sheet, the artifacts of the project and the `coop` command it uses to operate the deck.

More in [Sessions](02-sessions.md).

## The layout of the window

| Area | What is there |
|---|---|
| Header | View (**{{ui.sicht.links}}**, **{{ui.sicht.beide}}**, **{{ui.sicht.rechts}}**), **{{ui.eingang}}**, theme, **{{ui.diktat}}**, **{{ui.suchen}}**, **{{ui.hilfe}}**, **{{ui.einstellungen}}** |
| Bar on the left | Projects: those with running sessions on top, then **{{ui.leiste.favoriten}}**, below them all projects, collapsible |
| Left pane | Sessions of the project, one tab each |
| Right pane | Artifacts and pages, one per tab; can be detached into a window of its own and docked again (see [Artifacts](03-artefakte.md)) |
| Footer | **{{ui.pj.knopf}}** with name and identifier, path of the project, services, what starts on opening, the CLI for new sessions |

The header and the bar above the artifact show icons only; the name is in the tooltip. The arrow to the left of the icons (**{{ui.kopf.worteAn}}**) unfolds the labels and folds them again, separately for each bar, and the deck remembers it. If there is not enough width for the words, the icons stay until there is room again.

If the tabs of a pane do not fit, arrows appear next to them to scroll the row, together with a list of all tabs; for sessions it also shows their state. The mouse wheel over the tabs scrolls as well. The active tab always stays fully visible.

## Getting anywhere quickly

**{{ui.suchen}}** (⌘K) opens the command palette. It finds projects, sessions, artifacts, roadmap items, handovers and feedback across all projects and runs commands. It finds a handover by its state, open points and next step and opens it at the entry. It does not search what a session printed in the terminal: the deck does not record that, because it contains everything an agent has read. Switch the view with ⌘⌥1, ⌘⌥2 and ⌘⌥3. Outside macOS, Ctrl+Shift stands for ⌘ and Ctrl+Alt for ⌘⌥.

## Settings

**{{ui.einstellungen}}** (top right in the header) is divided into sections. The bar on the left lists them in two groups:

| Group | Section | Contains |
|---|---|---|
| {{ui.einst.g.deck}} | **{{ui.einst.b.allgemein}}** | Interface language, your name, name of this computer, sessions without confirmation prompts |
| | **{{ui.einst.b.darstellung}}** | Design and theme, colours and font size in the terminal, words next to the icons |
| | **{{ui.einst.b.ordner}}** | Folders in which the deck looks for projects and design systems |
| | **{{ui.einst.b.stimme}}** | Dictation, reading aloud, remote control, see [Dictation and reading aloud](08-diktat-und-vorlesen.md) |
| | **{{ui.einst.b.helfer}}** | A model for the tables of contents, see [Sessions](02-sessions.md) |
| {{ui.einst.g.verbindungen}} | **{{ui.einst.b.handy}}** | Access for the phone, see [Phone and tablet](06-handy-und-tablet.md) |
| | **{{ui.einst.b.telegram}}** | Messages via Telegram, see [Messages via Telegram](07-telegram.md) |
| | **{{ui.einst.b.rechner}}** | Other computers, see [Several computers](12-mehrere-rechner.md) |

Next to **{{ui.einst.b.stimme}}**, **{{ui.einst.b.helfer}}**, **{{ui.einst.b.handy}}**, **{{ui.einst.b.telegram}}** and **{{ui.einst.b.rechner}}** a lamp shows the state: green means {{ui.einst.l.bereit}}, an empty ring {{ui.einst.l.aus}}, a yellow triangle {{ui.einst.l.fehlt}}. So you see on opening where something is missing. The dialog opens with the section you chose last.

Checkboxes and choices take effect at once. What you type into a text field applies only with **{{ui.einst.uebernehmen}}** at the bottom of the dialog; **{{ui.einst.verwerfen}}** restores the saved state. While something is not applied, the section carries a small square in the bar. If you then switch sections or click beside the dialog, it asks instead of losing your input. The test buttons (voice, helper model, Telegram) apply what is in the fields first.

## Terminal font size

Set the font size of the terminals with the slider under **{{ui.einstellungen}}** → **{{ui.einst.b.darstellung}}** (8 to 28 px, default 13). With the cursor in a terminal, ⌘+ makes it larger and ⌘− smaller; ⌘0 restores the default. The size applies to all sessions and survives a restart. Outside the terminal the same shortcuts zoom the whole window as usual.

## Organising the project bar

- The star marks a project as a favourite.
- The button next to the star hides a project from the list; under “Hidden” you bring it back.
- Collapse the list of all projects at its heading. Projects with running sessions and favourites stay visible.

## Managing projects: right-click in the bar

Right-clicking a project in the bar opens its menu:

- **{{ui.pm.oeffnen}}** like a click on the row.
- **{{ui.pm.umbenennen}}** turns the name in the row into an input field, like a double click on a session tab. Enter applies, Esc cancels; empty means the folder name again. This works for a project that is not open, too. The name is stored where **{{ui.pj.knopf}}** stores it: in `.coop/project.json`.
- **{{ui.pm.einstellungen}}** opens the project if it is not open yet, then its details like **{{ui.pj.knopf}}** in the footer.
- **{{ui.leiste.favoritMerken}}** or **{{ui.leiste.favoritWeg}}**, **{{ui.pm.ausblenden}}** or **{{ui.pm.einblenden}}**: the same as the star and the button on the row. A favourite and a project with running sessions cannot be hidden.
- **Give project to … …** and **Bring project here from … …** move a project with its state to a connected computer; **{{ui.pm.heimat}}** shows where it is at home and leads to setting that. Both appear once another computer is added (see “Several computers”).
- **{{ui.pm.finder}}** shows the folder in the Finder, outside macOS in the file manager.
- **{{ui.pm.entfernen}}** takes the project off this computer's list after asking. No file is deleted, `.coop/` stays. The deck only forgets what it knows about the project on this computer: favourite, CLI, additional folders. Automatic search in the project folders does not bring it back, and `coop` from the folder does not add it again either. **{{ui.verzeichnisHinzufuegen}}** brings it back, with name, identifier and details from `.coop/project.json`. While sessions or services the deck started for the project are still running, it stays in the list, and the deck says what has to end first.

For a project of another computer, the menu shows what belongs to that computer (rename, project settings, show folder, remove) disabled, with its name next to it; change that in the deck there. Favourite and hide work and apply here (see “Several computers”).
