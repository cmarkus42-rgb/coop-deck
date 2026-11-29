Ein Designsystem ist ein eigener Ordner außerhalb des Projekts, in einem Sammelordner, den {{name}} in den Einstellungen nennt. Das Artefakt ordnet es diesem Projekt zu: `daten.json` nennt unter `system` nur die Kennung (den Ordnernamen in Kleinbuchstaben), nie einen Pfad. Wo das System liegt und was es enthält, steht im Abschnitt „Designsystem“ des Briefings.

```
coop design liste                                      Systeme in den Sammelordnern
coop artefakt neu designsystem "<Name>" --system <kennung>   zuordnen
coop artefakt loesen <id>                              lösen; der Ordner des Systems bleibt
```

Form eines Systems:

- `tokens.json`: `name`, `version`, `color.themes` (`id`, `name`), `color.tokens` (`name`, `value` als Wert oder `{ "<theme>": "<wert>" }`, `usage`; Verweise als `{name}`), `type.fonts` (`family`, `file`, `weight`), `type.families`, `type.groups` (`styles` mit `fontSize`, `lineHeight`, `fontWeight`, `sample`, `usage`), weitere Gruppen mit `tokens` (`spacing`, `radius`, `shadow` …).
- `tokens.css` mit den CSS-Variablen, `README.md` als Markenbuch.
- `components/<Name>/README.md` und `components/<Name>/preview.html`; der Kopf `<!-- @dsCard group="…" height=200 -->` setzt Gruppe und Höhe der Vorschau. `components/bundle.css` mit allen Klassen.
- `fonts/`, `licenses/`, `assets/Icons/`, `assets/Logos/`, wenn es sie gibt. Nichts lädt aus dem Netz.

Das System gehört allen Projekten, denen es zugeordnet ist. Ändere es nur, wenn {{name}} es verlangt, und dann im Ordner des Systems, nicht in einer Kopie. Bezüge für `--ref`: `design:farbe:<name>`, `design:schrift:<stil>`, `design:baustein:<Name>`.
