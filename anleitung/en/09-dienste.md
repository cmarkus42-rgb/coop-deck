# Services

A service is a local application of a project, such as a dev server. The deck starts it when the project opens and shows in the footer whether it is running.

## Registering

1. Choose **{{ui.dv.knopf}}** in the footer and there **{{ui.dienstHinterlegen}}**.
2. Give a name, an address and the start command. The command runs in the project directory. Leave it empty if the service is started elsewhere; the deck then only checks whether it can be reached.
3. If you like, say in one sentence what the service is good for and give an address where a session reads how to use it (such as `http://127.0.0.1:8740/hilfe`). Both then appear in the briefing of every new session of this project.
4. At the first start the deck shows the command and, if there is one, the line for the briefing, and asks for your confirmation. After that it starts the service by itself as long as it stays unchanged. If someone changes the command, name, address, purpose or help address, the deck asks again; until then no briefing names it.

## Managing

**{{ui.dv.knopf}}** in the footer opens the list of all services of the project, each with its state and address:

- **{{ui.dv.z.laeuft}}**: reachable at its address.
- **{{ui.dv.z.startet}}**: the deck has started it, it does not answer yet.
- **{{ui.dv.z.steht}}**: confirmed, but not running.
- **{{ui.dv.z.fehler}}**: the command ended without anyone stopping it; next to it you see how (for instance with which code).
- **{{ui.dv.z.unbestaetigt}}**: the start command waits for your confirmation.
- **{{ui.dv.z.aussen}}**: the service has no start command, only an address, for example an app of its own that you open yourself. The deck does not start it and offers no Start; when it runs, a click opens its address.
- **{{ui.dv.z.aus}}**: see below.

When you select a service, the list shows its latest output below, as its command wrote it (without colours, only the end).

Right-clicking a service, in the list or directly in the footer, opens its menu; in the list the button at the end of the row does the same:

- **{{ui.dv.starten}}**, **{{ui.dv.stoppen}}**, **{{ui.dv.neustarten}}**. The deck can only stop what it started itself, and then also everything that command started in turn. A service you started elsewhere you stop there.
- **{{ui.dv.bearbeiten}}**: change name, command, address, purpose and help address. A changed command needs your confirmation as at the first start; the deck asks at the next start or restart.
- **{{ui.dv.deaktivieren}}** ({{ui.dv.giltHier}}): the service stays registered, but on this computer no longer starts when the project opens, cannot be started here and is no longer offered to any project here, not even as a shared service. If it runs because the deck started it, the deck stops it. **{{ui.dv.aktivieren}}** undoes this without a new confirmation and starts nothing; it starts again the next time the project opens, or by hand.
- **{{ui.dv.entfernen}}** ({{ui.dv.giltAlle}}): the service disappears from the project, together with its confirmation and its output. The deck asks first. If you register it again later, it asks anew.

Switching on and off applies per computer: the deck keeps it in its state folder, not in the project. So a print queue, for example, runs only on the computer the printer is attached to and stays off on the other, even if both have the same project folder. If `.coop/project.json` still carries `"aus": true` for a service (written by an older deck or by hand), that counts as the default on every computer that has not switched the service itself; the deck no longer writes this field. Removing, on the other hand, changes the project and so applies on all computers.

For a project on [another computer](12-mehrere-rechner.md) the list shows the services there. Viewing, stopping, deactivating, activating and removing also work from here (deactivating and activating then apply on the computer there); starting, restarting and editing only at the computer there, because a command runs there only with a confirmation there. If the deck there is older, a message says it does not know this yet.

## Services and the window

A service is started by the core of the deck, not by the window. It keeps running when you close the window or update the deck, for instance while a print is running. It also survives the end of the core (`coop kern stop`, a restart after an update): the core records the process and start time of each service in `dienst-prozesse.json` in the state folder, and the next core takes it over. Stop and restart then hit everything its command started, as before. If the recorded process number now belongs to another program, the deck leaves it alone. If a service taken over ends by itself, the list shows it as an error, without exit code, which nobody knows by then. You can stop a service at any time in this list.

## Shared services

A project can offer a service to all projects, for example a tool that reads measurements from a photo. To do so, tick the box when registering; the sentence about its purpose then appears in the briefing of all projects instead of only its own.

- A shared service needs your confirmation. Until then it sits in the [inbox](05-eingang.md).
- After that the briefing of every new session names the service, in every project, with purpose and address.
- The confirmation applies to exactly the version shown. If name, address, purpose or command change, the deck asks again.

A session sees the services with `coop dienst liste` and starts one with `coop dienst starte <name>`. It does not start a deactivated one; the list names it as deactivated.
