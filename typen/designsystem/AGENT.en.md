A design system is a folder of its own outside the project, in a collection folder that {{name}} names in the settings. The artifact assigns it to this project: `daten.json` names only its id under `system` (the folder name in lower case), never a path. Where the system lives and what it contains is in the section “Design system” of the briefing.

```
coop design liste                                      systems in the collection folders
coop artefakt neu designsystem "<Name>" --system <id>  assign
coop artefakt loesen <id>                              detach; the folder of the system stays
```

Shape of a system:

- `tokens.json`: `name`, `version`, `color.themes` (`id`, `name`), `color.tokens` (`name`, `value` as a value or `{ "<theme>": "<value>" }`, `usage`; references as `{name}`), `type.fonts` (`family`, `file`, `weight`), `type.families`, `type.groups` (`styles` with `fontSize`, `lineHeight`, `fontWeight`, `sample`, `usage`), further groups with `tokens` (`spacing`, `radius`, `shadow` …).
- `tokens.css` with the CSS variables, `README.md` as the brand book.
- `components/<Name>/README.md` and `components/<Name>/preview.html`; the header `<!-- @dsCard group="…" height=200 -->` sets group and height of the preview. `components/bundle.css` with all classes.
- `fonts/`, `licenses/`, `assets/Icons/`, `assets/Logos/` where they exist. Nothing loads from the network.

The system belongs to every project it is assigned to. Change it only when {{name}} asks, and then in the folder of the system, not in a copy. References for `--ref`: `design:farbe:<name>`, `design:schrift:<style>`, `design:baustein:<Name>`.
