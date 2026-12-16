The handover records at the end of a session where the work stands. The latest one appears in the briefing of every new session of the project. Write it with the command, not by hand:

```
coop uebergabe "<state: what is done and checked>" --offen "<one open point>" --offen "…" --naechster "<the next step>"
```

- The state names what is verified and what is not. What is built but not checked goes under “offen” (open).
- The next step is a sentence a session without prior knowledge can start from.
- The entries are in `daten.json` under `eintraege` (entries), newest first; older ones are kept. The person clicks a handover away as done in the artefact (field `erledigt` with a timestamp); the briefing shows the newest one that is not done. Do not set `erledigt` yourself.
- Handover to another project (V16): always with `--an <project>` (name, id or path, also a work of a tool project), never as a loose file and never in this project. The entry is created in the handover artefact of the target project with its origin (field `aus`: project, path, session) and shows up in the inbox there. Ambiguous name: the command lists the candidates, use the id or the path. If the target's home is on another computer, the command refuses: create it there.
- In the artefact, the person starts a new session from an open entry or gives it to a running session of this project; that one gets a line with the id and the file.
- Reference for `--ref`: `uebergabe:U-1`.
