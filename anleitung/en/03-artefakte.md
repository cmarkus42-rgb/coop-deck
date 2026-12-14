# Artifacts

An artifact is something you talk about with the session and that stays: a roadmap, the project sheet, a document, a page. It lives as a file in the project and is shown in a tab on the right. Different CLIs work on the same artifact one after the other, because the data lives in the project and not in a session.

## Opening and creating

- The **+** in the tab bar on the right lists the artifacts of the project and creates a new one with **{{ui.menue.neuesArtefakt}}**.
- In the address line you can type a URL, the name of an artifact or the path of a file in the project.
- The session opens tabs with `coop zeigen` and jumps to a place while doing so.
- A click on a URL or a file path in the terminal opens it as a tab on the right, also when the CLI prints it as a hyperlink. The deck opens no window of its own for it.

## The types

Typed artifacts separate data from presentation. The session changes the data file; the view reloads by itself.

| Type | What for |
|---|---|
| **{{typ.projektblatt}}** | The authoritative place for rules, facts, decisions and open points. Every session receives it in the briefing. |
| **{{typ.roadmap}}** | Milestones and items with state, acceptance criteria and dependencies. A session starts from every item. |
| **{{typ.dokument}}** | A Markdown file of the project, set for reading. Every place can be addressed by file and line. |
| **{{typ.fragebogen}}** | Several questions from the session at once, each with a proposal. The answers go back together. |
| **{{typ.variantenwahl}}** | Two or three drafts side by side: choose and give a reason. |
| **{{typ.review}}** | Findings with severity, location and state. A session starts from every finding. |
| **{{typ.uebergabe}}** | State, open points and next step at the end of a session. The next session reads the newest open one in the briefing; click away what is done with **{{typ.uebergabe.erledigt}}**. |
| **{{typ.web}}** | A running page, such as a dev server, as a tab for marking and showing. |
| **{{typ.frei}}** | Your own HTML in the artifact folder when no type fits. |
| **{{typ.designsystem}}** | Assigns a design system to the project and shows its colours, type, measures and components. |

Once you have sent from the questionnaire or the variant choice, the button is locked and next to it you read when it was sent. The session reads it as soon as its current step ends; until then nothing visible happens. If you change an answer or the choice, you can send again. The same request never waits twice in one session.

## Files

The button with the folder in the tab bar on the right ({{ui.reiter.dateienTitel}}) opens the project's file browser. Every project has it; there is nothing to create.

- On the left is the tree of the project folder. Arrow keys move, right and left unfold and fold, Enter opens. The field above searches file names. Whatever git ignores is hidden; the button with the eye shows it.
- On the right is the file: Markdown typeset, source code with line numbers and colours, JSON, CSV as a table, images, audio, video and PDF. For Markdown and tables, **{{typ.dateien.quelltext}}** switches to the file as it is.
- **{{typ.dateien.umbruch}}** wraps long lines instead of scrolling sideways, in the source view and while editing. The switch is on until you turn it off; the choice is remembered. While editing with wrapping there are no line numbers beside the text.
- **{{typ.dateien.bearbeiten}}** turns text into a field to type in, ⌘S saves. Line endings and file permissions stay. If someone else has changed the file in the meantime, the session for example, nothing is overwritten: you choose between reloading and your version.
- If an open file changes on disk, the view reloads by itself. New files appear in the tree.
- Marking works as in every artifact. A frame across several lines of source gives a reference like `src/app.ts:13-16`; the session gets path and lines, not the content.
- A session shows you a place with `coop zeigen src/app.ts --ref 12`. A path with a line in the terminal (`src/app.ts:12`) opens the same place on click.

Not opened are `.git/` and files whose name suggests credentials (`.env`, `*.pem`, `*.key`, `id_rsa` …); they are struck through in the tree. Files under `.coop/` can be read; they are changed through their artifacts. Text above 512 KB is shown in sections and cannot be edited.

In the tree you work as in Finder:

- The plus above the tree and the right mouse button offer **{{typ.dateien.neueDatei}}**, **{{typ.dateien.neuerOrdner}}** and **{{typ.dateien.hinzufuegen}}**; on an entry also **{{typ.dateien.umbenennen}}** (or F2) and **{{typ.dateien.loeschen}}** (or Delete, or ⌘⌫). New things are created in the selected folder.
- Drag an entry onto a folder to move it; without a mouse, **{{typ.dateien.verschiebenNach}}** does the same with the target path; dragged onto the empty area it lands in the project folder.
- Drop files and folders from Finder into the tree. ⌘V pastes files or an image from the clipboard into the selected folder; a screenshot is then called “Image” with date and time.
- Nothing is ever overwritten: if the name exists, “name 2” is created, and renaming to a name that is taken is refused.
- Deleting asks first and moves to the system trash, never for good. A folder that contains `.git` or a file named like credentials can be neither moved nor deleted as a whole.

Files up to 100 MB are accepted, at most 500 at once. There is no copying within the tree, no multiple selection and no undo.

## The roadmap

You change the state of an item in the view, the session with `coop roadmap status`. Only you set “done”: when the session reports an item as done, that is a proposal you confirm. When you change something in the view, the session working on the roadmap is told.

