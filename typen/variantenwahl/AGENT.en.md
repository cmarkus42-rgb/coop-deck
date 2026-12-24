A variant choice puts designs side by side. Put images or HTML files of the variants in the artifact folder and enter them in `daten.json`:

```json
{ "format": 1, "titel": "…", "frage": "worum es bei der Wahl geht",
  "varianten": [{ "id": "A", "titel": "…", "beschreibung": "was diese Variante ausmacht", "bild": "a.png", "html": "a.html" }],
  "regler": [{ "id": "abstand", "titel": "Kameraabstand", "min": 2, "max": 10, "schritt": 0.1, "wert": 3.4, "einheit": "m", "beschreibung": "…" }],
  "wahl": null, "begruendung": "" }
```

Field names are German: `titel` (title), `frage` (question: what the choice is about), `varianten` (variants), `beschreibung` (description: what sets this variant apart), `bild` (image), `wahl` (choice), `begruendung` (reasons), `regler` (sliders) with `schritt` (step), `wert` (value), `einheit` (unit).

`bild` and `html` are paths relative to the artifact folder; one of the two is enough. Show real differences, not shades of the same idea. After the choice, `wahl` and `begruendung` are in the file. Reference for `--ref`: `variante:A`.

Sliders are for questions that must be seen rather than described (distance, speed, colour, density). They are optional. Every HTML variant receives the current values as a message when it loads and on every move, and redraws itself with them:

```js
addEventListener('message', (e) => { if (e.data && e.data.coop === 'regler') draw(e.data.werte) })  // { abstand: 3.4, … }
```

The variant runs sealed off and cannot send anything back. With sliders and only one variant there is nothing to choose; then the values are sent. After sending, each value set is in `regler[].wert`. Reference for `--ref`: `regler:<id>`.
