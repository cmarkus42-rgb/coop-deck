# Several computers

A deck can connect other computers (macOS or Linux) over SSH. It then keeps a connection to the core of each listed computer. You operate projects and sessions there in this window almost like your own: project bar, sessions, artifacts, feedback, questions and inbox.

## Requirements

- **SSH with a key.** `ssh <target>` must work without a password prompt, for example with `ssh-copy-id` or a key in ssh-agent. The deck never asks for a password. Confirm the host key of the other computer once by hand with `ssh <target>`.
- **A deck there that understands this one.** The deck connects when both cores speak the same remote protocol; the versions may differ (see “Different versions”). It downloads and installs nothing; it says what is missing.
- **tmux there**, and the CLIs you want to work with there.

The deck there is found in this order: at the location you give; through the `coop` command that every core creates in its state folder; as an app in `/Applications` or `~/Applications`. On Linux there is no fixed location: give the folder with the built deck (the one containing `dist/kern/coop-deck-kern.js`). What is in the PATH there is checked in a login shell, the way a terminal gets it; a core the deck starts there gets the same PATH.

## Adding and testing a computer

In the settings under **{{ui.einst.b.rechner}}**: enter the SSH target (`user@host` or an alias from `~/.ssh/config`) and **{{einst.rechner.hinzufuegen}}**. The deck tests right away. The same in the terminal:

```
coop rechner neu user@host
coop rechner neu user@host --deck /path/to/deck
coop rechner test host
```

The test checks in order and names exactly what is missing: SSH reachable without a password prompt; deck found there and in which version; tmux and which of the CLIs `claude`, `codex`, `opencode`, `pi` are in the PATH; whether the core there is running or can be started; whether the computer there is the same as at the first connection.

`--zustand` and `--socket` set the state folder and tmux server there if the deck there does not run with its defaults, for example a second deck next to the usual one. In the window they are under **{{einst.rechner.weitere}}**. Without them the deck reaches the state and sessions of the everyday deck there.

**{{einst.rechner.aendern}}** (`coop rechner aendern <name> --deck … --zustand … --socket …`) changes the locations of a listed computer; an empty value (`--deck=`) means the default. It applies from the next connection.

If the versions do not understand each other, the message names which deck was found there and where from: the location you gave, the `coop` command in the state folder (it points to the deck that last started a core there), the installed app, or a core already running there. Without a location the deck easily finds an older app this way.

## Connecting and disconnecting

**{{einst.rechner.verbinden}}** or `coop rechner verbinden <name>`. If the core there is not running, the deck starts it. The connection keeps itself up: after sleep, a network change or a broken tunnel the deck rebuilds it on its own, first after one second, then at growing intervals up to one minute. A pulse detects a tunnel that hangs silently. When the core here restarts, it reconnects what was connected.

`coop rechner verbinden <name>` starts an attempt right away and waits for its outcome, at most 90 seconds; it reports what this attempt found, not what an earlier one did. If you fixed something on the other computer while it stood at {{fern.zustand.gestoert}}, **{{einst.rechner.jetzt}}** tries again at once instead of waiting for the next scheduled attempt.

`coop rechner projekte <name>` fetches the projects of the core there over the connection, as a check that it works.

**{{einst.rechner.trennen}}** (`coop rechner trennen <name>`) ends the connection. A core the deck started there is only ended on request (`--stoppen`, in the window a confirmation). A core that was already running when the deck connected always keeps running. **{{einst.rechner.entfernen}}** (`coop rechner entfernen <name>`) disconnects and removes the computer from the list.

### Different versions

Every new state of the deck has its own version (`coop kern status` shows it). Two computers do not need the same state to connect: the same **remote protocol** is enough, a number that only rises when the connection between two computers changes incompatibly. So the computers stay connected while you bring one after the other to the new state.

The version there is shown in the settings under **{{ui.einst.b.rechner}}** for each connected computer and in `coop rechner liste`. If it differs from the one here, that is marked quietly, in the project bar with “{{ui.fern.fassungAnders}}” next to the computer’s name. It is not an error.

If the computer there cannot do something yet because its deck is older, the deck tells you where you need it: “The deck on … is too old for this”, with its version. Nothing waits for an answer, and everything else keeps working. After an update there it works. What the computer there is missing is listed in the settings under **{{ui.einst.b.rechner}}**.

