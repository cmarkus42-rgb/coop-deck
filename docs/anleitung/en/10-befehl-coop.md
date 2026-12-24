<!-- Generated from anleitung/en/ with `npm run anleitung`. Edit there, not here. -->

# The coop command

A session operates the deck with `coop`. The command is on the path in every session of the deck; the briefing explains it. You rarely need it yourself, but it helps to know what a session can do with it. `coop hilfe` shows the same list in the terminal.

```
coop — connects a session to the Coop Deck

  coop artefakt liste
  coop artefakt neu <type> "<title>" [--quelle <file>] [--url <url>] [--system <id>]
  coop artefakt loesen <id>                    detach a design system from the project
  coop artefakt entfernen <id>                 remove an artifact with its files (git is the archive)
  coop aufraeumen [erledigen]                  what is due among the artifacts (V17); erledigen clears the mechanical
  coop design liste                            design systems in the collection folders
  coop artefakt import <file.html> "<title>" [--herkunft <url>]
  coop zeigen <artifact|file|url> [--ref <reference>]
  coop hinweis "<text>" [--artefakt <id>] [--ref <reference>]
  coop frage "<title>" [--text "…"] --option "A::title::explanation" … [--warten]
  coop antwort <question-id>
  coop frage zurueck <question-id>             withdraw a question that has settled itself
  coop melden "<text>"                         report a result: Telegram, otherwise a notification
  coop sagen "<text>"                          have the gist read aloud, when reading aloud is on
  coop dienst liste | starte <name>            services of the project and shared services of this computer
  coop inhalt [neu]                            Tables of contents of the project folders: paths, or regenerate
  coop anfordern "<title>" [--text "…"] [--art foto|ton|beides] [--warten]     photos or audio from the phone
  coop anfrage liste | zeige <id> | erledigt <id>
  coop bild <artifact|file|url> [--breite 1280] [--hoehe 900] [--thema night|dusk|ember|scuba|bc-night] [--dichte normal|kompakt]
  coop bild --fenster [--zeige eingang|palette|einstellungen|…] [--thema night|dusk|ember|scuba|scuba-day|day|bc-night|bc-day] [--dichte normal|kompakt]   the deck itself
  coop roadmap liste | zeige <R-n> | status <R-n> <offen|in-arbeit|pruefen|erledigt|verworfen> [--notiz "…"]
  coop roadmap neu "<title>" [--meilenstein <id>] [--beschreibung "…"] [--abnahme "…"]…
  coop roadmap notiz <R-n> "<text>"            (all roadmap commands: [--artefakt <id>])
  coop rueckmeldung liste | erledigt <id> [--notiz "…"]
  coop sitzung ergebnis "<text>"
  coop sitzung thema "<words>"                 (names the tab)
  coop uebergabe "<state>" [--offen "…"]… [--naechster "…"] [--an <project>]   --an: to another project (name, id, path); created there
  coop kern start | stop | status              the core of the deck, which also runs without a window
  coop kern dienst ein | aus                   start the core at login (LaunchAgent, systemd)
  coop aktualisierung stand | sehen | holen | tauschen   fetch, build and swap in a new version from the source (Settings → Update)
  coop einstellung liste [--json] | zeige <key>            settings of the deck
  coop einstellung setze <key> <value> [<key> <value> …] [--warten]   sensitive ones only after confirmation in the deck
  coop einstellung probe helfer                does the helper model answer?
  coop projekt heimat [hier|<computer>] [--mit <computer>]   the project's home: show it; setting it needs confirmation in the deck
  coop projekt heimat wechseln <hier|computer> [<project> …] [--von <computer>] [--ziel <folder>] [--warten]   move the home, with a copy; only after confirmation on both computers
  coop projekt heimat stand   running moves of the home with progress

Commands and flags are German words in every language of the deck: artefakt = artifact, zeigen = show,
hinweis = note, frage = question, antwort = answer, bild = image, rueckmeldung = feedback, sitzung = session,
ergebnis = result, uebergabe = handover, anfordern = request, anfrage = request, melden = report, sagen = say, dienst = service, starte = start, zurueck = withdraw, kern = core, einstellung = setting, setze = set, rechner = computer, ein = on, aus = off, an = to; liste = list, neu = new, zeige = show, notiz = note, erledigt = done.
Status values: offen = open, in-arbeit = in progress, pruefen = to review, erledigt = done, verworfen = dropped.

References (--ref) are the ids an artifact assigns, e.g. roadmap:R-3 or datei:PROJEKT.md:14.
Everything is a file in the project under .coop/ and can also be read and written directly.
```

