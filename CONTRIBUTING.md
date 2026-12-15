# Contributing

Thanks for looking. A few things that save time.

## Before you start

- Open an issue for anything larger than a fix, and say what you want to be able to do, not only what should change.
- The interface is German and English; every text lives in `src/texte/` in both languages, and the type check fails if a key is missing in one of them. Identifiers and comments in the source are German. Please keep it that way inside existing files; issues and pull requests are welcome in English or German.

## Working on the code

```bash
npm install
npm run typecheck
npm test          # needs tmux; starts real sessions on its own tmux server
npm start
```

- The core (`src/core/`) runs without Electron and carries the tests. New behaviour belongs there first, with a test, and the interface on top.
- No native modules. The terminal goes through tmux control mode.
- Artifacts and views load nothing from the network. Fonts and libraries are bundled.
- Content from a project is foreign: it is served sandboxed and never typed verbatim into a session. See `SECURITY.md` before touching the server, the actions of pages or anything that delivers text to a session.
- Nothing personal and nothing machine-specific in the source: no names, no absolute paths, no host names. Where a program lives is a setting.
- The guide (`anleitung/de/`, `anleitung/en/`) changes with the behaviour, in the same pull request. Write the names of buttons as placeholders (`{{ui.eingang}}`) so they cannot drift, then run `npm run anleitung` to refresh `docs/anleitung/`. A test checks both.
- A comment says what the code cannot say: why, or what it guards against.

## A second deck next to the one you use

`npm run probedeck` builds and starts a detached deck with its own state folder (`coop-deck-probedeck`) and its own tmux server. The deck you work in keeps its sessions, services and settings. Use it to try changes that touch the core. `npm run probedeck -- <name>` starts further ones.

Larger changes live on a branch in their own git worktree, outside any synced folder, and reach `main` once they have been tried this way.

## Talking to other computers

Two decks connect over SSH when they speak the same remote protocol (`PROTOKOLL_NUMMER` in `src/core/fern/protokoll.ts`), even if their versions differ. People update one computer after the other, so a change to the channel between them must not cut them off by accident.

The channel is the list of methods another computer may call (`FERN_METHODEN` in `src/core/fern/freigabe.ts`), the methods it only gets in their own remote version (`NUR_ALS_ERSATZ`), the events it can subscribe to (`FERN_EREIGNISSE`) and the calls of the channel itself (`FERN_KANAL`). `test/fern-protokoll.test.ts` compares them with a recorded imprint per protocol number (`ABDRUCK`) and fails on any difference. Then decide:

- **Adding** a method or an event is compatible. Append an entry to `ABDRUCK[n].ergaenzungen`, e.g. `{ was: 'R-xx', methoden: ['…'] }`. An older computer simply does not know it; calling it there fails at once with "too old for this", naming that computer's version. Make sure nothing else depends on the older computer knowing it.
- **Removing**, **renaming**, **changing what it means**, **changing its arguments or its answer**, or **any change to security** (the proof in `beweis.ts`, what the list allows, which methods are remote-only) needs a new number: raise `PROTOKOLL_NUMMER` and record a new imprint with the current lists as `grund`. Computers with the old number then refuse to connect and say which side needs the new state.

The test only sees names. Changed arguments or meanings of an existing method are your call; when in doubt, add a new method instead of changing an old one. Security comes before compatibility: each side keeps checking its own list, whatever the other side's version.

`test/fern-gegenstelle.test.ts` runs two decks of different states against each other in both directions. It is skipped unless `COOP_DECK_GEGENSTELLE` points to a source tree of the other state (for example `git archive <previous release> | tar -x -C <folder>`); run it before a release.

## A new artifact type

See "Adding an artifact type" in the README. A type needs a short `AGENT.md`: agents read it in the briefing, so write it for them.

## Pull requests

One topic per pull request. Describe what you checked and what you could not check.
