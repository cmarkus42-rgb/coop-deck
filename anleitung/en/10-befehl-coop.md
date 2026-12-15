# The coop command

A session operates the deck with `coop`. The command is on the path in every session of the deck; the briefing explains it. You rarely need it yourself, but it helps to know what a session can do with it. `coop hilfe` shows the same list in the terminal.

```
{{befehle}}
```

## The most important ones day to day

| Command | What happens on your side |
|---|---|
| `coop zeigen` | A tab opens on the right and jumps to the place named. With a file of the project the file browser opens, `--ref 12` jumps to the line. |
| `coop hinweis` | A band appears above the view; the note is in the inbox. |
| `coop frage` | A question with options is in the inbox. With `--warten` the session waits for your answer. |
| `coop bild` | The session sees a view as a picture before showing it to you. |
| `coop melden` | A message via Telegram or as a notification on the machine. |
| `coop anfordern` | A request for photos or audio on the phone. |
| `coop roadmap` | The roadmap is read and updated. |
| `coop sitzung thema` | The tab of the session gets a name. |
| `coop uebergabe` | State and open points are recorded for the next session. |
| `coop einstellung` | The session reads or changes a setting. You then see a note, for sensitive ones a question. |

## Settings from a session

You can tell a session “enter the local model as helper model” instead of typing the values into **{{ui.einstellungen}}** yourself. It uses `coop einstellung` for that (or the MCP tool `coop_einstellung`):

```
coop einstellung liste
coop einstellung zeige helfer.lokal.url
coop einstellung setze helfer.lokal.url http://127.0.0.1:8000/v1 helfer.lokal.modell mein-modell helfer.an ja
coop einstellung probe helfer
```

Every setting has a key in dot notation; `liste` names all of them with value and description, `--json` the same in machine-readable form. They are the ones you find under **{{ui.einstellungen}}**, plus the details from **{{ui.pj.titel}}** that are stored in `.coop/project.json` (`projekt.name`, `projekt.lizenz` …); those apply to the session’s project. The name of this computer is `rechner.name`; the other computers themselves are added with `coop rechner`, not here. Settings are changed through the same functions as in the dialog: a new theme switches at once, the phone access moves to the new port. An open settings dialog reloads so that its next save does not undo anything.

- **Checked:** yes/no, numbers with a range, addresses, paths and choices are checked. If one pair is wrong, the whole call changes nothing. For an unknown key the deck names the closest ones.
- **Visible:** every change by a session then appears as a note in the **{{ui.eingang}}**, with session, key, old and new value.
- **Secret:** tokens and keys are never shown, not even to a session, only “set” or “empty”. It may set them.
- **Sensitive:** whatever gives a session more permissions, sends data off the computer or would let a program start outside a CLI’s sandbox takes effect only after your click. That is `ohneRueckfragen` when switched on, everything about Telegram and the phone access (switching off is not), address, model and key of the gateway, an address for the local model that is a name or lies outside your network (only numeric addresses and `localhost` count as your own network), any change to the local model while a key is stored for it or a gateway is configured, switching the helper model on while a gateway or a model outside your network is configured, the collection folder of the design systems, the programs for Piper and the remote, `projekt.veroeffentlichung` set to `privat` and `projekt.grundregel` switched off. The inbox then shows a question with session, key, old and new value; only **{{einst.frage.ja}}** applies it. It can only be confirmed in the deck window, not from the phone, not from a session and not from another computer that operates this deck. If a call contains a sensitive setting, the whole call waits. If the deck restarts before you answer, the change lapses.

A session can write files with its shell just as you can, including the settings file in Application Support. The confirmation therefore does not stop a malicious process; it makes sure that nothing sensitive happens through `coop` and MCP without you, and nothing silently.

## The core

The core also runs without a window (see [First steps](01-start.md)). `coop kern status` tells whether it is running, with the machine's name and ID, port, build and whether a window is connected. `coop kern start` starts it, `coop kern stop` stops it; sessions keep running in tmux, and so do services, which the next core takes over.

`coop kern dienst ein` sets the core up as a service at login: on macOS as a LaunchAgent (`~/Library/LaunchAgents/dev.coopdeck.kern.plist`), on Linux as a systemd user unit (`~/.config/systemd/user/coop-deck-kern.service`). It then starts at login and again after a crash, not after `coop kern stop`. The command records the search path at setup so the core finds the CLIs; set it up from a terminal in which they are found. If the CLIs move later, set it up again. `coop kern dienst aus` removes it, `--trocken` only shows what would happen. As a service, a core waits while another one is running and takes over when that one ends.

`coop rechner liste | neu <ssh-target> | aendern <name> | test <name> | verbinden <name> [--kern-neu] | trennen <name> | entfernen <name> | projekt <name> <path>` connects other computers over SSH (see [Several computers](12-mehrere-rechner.md)). The command talks to the core with the window's key, not with the sessions' token.

On Linux without a window the core runs with a plain Node (20 or later), without Electron, from source: `npm ci && npm run build`, then `node dist/kern/coop-deck-kern.js`, or `node dist/cli/coop.js kern dienst ein`. It needs tmux in any case.

## The same words in both languages

Commands, field names and status values are the same in the German and the English interface (`coop zeigen`, `in-arbeit`). That way a project can be opened in both languages.

## MCP

The same functions exist as an MCP server (`coop mcp`). The deck hands it to Claude Code, Codex and opencode at start without touching their configuration.
