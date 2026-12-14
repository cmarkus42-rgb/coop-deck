<!-- Generated from anleitung/en/ with `npm run anleitung`. Edit there, not here. -->

# Data and security

## Where things live

| Place | Content |
|---|---|
| `<project>/.coop/` | Artifacts, feedback, notes, questions and deliveries of the project. Readable files, versionable with git. |
| Collection folders of design systems | The systems themselves, one folder each. Projects name only their id. |
| `~/Library/Application Support/coop-deck/` (Linux: `~/.local/share/coop-deck/`) | Runtime state: registers of projects and sessions, briefings, settings, the `coop` command, the tables of contents of the project folders (`inhalt/`) and the paths of further folders. |

The deck copies no projects and does not write to `CLAUDE.md` or `AGENTS.md`. It does not keep the output of sessions.

If a data file cannot be read at the moment, for example because it is only half synchronised, `coop` writes nothing to it and says so. If a project lives in a synchronised folder and two machines work on it at the same time, conflict copies can appear. The deck does not show them and does not merge them; that remains manual work.

## What leaves the machine

Nothing by itself. Artifacts load nothing from the network. You set up the exceptions yourself:

- **Telegram**: what a session reports goes to Telegram.
- **Phone and tablet**: the access listens on this machine only; only your forwarder takes it outside.
- **Helper model for tables of contents**: the model receives excerpts of files, up to 3000 characters per file, and for folders the names of their entries. A local model keeps them in your own network. A gateway may pass them on to a provider. The helper never reads files such as `.env` or keys.
- The CLIs talk to their providers as they always do.

## Content from a project counts as foreign

An opened repository can contain HTML you did not write. That is why there are trust levels:

- The views of the types belong to the deck and may use its interface.
- Free artifacts, project files and the HTML of variants run sandboxed and cannot reach the interface.
- Nothing a page sends is typed verbatim into a session. Pages only name what should happen; the deck composes the text itself.
- The access for the phone is a separate, narrower level with its own key.
- The file browser reads and writes only inside the project folder. It never serves `.git/` or files whose name suggests credentials; it typesets Markdown from the project without its HTML and shows SVG only as an image. The check looks at the name: a key in a file with a harmless name is shown.

## Sessions without confirmation prompts

By default sessions run commands without asking. That is convenient and means: what the session reads can move it to act. Open foreign repositories with prompts until you trust them (see [Sessions](02-sessions.md)).

## Start commands of services

A project can register a start command. The deck runs it only after you have confirmed exactly that version (see [Services](09-dienste.md)).
