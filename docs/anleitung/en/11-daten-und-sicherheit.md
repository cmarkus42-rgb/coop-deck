<!-- Generated from anleitung/en/ with `npm run anleitung`. Edit there, not here. -->

# Data and security

## Where things live

| Place | Content |
|---|---|
| `<project>/.coop/` | Artifacts, feedback, notes, questions and deliveries of the project. Readable files, versionable with git. |
| Collection folders of design systems | The systems themselves, one folder each. Projects name only their id. |
| `~/Library/Application Support/coop-deck/` (Linux: `~/.local/share/coop-deck/`) | Runtime state: registers of projects and sessions, briefings, settings, the `coop` command, the tables of contents of the project folders (`inhalt/`), the paths of further folders and the log of interruptions (`protokolle/unterbrechungen.jsonl`: when a session needs a permission, ends a turn, asks a question or carries on; with the tool and the shortened command of a permission, without conversation content, readable only by you). |

The state folder also holds two files for the connection to the core, both readable only by your user: `verbindung.json` with port and token for the `coop` command, and `oberflaeche-zugang.json` with the key the window uses to operate the core. Sessions only get the token, and it only opens the `coop` command (including the MCP server): show, notes, questions, roadmap and the other commands. It does not open the deck's pages, their data or the file browser, neither for reading nor for writing. Those take a second key, the pages key. It is created anew at each start of the core, is not stored in any file and only reaches the window through the window's channel; the window adds it to the addresses of its views. So a session cannot write a project file through the deck, not even in another project.

The window's key is not in the sessions' environment, but a session running with your rights can read `oberflaeche-zugang.json`, like any other of your files, and pose as the window with it. Without a sandbox nothing prevents that: the same session can change your files directly anyway. For Claude Code, the deck gives every session a read ban on `oberflaeche-zugang.json` and `fern-zugang.json` (`permissions.deny`). Claude Code's Read tool always obeys it. Shell commands are only stopped when you have turned on Claude Code's sandbox (`sandbox.enabled` in your Claude Code settings); the deck does not turn it on itself. In such a session `coop rechner` does not work either, because it reads the same file; in your own terminal it works as always. Codex, opencode and pi get no such ban. Each core keeps a fixed random ID and a name in `rechner.json`; the ID never appears in a project. You set the machine's name in the settings under **Name of this machine (empty: the system hostname)** (without an entry the system hostname applies). It shows at the bottom right of the window, and other decks will later show the machine under this name. There are also `kern.sperre` (which core is running; a second one in the same folder exits), `dienst-prozesse.json` (which services the core started, with process number and start time, so that the next core takes them over; readable only by you) and `kern.log`, plus `fenster.log` with errors of the window (above 1 MB it becomes `fenster.log.1`). Which computer is home of which project is kept in `heimat.json`, also readable only by your user and never in the project. A move of the home keeps its state in `wechsel.json` and the listing of a running copy under `wechsel/`, likewise readable only by your user. A move carries the whole project, including files such as `.env`, except what `.coop/heimat-ausschluss.txt` lists; the copy only travels through the SSH connection.

The deck copies no projects and does not write to `CLAUDE.md` or `AGENTS.md`. It does not keep the output of sessions.

If a data file cannot be read at the moment, for example because it is only half synchronised, `coop` writes nothing to it and says so. If a project lives in a synchronised folder and two machines work on it at the same time, conflict copies can appear. The deck does not show them and does not merge them; that remains manual work.

## What leaves the machine

Nothing by itself. Artifacts load nothing from the network. You set up the exceptions yourself:

- **Telegram**: what a session reports goes to Telegram.
- **Phone**: the access listens on this machine only; only your forwarder takes it outside.
- **Helper model**: the model receives excerpts of files, up to 3000 characters per file, and for folders the names of their entries. A local model keeps them in your own network. A gateway may pass them on to a provider. The helper never reads files such as `.env` or keys.
- **Machines**: The deck connects to other computers you list over SSH (see below).
- The CLIs talk to their providers as they always do.

A session cannot set up these exceptions on its own with `coop einstellung`: whatever sends data off the computer applies only after your confirmation in the deck, see [The coop command](10-befehl-coop.md).

## Other computers over SSH

The list of computers with their SSH targets lives in the state folder (`fernrechner.json`), not in the project. The deck always runs `ssh` with `BatchMode`, so without a password prompt, and SSH identifies the other side by its host key. An SSH target that starts with `-` or contains spaces, control characters or special characters such as `;` is rejected; on the other side always the same fixed script runs, with only checked locations inserted.

Both cores keep listening on `127.0.0.1` only. Over SSH the deck reads identifier and key of the core there from its state folder and forwards its port with `ssh -L`, here not to a port but to a file (Unix socket) in `tunnel/` in the state folder that only your user can reach. Before the key goes through, both sides prove themselves with a check over a random value: the core there must show that it knows the key and carries the expected identifier, and it only answers someone who knows the key. The key appears in no command line and no log. The tunnel ends with the core here, even if it crashes.

What goes through the tunnel is not the window key there but a separate key for other computers (`fern-zugang.json`). With it you reach only a fixed list there: operate projects and sessions, terminal, artifacts, feedback, questions and inbox, and add an existing folder there as a project. Nothing comes into being there except the entry in the project list; the home folder and folders above it, the deck’s state folder and `~/.ssh` are excluded. Settings, Telegram, the phone access, the token for `coop` and the computers that deck connects itself can neither be read nor set that way. When a session there asks for a setting that only applies after confirmation, the inbox here does not show that question; it can only be confirmed in the deck window there. Calls go in one direction only: the other computer does not control this deck, and nothing it sends is typed into a session here. If both should operate each other, list each one on the other. Both cores reconcile the home of a project through a call of its own; another computer can neither pull it over nor push it away with it, because it only applies once someone here has agreed in the window as well. Whatever it claims shows up at most as a question in the inbox.

Pages of a project there (artifacts, files, roadmap, design system) are fetched by the core here through the same tunnel, under an address of their own per computer (`<name>.fern.localhost`, only on this computer). No file of them lies here. Each of these addresses has its own cookie; neither the cookie of this deck nor the one from there goes to the other or to a service. Foreign content from a project there runs as sealed off as local content.

## Content from a project counts as foreign

An opened repository can contain HTML you did not write. That is why there are trust levels:

- The views of the types belong to the deck and may use its interface.
- Free artifacts, project files and the HTML of variants run sandboxed and cannot reach the interface.
- Nothing a page sends is typed verbatim into a session. Pages only name what should happen; the deck composes the text itself.
- The access for the phone is a separate, narrower level with its own key.
- The file browser reads and writes only inside the project folder. It never serves `.git/` or files whose name suggests credentials; it only creates credential files empty and hands them to the system's text editor. That closes the way through the deck, not the session itself: whatever its CLI may read, it can read in the terminal. It typesets Markdown from the project without its HTML and shows SVG only as an image. The check looks at the name: a key in a file with a harmless name is shown.

## Sessions without confirmation prompts

By default sessions run commands without asking. That is convenient and means: what the session reads can move it to act. Open foreign repositories with prompts until you trust them (see [Sessions](02-sessions.md)).

## Start commands of services

A project can register a start command. The deck runs it only after you have confirmed exactly that version (see [Services](09-dienste.md)).