If the remote protocol does not match, the connection stands at {{fern.zustand.gestoert}}. The message names both versions with their remote protocol and says which deck is older and needs the new state, there or here. What the other computer may do here is still decided only by this deck’s permissions, whatever its version; and the other way round.

Older decks that do not know the remote protocol yet still compare the version themselves and refuse any other. You reach them from a newer deck; such a deck does not reach a newer one. So bring both computers to a state with a remote protocol once; after that, updating one after the other is enough.

### An older core there

After a new state, the other computer often still runs the core from before. Usually it understands this one, and the connection stands. If not, it stands at {{fern.zustand.gestoert}}. If the deck there already speaks the remote protocol from here, restarting the core there helps, and the deck offers it: **{{einst.rechner.kernNeu}}** in the settings under **{{ui.einst.b.rechner}}**, **{{ui.fern.kernNeu}}** next to the computer’s name in the project bar, and in the band above the terminal of a project there. In the terminal:

```
coop rechner verbinden <name> --kern-neu
```

The deck ends the core there, as `coop kern stop` would there, starts a new one from the deck there and connects. You do not need to log in there. Sessions there keep running in tmux, and so do services; the new core there takes them over. Only a core up to 0.0.5 still ends its services.

If this deck did not start the core there (it was already running, for a window there or another deck, say), it only ends it with explicit confirmation: in the window after a question, in the terminal only with `--auch-fremd` as well. If the deck there does not understand this one either, the deck offers no restart, since it would bring back the same; build or install the new state there first.

## Projects and sessions there

In the project bar, below your own projects, each connected computer gets a section with its name and its projects. If a computer is not connected, its state stands next to its name, and its projects stay greyed out as they were last; you can open them as soon as the connection is back.

Favourite and hide work for projects there too, with the star on the row or by right-click. They apply here, on this computer, and the deck here remembers them; nothing changes on the computer there, and what is a favourite there does not count here. A favourite there stands here under **{{ui.leiste.favoriten}}**, with the computer's name on the row. If the computer is disconnected, it stays greyed out, even after a restart of the deck here. The project is recognised by computer name and the identifier from `.coop/project.json`. Search finds what you hide here.

You open a project there like your own. The header names project and computer, the session tabs carry the computer's name. You start, operate, resume and end sessions as here; they run there, in tmux there, with the CLIs installed there. If the connection drops, the terminal stops, dimmed, with the hint {{ui.fern.terminalGetrennt}} Keys then go nowhere. Once the connection is back, the screen is fetched again.

Artifacts open on the right as usual; the pages come over the connection from the core there. Marking and sending feedback work as here, the feedback arrives in the session there. Questions and notes from sessions there appear in the inbox, with the computer at the entry. You can answer a question here or there; the first answer counts, a second one gets a clear message.

### Adding a folder there as a project

If the core there knows no project yet, or another folder there should become one: in the settings under **{{ui.einst.b.rechner}}**, enter the path there for a connected computer and choose **{{einst.rechner.aufnehmen}}**. In the terminal:

```
coop rechner projekt <name> '~/path/there'
```

The path applies on the other computer: absolute or starting with `~/`, in the terminal then in quotes, otherwise the shell here puts in its own home folder. Only a folder that already exists there is added. The deck creates nothing and writes nothing into the folder, only the entry in the project list there, just as if you added it in the window there. The home folder and folders above it, the deck’s state folder there and `~/.ssh` are excluded. The project shows up in the project bar right away. This does not set a home: if the same folder is also here, the bar shows that as usual.

If a session there shows something (`coop zeigen`) while you have another project open, the deck does not switch by itself: it offers to look ({{ui.fern.zeigenOeffnen}}), as with a session here. If the project there is already open, the tab opens at once.

### What only works at the computer there

The deck here has no copy of the files there and never uses paths from there on this computer. So these work there, not here:

- project settings, storing, editing and starting services (viewing, stopping, deactivating and removing also work from here, see [Services](09-dienste.md); switching on and off then applies there), showing folders in the Finder,
- dragging files and images into the terminal or the tray, saving deliveries.

For projects there the window hides these controls or says calmly that it only works at the computer there. If a service with an address is already running there, the footer opens it as usual.

### Pages from there

Pages from there are foreign content. Each computer gets its own storage for its pages, separate from the pages here and from web pages. A page from there reaches only its own origin, nothing on this computer, not even through a redirect. The deck opens links to the outside in the system browser, not in a tab here. Background scripts (service workers, workers) do not run in pages from there.

## Home of a project

