Tastenreihe für eine Wahl aus wenigen gleichrangigen Werten (Filter, Farbschema, Zeitraum), dazu die Sekundärtaste. Seit 25.11.2026, aus der Systemübersicht.

## Was du lieferst

- `<div class="nc-seg" role="group" aria-label="…">` mit `<button type="button" aria-pressed="true|false">` je Wert. Genau eine Taste ist gedrückt.
- Sekundärtaste: `nc-btn nc-btn--secondary` für jede Aktion neben der einen primären (`nc-btn`). Als Schalter mit `aria-pressed`: gedrückt ist `cyan-wash` mit cyan Seitenfläche.

## Regeln

- Segment wählt, Tabs navigieren: Wechselt der Inhalt der Ansicht, sind es Tabs (`nc-tabs`), filtert oder stellt es etwas ein, ist es ein Segment.
- Die gedrückte Taste ist voll `cyan` mit `on-neon`, in Day ebenso, die Mulde hat dort eine Tintenkante.
- Höchstens fünf Werte. Mehr gehört in ein Auswahlfeld.
- Primär ist cyan und einmal je Bereich. Alles andere ist sekundär (Material) oder leise (`nc-btn--quiet`), sonst ist Neon nicht mehr rationiert.