## Design systems

A design system is a folder of its own outside the projects: `tokens.json`, `tokens.css`, a `README.md` as the brand book and components under `components/<Name>/`, each with `README.md` and `preview.html`, plus fonts and icons. Several projects can use the same system.

- Under **{{ui.einstellungen}}**, **{{ui.einst.design}}** names the folders that hold the systems. Every subfolder with `tokens.json` is a system.
- Assign: choose the type **{{typ.designsystem}}** under **{{ui.menue.neuesArtefakt}}** and pick the system. A session does it with `coop artefakt neu designsystem "<Name>" --system <id>`; `coop design liste` lists the systems.
- The tab shows the colours per theme, the type styles with a sample, the measures and every component with its preview and guide.
- **{{typ.design.loesen}}** in the tab (or `coop artefakt loesen <id>`) removes the assignment from the project. The folder of the system stays untouched.
- Every session in the project learns from its briefing where the system is and where tokens and components are. The project names only the id of the system; only the deck knows where it lives.
- The component previews run isolated like foreign content.

The deck itself follows the design system NeonCipher: the interface, the views of the types and the page for the phone take their colours and fonts from its tokens. **{{ui.thema.nacht}}**, **{{ui.thema.daemmer}}**, **{{ui.thema.glut}}** and **{{ui.thema.tag}}** in the settings are the system's themes night, dusk, ember and day; dusk is a muted second night in grey, blue and green, ember a warm third one in umber and sand, with cyan as its counter-colour. The switch in the header shows the current theme and cycles through all four.

If you prefer it plainer, choose **BlueCollar** instead of NeonCipher under **{{ui.einst.gestaltung}}** in the settings: neutral surfaces, thin lines, one accent colour, no capitals and no slanted edges, with the themes **{{ui.thema.dunkel}}** and **{{ui.thema.hell}}** (ids `bc-night` and `bc-day`). Text keeps a contrast of 7:1 on every surface there. The interface, the views of the types, the terminal and the page for the phone change together. **{{ui.einst.terminalFarben}}** switches the terminal palette to **{{ui.einst.terminalFarben.farbsicher}}**: red moves towards orange, green towards teal, the two differ in lightness and stay distinguishable with a red-green deficiency. This applies in every design and theme.

## Connecting your own services (connector)

An artifact of type **{{typ.web}}** shows a page served by a service of your own, for example a CAD cockpit at `http://127.0.0.1:8740`. If the service is not running yet, the deck tries again at growing intervals of up to 15 seconds; there is no need to reload. Normally the page can only be marked. Once the artifact registers, the page talks to the deck:

- **{{ui.verkn.knopf}}** in the bar above an artifact remembers its state for the session that is in front. When that session comes to the front again later, the deck brings the artifact to the front and restores the state. If the page has reported a reference, the deck jumps to that reference; otherwise it loads the remembered address. A second click on **{{ui.verkn.an}}** removes the link. This works for every artifact, also without registering, but then only through the address.
- A session steers the page with `coop zeigen <artifact> --ref "<reference>"`.
- If the page offers its own “feedback” or “send view”, that only fills in the deck's feedback: text, references as marks and an image if wanted. You see the page image there and can leave it out. It is sent only when you click **{{ui.rueck.senden}}**. It goes to the session in front, or to the one you choose.

**Registering:** add the following to `.coop/artefakte/<id>/artefakt.json`: `"konnektor": { "version": 1, "refs": "<prefix>:" }`. Only a page from the same origin (scheme, host, port) as the artifact's `url` gets answers. The deck checks this on every call.

**In the page** there is `window.coopDeck`. Outside the deck it is missing, so always check for it:

| Call | Effect |
|---|---|
| `await coopDeck.bereit()` | `{ version, projekt, artefakt, sitzung: {id, titel, verknuepft} \| null, thema: night\|dusk\|ember\|day\|bc-night\|bc-day, sichtbar }`, or `null` if the page is not registered |
| `coopDeck.on(name, fn)` | events: `springe` `{ref}` (jump), `sitzung` `{id, titel, verknuepft}` (on every change of the session in front), `thema` `{thema}` (theme), `sichtbar` `{sichtbar}` (visible). A jump that arrives before `on('springe')` is delivered later |
| `coopDeck.bezug(ref, label)` | “This is what I am showing.” Call it when the state changes. The reference is opaque text of up to 4000 characters |
| `coopDeck.verknuepfen()` | same as the **{{ui.verkn.knopf}}** button |
| `coopDeck.rueckmeldung({ text, refs: [{ref, label}], bild })` | fills in the feedback; `bild` (image) as `data:image/png;base64,…`. Only while the tab is in front |
| `coopDeck.hinweis(text)` | a banner above the view, at most three at a time |

Every call returns a promise and never throws; if the page is not registered, it returns `false`. Computing stays in the service: the deck only provides focus, references, feedback and the theme.

## Foreign content

Free artifacts, project files and the HTML of variants count as content of the project and therefore as foreign. They run sandboxed and cannot reach the interface of the deck. More in [Data and security](11-daten-und-sicherheit.md).