When the same project lies on two computers (a copy, a synced folder), both cores could write into its `.coop/` and run sessions there. That is what the home is for: only the core of the home computer writes the project's `.coop/`, and only there do its sessions run. On the other computer the deck opens the project through the connection, like a project that only lies there.

Without a setting every project is at home where it lies, and everything stays as before, also without network. When the same project lies here and on a connected computer and no home is set, its row in the project bar carries a quiet note; a click on it opens the dialog **{{ui.heimat.titel}}**. The deck recognises the same project by the identifier in `.coop/project.json`, not by its path.

### Setting it

Once other computers are listed, the footer of an open project shows **{{ui.heimat.titel}}** or **{{ui.heimat.hierSetzen}}**. The dialog shows the situation here and on each connected computer. At the top, under **{{ui.heimat.wege}}**, are the ways to move the project together with its state (see below). Set apart below, only when the project lies on both computers, is **{{ui.wechsel.nurTitel}}**: there you set the home without copying anything, with **{{ui.heimat.hierSetzen}}** or the home on the other computer. In the terminal:

```
coop projekt heimat              # shows the home
coop projekt heimat hier         # this computer is to become home
coop projekt heimat <computer>   # the other computer is to become home
```

A setting only applies once someone has agreed in the window on both computers: whoever starts it here agrees by doing so; on the other computer it appears as a question in the inbox, with **{{ui.heimat.ja}}** and **{{ui.heimat.nein}}**. Until then what applied before still applies; **{{ui.heimat.zurueckziehen}}** withdraws a proposal. The other computer must be connected while you set it. If it is not, nothing changes: otherwise the project would have two homes.

When `coop projekt heimat` comes from a session, it sets nothing but puts the question into this deck's inbox; only your click there counts. The session gets the result as a line the deck writes. Moving the home elsewhere only works while no session of the project runs here.

The assignment lives in the state folder of both computers (`heimat.json`), with time and counterpart; the project itself does not change. Setting it carries no files: if the copy on the new home computer is older, its state applies. To move the project together with its state, bring it or give it.

### Bring a project here, give a project to another computer

For projects you work on sometimes on one computer and sometimes on the other, for instance travelling without network: the project is copied once in full through the existing connection, and afterwards only the target computer works on it. From then on it is the home and needs no connection for that. The previous computer is locked: the files stay there readable, but no sessions run for it and the deck writes nothing into it. Going back is the same action in the other direction; lending and returning are the same action twice. There is still only one computer that writes; nothing is merged.

Both directions are in the menu of the project bar (right-click on the project), with the other computer's name:

- **Give project to … …** on a project whose home is this computer, one entry for each connected computer.
- **Bring project here from … …** on a project whose home is another connected computer.

The same ways are in the dialog **{{ui.heimat.titel}}** under **{{ui.heimat.wege}}**. The dialog that opens says in one sentence what happens, and names:

- what travels along: the whole project including `.coop/`, also `.env` and other files with credentials; it is copied only through the SSH connection;
- what is not copied: the patterns from `.coop/heimat-ausschluss.txt` (see below);
- what stays behind: the CLI conversation histories;
- that both computers have to agree.

If sessions of the project are still running, here or there, the dialog names them; only once they have ended does it allow the action. When bringing a project here you choose the **{{ui.wechsel.ziel}}**. If the project already lies on both computers, **{{ui.wechsel.nurKnopf}}** is set apart below, for the case that both states are already the same: then no file changes.

After the click the action waits for agreement on the other computer. If no deck window is open there, the dialog says so: the confirmation waits there in the inbox until you open it. If the other computer does not know this action yet because an older version of the deck runs there, the dialog says that it cannot do this yet and does not allow the action. The connection is not affected, and no item appears in the inbox; update the deck there and try again.

In the terminal:

```
coop projekt heimat wechseln <computer> [<project> …]   # from here to that computer
coop projekt heimat wechseln hier [<project> …] [--von <computer>] [--ziel <folder>]   # bring it here
coop projekt heimat wechseln … --warten                  # shows progress and the final state
coop projekt heimat stand                                # running moves
```

Without project names the project in whose folder the command runs applies. As with setting the home, the command only counts after your click in this deck's inbox, and on the other computer you also agree in the window (**{{ui.wechsel.zustimmen}}** or **{{ui.wechsel.ablehnen}}**). Both computers must be connected for this.

