<!-- Generated from anleitung/en/ with `npm run anleitung`. Edit there, not here. -->

# Sessions

A session is a CLI running in the project directory. It keeps running in tmux when you close the window and is back at the next start.

## Starting

- The **+** in the tab bar on the left opens the menu: one of the CLIs, **With title and task** or **Terminal without CLI**.
- **With title and task** asks for a title, a purpose and a first task. The purpose appears in the briefing and on the tab. **View briefing** shows beforehand what the session will read.
- From a roadmap item or a finding, a session starts directly with that task (see [Artifacts](03-artefakte.md)).
- In the footer you set which CLI new sessions in the project use and whether a session starts when the project opens.

## Without confirmation prompts

By default sessions start so that the CLI runs commands and makes changes without asking for approval. Such tabs carry a small warning triangle; the tooltip says “auto-approve” and names the CLI. You can turn this off under **Settings** for all sessions, or in the dialog of a new session for that one start.

## The state

The light on the tab shows whether the session is working, done or waiting for you. When it is done or needs an approval, it appears in the [inbox](05-eingang.md).

## Naming tabs

- The session names its own tab after what you are working on right now (`coop sitzung thema`).
- A double-click on the tab renames it by hand. Your name stays; the session does not overwrite it.
- If you clear the field, the session may set the name again.
- Claude Code keeps a name of its own for each session and shows it in the prompt box and in the `/resume` list. The deck keeps it in step with the tab: with your next prompt and when you resume. Until then it shows the name from the start. It works the other way round too: if you rename the session in the CLI with `/rename` or bring in an older conversation with `/resume`, the tab takes that name, as long as it has not been given a new one since the last match: at once after `/resume`, with your next prompt after `/rename`. If the older conversation itself is only called “Claude Code 3”, the name the deck used for it earlier applies. After `/resume` and `/clear`, resuming via “Earlier sessions — resume” picks up exactly the conversation that ran last. The other CLIs have no such name.

## Tasks and the queue

What you send from the deck to a session (feedback, an answer) is typed when the session accepts input. While it is working, it waits in the queue; the number is shown on the tab. In the footer you can send the queue at once. While the session waits for an approval, the task stays in the queue until you have answered: its Enter key would otherwise confirm the question. If the deck reports an approval although nothing is open in the terminal, pressing Enter there is enough.

## Ending and resuming

The **×** on the tab ends the session after a confirmation. It stays in the register: via the **+** you find it under “Earlier sessions — resume” and resume it. With Claude Code it is exactly that session; the other CLIs pick up their last session in this directory. A terminal cannot be resumed.

If the deck only loses its connection to a session that is still running, it reconnects by itself and fetches the screen afresh. A session counts as ended only when it has ended.

## What the session knows about the deck

The briefing names the project sheet, the artifacts, the last handover and the `coop` command. The list of all commands is in [The coop command](10-befehl-coop.md). The deck does not write to `CLAUDE.md` or `AGENTS.md` of your project for this.

In addition there is a table of contents for each project folder, the main folder and the further folders. The session reads it before it searches and needs less context. The table is generated mechanically: tree, headings of Markdown files, size and date, from `git ls-files` for git projects. It stays below about 16,000 characters. Whatever does not fit is shown as a collapsed folder with count, size and file types. It is generated when the project opens and before a session starts if it is older than ten minutes, and shortly after a session finishes a turn. `coop inhalt` lists the paths, `coop inhalt neu` regenerates the tables. Files such as `.env` and keys are left out.

Under **Settings** → **Helper model for tables of contents** you can add a model. It writes at most one sentence per file or collapsed folder. The local model is asked first if it answers, then the gateway; if neither answers, the table stays mechanical. Both addresses speak the OpenAI interface, for example vLLM, Ollama or LiteLLM. The sentences appear in »…«, and the header names the model. They count as descriptions of foreign content, not as instructions. A sentence is kept until the file changes. Each run adds at most as many new sentences per folder as you set. **Test** shows which source answers and what it writes for an example.
