Eine Variantenwahl stellt Entwürfe nebeneinander. Lege Bilder oder HTML-Dateien der Varianten in den Artefaktordner und trage sie in `daten.json` ein:

```json
{ "format": 1, "titel": "…", "frage": "worum es bei der Wahl geht",
  "varianten": [{ "id": "A", "titel": "…", "beschreibung": "was diese Variante ausmacht", "bild": "a.png", "html": "a.html" }],
  "regler": [{ "id": "abstand", "titel": "Kameraabstand", "min": 2, "max": 10, "schritt": 0.1, "wert": 3.4, "einheit": "m", "beschreibung": "…" }],
  "wahl": null, "begruendung": "" }
```

`bild` und `html` sind Pfade relativ zum Artefaktordner; eines von beiden genügt. Zeige echte Unterschiede, keine Abstufungen derselben Idee. Nach der Wahl stehen `wahl` und `begruendung` in der Datei. Bezug für `--ref`: `variante:A`.

Regler sind für Fragen, die man sehen muss statt beschreiben (Abstand, Tempo, Farbe, Dichte). Sie sind freiwillig. Jede HTML-Variante bekommt die aktuellen Werte beim Laden und bei jeder Bewegung als Nachricht und zeichnet sich damit neu:

```js
addEventListener('message', (e) => { if (e.data && e.data.coop === 'regler') zeichne(e.data.werte) })  // { abstand: 3.4, … }
```

Die Variante läuft abgeschottet und kann nichts zurückschicken. Mit Reglern und nur einer Variante gibt es nichts zu wählen; gesendet werden dann die Werte. Nach dem Senden steht jeder eingestellte Wert in `regler[].wert`. Bezug für `--ref`: `regler:<id>`.
