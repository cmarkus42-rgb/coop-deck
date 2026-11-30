Wechselt zwischen gleichrangigen Ansichten desselben Objekts.

## Was du lieferst

- Einen Container `<div class="nc-tabs" role="tablist" aria-label="…">` mit je einem `<button class="nc-tab" role="tab">` pro Ansicht.
- Genau ein Tab trägt `aria-selected="true"`, alle anderen `"false"`. Das Umschalten und die Pfeiltasten-Bedienung liefert die Anwendung.
- Touch: `nc-tabs--lg` hebt die Tabs auf `control-lg`.

## Regeln

- Zwei bis sechs Tabs, jeweils ein Wort. Mehr Ansichten gehören in die Navigation.
- Die Reihenfolge bleibt fest; Tabs erscheinen und verschwinden nicht je nach Zustand.
- Tabs sind eine Reihe abgeschrägter Tasten auf einer 3 px starken Grundlinie. Die gewählte ist voll in `cyan` gefüllt, mit Schrift in `on-neon`; die anderen sind Platten mit Schrift in `ink`.
- Tabs wechseln die Ansicht, sie lösen nichts aus. Aktionen sind Buttons.
- Passen die Tabs nicht in die Breite, scrollt die Leiste horizontal; sie bricht nicht um.