Where the project goes on the target: if it already lies there, to the same place; otherwise into the **{{ui.wechsel.ordnerEinstellung}}** under its name. You set it under **{{ui.einstellungen}}** → **{{ui.einst.b.ordner}}** (setting `heimatOrdner`). You can change the folder before agreeing. The deck puts nothing into a folder that holds something else.

The project's sessions must be ended first, on both computers, otherwise the deck refuses the action. CLI conversation histories do not move along; a session on the new computer starts without them, and resuming across the move is not promised.

What is not copied is listed in the project in `.coop/heimat-ausschluss.txt`, one pattern per line; the file is created at the first move with `node_modules`, `.venv*`, `dist` and `release`. The `.gitignore` does not count for this. On the target a note in the inbox says what is missing and has to be recreated (for instance with `npm ci`), and which links pointing outside the project did not come along.

This is how the action runs, and where it stands if it breaks off at some point (connection lost, a core ends, disk full):

1. Agreement on both computers. From now on the project is locked at the home. Break-off: the lock goes away, nothing else has happened.
2. Copy into a hidden side folder next to the target folder, file by file. Break-off: the side folder is discarded (at the latest at the next contact), the home stays where it was, with its state unchanged.
3. Check on the target: every file, size and checksum, nothing extra. Break-off as in 2.
4. Handover at the previous home, only if nothing has changed there since the copy. If something changed, the move is cancelled; try again later.
5. Acceptance on the target: an existing old state becomes a backup next to it (`<name>.coop-sicherung-<time>`), the copy takes its place, the computer is home. If it breaks between 4 and 5, for a while neither is home, never both; it continues at the next contact.

During the move the project carries the mark **{{ui.wechsel.marke}}** in the project bar; the dialog shows the progress and **{{ui.wechsel.abbrechen}}** while cancelling is still possible. Running actions, questions from the other computer and taking back are in the dialog **{{ui.heimat.titel}}** under **{{ui.wechsel.titel}}**.

#### When the other computer stays away

If the project moved to a computer that does not come back (forgotten, broken, without network), you can **{{ui.wechsel.zuruecknehmen}}** at the previous home without a connection, with explicit confirmation. Then the state from before the move applies there again, usable at once. What was changed on the other computer in the meantime does not come along. At the next contact the other computer shows its copy as orphaned: locked, nothing discarded, nothing copied back. There you save it with **{{ui.wechsel.sichern}}** as a folder (`<name>.coop-verwaist-<time>`); take over what you need from it by hand. If the other computer is connected, taking back is not possible: then move back the regular way, and its state comes along.

### On the computer that is not home

- The project bar shows the project once, in the section of its home computer. If the home is not connected, the row here stays greyed out; it does not open, and no read-only copy is made here.
- The `coop` command in this project, also in an ordinary terminal, writes nothing and forwards nothing. It says where the home is; only `coop projekt heimat` works.
- Questions, notes, roadmap and handover live at the home; the inbox here shows them through the connection, and you can answer them here or there.

### Contradiction

If the two computers know different homes, for instance because one got an older state folder back, neither of them writes into the project's `.coop/` any more. The row in the project bar says so quietly. It is only resolved by setting the home again; the deck does not decide by itself which side is right.

## Tool projects and their works

Some projects are more of a tool than a single piece of work: an environment with scripts, services and instructions in which many works come into being, each in its own subfolder. Such a tool should be usable on every computer, while each work has its own home.

You mark a tool in its `.coop/project.json`:

```json
{
  "format": 1,
  "id": "…",
  "art": "werkzeug",
  "arbeiten": ["projekte/*", "welten"]
}
```

`arbeiten` is a pattern or a list of patterns, relative to the tool folder: folder names separated by `/`, `*` stands for any name. Every matching subfolder is a work. Hidden folders, `node_modules` and the like do not count, nor do paths with `..`. Without `art` a project is an ordinary project, as before.

- **Works** are projects with their own identifier in their own `.coop/` (it is created when the work is first opened with a `.coop/`, or when its home is set). A work’s artefacts, feedback and roadmap live there. Each work has at most one home, set and switched like any project, with agreement on both computers. A session for a work starts in the work’s folder, at its home; Claude Code reads the tool’s instructions in the folder above by itself, and the briefing names the tool and its services.
- **The tool** has no home for using it: it opens on every computer it lies on, its services start there, and sessions in the tool folder run there too. If you set a home for a tool (**{{ui.pm.entwicklungsHeimat}}**), that is its development home: only there is the tool changed, and only its core writes the tool’s `.coop/` (name and details, artefacts, roadmap, handovers, feedback, storing, editing and removing services).

