<!-- Generated from anleitung/en/ with `npm run anleitung`. Edit there, not here. -->

# Services

A service is a local application of a project, such as a dev server. The deck starts it when the project opens and shows in the footer whether it is running.

## Registering

1. Choose **Add service** in the footer.
2. Give a name, an address and the start command. The command runs in the project directory. Leave it empty if the service is started elsewhere; the deck then only checks whether it can be reached.
3. If you like, say in one sentence what the service is good for and give an address where a session reads how to use it (such as `http://127.0.0.1:8740/hilfe`). Both then appear in the briefing of every new session of this project.
4. At the first start the deck shows the command and, if there is one, the line for the briefing, and asks for your confirmation. After that it starts the service by itself as long as it stays unchanged. If someone changes the command, name, address, purpose or help address, the deck asks again; until then no briefing names it.

## Shared services

A project can offer a service to all projects, for example a tool that reads measurements from a photo. To do so, tick the box when registering; the sentence about its purpose then appears in the briefing of all projects instead of only its own.

- A shared service needs your confirmation. Until then it sits in the [inbox](05-eingang.md).
- After that the briefing of every new session names the service, in every project, with purpose and address.
- The confirmation applies to exactly the version shown. If name, address, purpose or command change, the deck asks again.

A session sees the services with `coop dienst liste` and starts one with `coop dienst starte <name>`.
