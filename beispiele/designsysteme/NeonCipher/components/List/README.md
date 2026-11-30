Senkrechte Folge gleichartiger Einträge; jede Zeile ist eine eigene Platte mit Markierungsbalken links.

## Was du lieferst

- Ein `<ul class="nc-list">` mit `<li>`-Elementen. In jedem `<li>` genau ein `nc-list__item`: als `<a>` oder `<button>`, wenn die Zeile etwas öffnet, sonst als `<div>`.
- In der Zeile, in dieser Reihenfolge: optional ein Icon, `<span class="nc-list__text">` mit dem Titel und optional `<span class="nc-list__meta">`, dann optional ein Abschluss (`nc-list__end` für einen Wert, ein StatusTag, ein Chevron).
- Die aktuelle Zeile trägt `aria-current="true"`, eine ausgewählte `aria-selected="true"`.

## Regeln

- Jede Zeile ist mindestens 56 px hoch und damit touch-tauglich; zwischen den Platten liegt `space-2`.
- Der Titel ist `ink` in Gewicht 600, die Zusatzzeile `ink-muted`; Werte am Ende stehen in Mono.
- Die aktuelle Zeile hat einen Cyan-Balken und `cyan-wash` (Night) bzw. ist voll in `cyan` gefüllt (Day).
- Für sehr lange Listen (Hunderte Zeilen) die Tabelle nehmen: Platten mit Schatten sind dafür zu schwer.
- Eine Zeile hat ein Ziel. Mehrere Aktionen pro Zeile gehören in ein Menü hinter dem Icon `more`.
- Zeilen, die nichts öffnen, bekommen keinen Hover und kein Chevron.
- Ab drei Spalten vergleichbarer Werte ist es eine Tabelle.