### Using a tool on another computer

On the other computers the empty session area says **{{ui.werkzeug.nurNutzen}}**, with the name of the development home and the same start buttons as for any project. A session there is a usage session: it works with the tool but does not change it. Its briefing says so and names the development home and the patterns of the works. Whatever you change in the tool itself (scripts, instructions, `.coop/`) belongs on the development home; here it is lost at the next sync.

- On the right are the tool’s artefacts from the copy here, for reading. Trying to change them (data, marks, feedback, answers, roadmap) tells you to open the tool at its development home. The file browser and services work as usual; the file browser never writes under `.coop/` anyway.
- In a usage session `coop` works for `zeigen`, `bild`, `hinweis`, `frage`, `antwort`, `sitzung thema` and `sitzung ergebnis`, `melden`, `sagen`, `anfordern`, `anfrage`, `dienst`, `inhalt`, `einstellung`, `design`, `uebergabe --an <other project>`, and for reading `artefakt liste`, `roadmap liste`, `roadmap zeige`, `rueckmeldung liste`. The deck keeps notes, questions, requests, images and pasted files in its own state folder (`nutzen/` there), not in the tool. Whatever changes the tool (`artefakt neu`, `roadmap neu`, `roadmap status`, `roadmap notiz`, a handover of its own, `rueckmeldung erledigt`, `aufraeumen erledigen`) is refused by `coop`, naming the development home.
- If the development home is connected, the item “Open on *computer*” with the name of the development home (in the tool’s project menu and in the empty session area) opens the tool there, over the connection: sessions run there, artefacts come from there, everything can be written. The project bar still shows the tool only once, here, with its works below it.

While its development home is being moved, and in a conflict, the tool is locked like any project.

A tool has a background colour of its own in the project bar, a matching one in each theme (violet in night, dusk and day, amber in ember, buoy orange on the yellow of scuba, a pale yellow in BlueCollar). Its works are folded away at first; the arrow next to its name says how many there are and folds them out and back in, remembered for each tool. The open work stays visible while folded. Unfolded, the works stand indented under their tool, including works whose home is another computer; those carry its name and open through the connection. If a session of a work runs or it is a favourite, it stands at the top like any project. A new subfolder appears after a few seconds, at the latest when you open the tool. If you take the tool off the list, its works go with it.

How the folder gets onto both computers (a synced folder, Git) does not matter to the deck: it recognises tool and works by their identifiers.

## Updating

There are no ready-made packages: every computer builds its app from source and signs it with its own identity (see [Setup](00-einrichtung.md)). The deck can walk that path for you: fetch the source, build, check the signature, swap the app and restart the core. Sessions keep running in tmux.

You set this up under **{{ui.einstellungen}} → {{ui.einst.b.aktualisierung}}**. At the top are two readouts: **{{ui.akt.hier}}** names the commit the running app was built from, **{{ui.akt.quelleStand}}** that of the source. `coop kern status` names the same commit in the line “Built from”.

### The source

- **{{ui.akt.q.keine}}**: The deck only checks when the **{{ui.akt.ordner}}** is set, and compares the running app with `main` of that repository. If `main` is newer, it offers the build. This is how you bring the computer up to what you develop on it.
- **{{ui.akt.q.rechner}}**: This computer follows the state **running there right now**, not `main`. It fetches the source of that commit as a git bundle over the existing connection, checks that exactly this commit is in it, and builds it. The source must be a computer in your list under **{{ui.einst.b.rechner}}**, and the connection must be up.
- **{{ui.akt.q.github}}**: The deck compares its own version with the newest tag of the repository from `package.json` (`git ls-remote --tags`) and says whether a newer one is published. Nothing is built. The deck goes online for this only when GitHub is chosen and you ask it to check.

Setting the source is a sensitive setting: from a session (`coop einstellung setze aktualisierung.quelle …`) it takes effect only after you confirm in the window. The same holds for the computer, the source folder and turning the automatic mode on.

A computer as the source is bound to its fixed identifier (see “A different computer under the same name” below), not just to its name. The moment you choose it in the window or confirm a session’s question, the deck remembers the identifier it knows for that computer; the settings show it shortened (“{{ui.akt.kennung}}”). Before every check and before every fetch it verifies that exactly this computer still stands behind the name. If you deleted the entry and added it again under the same name, or another computer stands behind it, the deck fetches and builds nothing, the automatic mode included, and says that the source must be confirmed again. Check that it is the right computer, then click **{{ui.akt.bestaetigen}}**. Choosing a different name binds the source to that computer’s identifier; the old one no longer counts.