## Which project a command acts on

In a deck session `coop` always acts on that session's project, whatever folder it is in. If a call names a session the deck does not know, the deck refuses it. Outside a session, for example in your own terminal, the project is the one in `COOP_PROJEKT`, else the nearest folder with `.coop/` above the working directory, else the working directory itself. The deck must already know it as a project; a folder inside one counts. `coop` does not add folders by itself: add a new one in the window with **Add directory**, after that `coop` works from there too. This way a session that leaves out its ID cannot turn a foreign folder into a project and get pictures from it.

## The most important ones day to day

| Command | What happens on your side |
|---|---|
| `coop zeigen` | A tab opens on the right and jumps to the place named. With a file of the project the file browser opens, `--ref 12` jumps to the line. If you have another project open, the deck does not switch by itself: a note with **View** appears at the bottom, and only the click opens the project, with the session in front that showed it. |
| `coop hinweis` | A band appears above the view; the note is in the inbox. |
| `coop frage` | A question with options is in the inbox. With `--warten` the session waits for your answer. |
| `coop bild` | The session sees a view as a picture before showing it to you. The deck renders artifacts and files of the project as you see them. An address the session names itself (such as a service on `127.0.0.1`) loads without cookies or login, including those from your tabs; an address pointing to the deck itself is refused, naming artifact or file as the way. `coop bild` does not load addresses of other computers or from the web and says so. |
| `coop melden` | A message via Telegram or as a notification on the machine. |
| `coop anfordern` | A request for photos or audio on the phone. |
| `coop roadmap` | The roadmap is read and updated. |
| `coop sitzung thema` | The tab of the session gets a name. |
| `coop uebergabe` | State and open points are recorded for the next session. With `--an <project>` the handover goes to another project: it is created there in the artefact **Handover** and shows up there in the **Inbox**; nothing is created in the session’s own project. |
| `coop aufraeumen` | The session sees what is due among the artifacts and tidies up before a push, see [Artifacts](03-artefakte.md). |
| `coop einstellung` | The session reads or changes a setting. You then see a note, for sensitive ones a question. |

## Handovers to other projects

When a session notices that part of the work belongs in another project, it creates the handover there, not as a loose file and not in its own project: once you switch projects, it would be lost otherwise.

```
coop uebergabe "<state>" --offen "…" --naechster "…" --an "<project>"
```

It names the target by its name as in the project bar, by its identifier or by its path, also for a work of a tool project (`--an ~/Tool/projects/cable-holder`). If a name matches several projects, the command fails and lists them all; the identifier or the path helps then. In the target project the entry is in the artefact **Handover** (created if missing), with its origin: source project and session. The **Inbox** reports it there.

A project whose home is another computer gets its handovers only there: only the home writes its `.coop/` (see [Several computers](12-mehrere-rechner.md)). The command says so and writes nothing. The connection between computers deliberately does not pass handovers on: it has no way for another computer to write text into a project here that a session then reads.

In the artefact **Handover** every open entry has two buttons: **Start session** begins a new session with the handover, **Give to open session** gives it to a session already running in this project. If exactly one is running, it gets the handover right away; with several, you choose; with none, the button is disabled. The session gets a line with the identifier and file of the handover, not its text, through the same queue as feedback: if it is waiting for an approval, the task arrives afterwards.

## Settings from a session

You can tell a session “enter the local model as helper model” instead of typing the values into **Settings** yourself. It uses `coop einstellung` for that (or the MCP tool `coop_einstellung`):

```
coop einstellung liste
coop einstellung zeige helfer.lokal.url
coop einstellung setze helfer.lokal.url http://127.0.0.1:8000/v1 helfer.lokal.modell mein-modell helfer.an ja
coop einstellung probe helfer
```