- If the computer has never been connected, the deck does not know its identifier: the source is then not set up. Connect it first, then confirm the source.
- A source you chose before this binding has no identifier yet. The deck does not fill it in silently; it fetches nothing until you confirm it once on this computer with **{{ui.akt.bestaetigen}}**.
- A session can neither set nor clear the bound identifier; it is not under `coop einstellung`.

### The source folder

This is the git repository on this computer you built the app from. It belongs to this computer and is set only here.

- **On the computer that follows**, the deck fetches and builds there: it fetches the commit to `refs/coop-deck/quelle`, checks it out detached for the build and then restores the previous branch. If tracked files there have uncommitted changes, it stops before fetching anything and names the files. It never overwrites work in progress. `npm ci` runs only if `package-lock.json` changed; that needs a network connection.
- **On the source computer**, the deck gives out source only when this folder is set, and only the commit of the app running there. If that app was built from a tree with uncommitted changes or has no known commit (for example started from source), the other computer says “not transferable” and builds nothing.

### Check for updates, fetch, swap

**{{ui.akt.sehen}}** asks the source for its state and says whether there is something new. With a computer as the source the deck also checks by itself every 15 minutes. If there is something new, **{{ui.akt.holen}}** builds the new version into a separate folder without touching the running app. Only when it is fully built, signed with the fixed identity and from exactly the expected commit does “{{ui.akt.bereit}}” appear in the window with the button **{{ui.akt.tauschen}}**.

During the swap the window closes, the old app is set aside, the new one takes its place and the new core starts; then the window opens again. The previous app stays next to it as **exactly one** fallback version (`Coop Deck.app.vorige`); an even older one is deleted only once the new one is running. If the new app does not start or reports a different commit, the deck puts the previous one back in place and starts it. The swap runs in a separate process that keeps a journal; if it ends half-way, the next core uses the journal to restore the previous state.

If the build or the signature fails, the current app keeps running, and the settings say under **{{ui.akt.fehler}}** what went wrong: for example a signing identity missing from the keychain, a failed build (with the end of its log) or a bundle that does not contain the announced commit.

Building only works on macOS, swapping only from the built app, not when the deck was started from source.

### Automatic mode

With **{{ui.akt.automatik}}** the deck builds in the background as soon as the source has a new state, but only on mains power. It swaps the finished version in when the window is closed or has not been used for ten minutes. While it is in use, “{{ui.akt.bereit}}” appears with **{{ui.akt.tauschen}}** and **{{ui.akt.spaeter}}**. Without automatic mode (the default) you only get the note about a new state and swap yourself.

### A computer without this function

If the deck on the source computer does not know updating yet, the connection stays up and the deck says “… cannot do this yet” with the version there. Then bring the source computer up to date by hand once.

### In the terminal

```
coop aktualisierung stand
coop aktualisierung sehen
coop aktualisierung holen
coop aktualisierung tauschen
```

`stand` shows the commit here, the source with its bound identifier and what was last seen. After a swap it no longer shows a comparison with the previous app until the next check. From a session, `tauschen` swaps only when the window is closed or has been idle for ten minutes; otherwise it says someone is working at the window.

## What the states mean

| State | Meaning |
|---|---|
| {{fern.zustand.verbunden}} | The connection to the core there is up. |
| {{fern.zustand.verbindet}} | The deck is building or rebuilding the connection. |
| {{fern.zustand.getrennt}} | Not connected: either on purpose, or the computer is not reachable right now (switched off, away). That is not an error; the deck keeps trying quietly. |
| {{fern.zustand.gestoert}} | Something is in the way that you need to fix: password prompt, unknown host key, no deck there, a remote protocol that does not match, or a different computer under this name. The message says what. The deck retries rarely. If only an older core is running there, it offers to restart it. |

## A different computer under the same name

Every computer has a fixed random identifier. At the first connection the deck remembers the identifier of the other computer. If later a computer with a different identifier answers under the same SSH target, the deck does not connect and sends nothing. If that is intended (reinstalled), remove the computer and add it again.

How the connection is protected is described in [Data and security](11-daten-und-sicherheit.md).