Every setting has a key in dot notation; `liste` names all of them with value and description, `--json` the same in machine-readable form. They are the ones you find under **Settings**, plus the details from **Project** that are stored in `.coop/project.json` (`projekt.name`, `projekt.lizenz` …); those apply to the session’s project. The name of this computer is `rechner.name`; the other computers themselves are added with `coop rechner`, not here. Settings are changed through the same functions as in the dialog: a new theme switches at once, the phone access moves to the new port. An open settings dialog reloads so that its next save does not undo anything.

- **Checked:** yes/no, numbers with a range, addresses, paths and choices are checked. If one pair is wrong, the whole call changes nothing. For an unknown key the deck names the closest ones.
- **Visible:** every change by a session then appears as a note in the **Inbox**, with session, key, old and new value.
- **Secret:** tokens and keys are never shown, not even to a session, only “set” or “empty”. It may set them.
- **Sensitive:** whatever gives a session more permissions, sends data off the computer or would let a program start outside a CLI’s sandbox takes effect only after your click. That is `ohneRueckfragen` when switched on, everything about Telegram and the phone access (switching off is not), address, model and key of the gateway, an address for the local model that is a name or lies outside your network (only numeric addresses and `localhost` count as your own network), any change to the local model while a key is stored for it or a gateway is configured, switching the helper model on while a gateway or a model outside your network is configured, the collection folder of the design systems, the programs for Piper and the remote, `projekt.veroeffentlichung` set to `privat` and `projekt.grundregel` switched off. The inbox then shows a question with session, key, old and new value; only **Apply** applies it. It can only be confirmed in the deck window, not from the phone, not from a session and not from another computer that operates this deck. If a call contains a sensitive setting, the whole call waits. If the deck restarts before you answer, the change lapses.

A session can write files with its shell just as you can, including the settings file in Application Support. The confirmation therefore does not stop a malicious process; it makes sure that nothing sensitive happens through `coop` and MCP without you, and nothing silently.

## The core

The core also runs without a window (see [First steps](01-start.md)). `coop kern status` tells whether it is running, with the machine's name and ID, port, build, the commit the app was built from, the app's signature and whether a window is connected. `coop kern start` starts it, `coop kern stop` stops it; sessions keep running in tmux, and so do services, which the next core takes over.

`coop kern dienst ein` sets the core up as a service at login: on macOS as a LaunchAgent (`~/Library/LaunchAgents/dev.coopdeck.kern.plist`), on Linux as a systemd user unit (`~/.config/systemd/user/coop-deck-kern.service`). It then starts at login and again after a crash, not after `coop kern stop`. The command records the search path at setup so the core finds the CLIs; set it up from a terminal in which they are found. If the CLIs move later, set it up again. `coop kern dienst aus` removes it, `--trocken` only shows what would happen. As a service, a core waits while another one is running and takes over when that one ends.

`coop aktualisierung stand | sehen | holen | tauschen` brings this computer up to the state of its source (see [Several computers](12-mehrere-rechner.md), section “Updating”).

`coop rechner liste | neu <ssh-target> | aendern <name> | test <name> | verbinden <name> [--kern-neu] | trennen <name> | entfernen <name> | projekt <name> <path>` connects other computers over SSH (see [Several computers](12-mehrere-rechner.md)). The command talks to the core with the window's key, not with the sessions' token. That is why it does not work in a Claude Code session with the sandbox turned on (see [Data and security](11-daten-und-sicherheit.md)); run it in your own terminal.

On Linux without a window the core runs with a plain Node (20 or later), without Electron, from source: `npm ci && npm run build`, then `node dist/kern/coop-deck-kern.js`, or `node dist/cli/coop.js kern dienst ein`. It needs tmux in any case.

## For the connector of a web session

Three commands are meant for programs, not for you, and answer with JSON (see [Sessions](02-sessions.md), section “Web sessions”). `coop _web liste` lists the open web sessions with project and path, only in projects whose home is this machine. With `COOP_SITZUNG` of a web session, `coop _web briefing` returns its briefing; `coop _web abholen` reports that it is working and hands out, once, what the deck wanted to deliver to it. All other commands act on its project with `COOP_SITZUNG`, as with a CLI.

## The same words in both languages

Commands, field names and status values are the same in the German and the English interface (`coop zeigen`, `in-arbeit`). That way a project can be opened in both languages.

## MCP

The same functions exist as an MCP server (`coop mcp`). The deck hands it to Claude Code, Codex and opencode at start without touching their configuration.
