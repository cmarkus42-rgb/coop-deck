Stellt gleichartige Datensätze in Spalten gegenüber, damit Werte vergleichbar werden.

## Was du lieferst

- Ein `<table class="nc-table">` mit `<thead>` und `<tbody>`, umschlossen von `<div class="nc-table-wrap">`, damit schmale Bildschirme horizontal scrollen.
- Zahlenspalten tragen `nc-table__num` an `<th>` und `<td>`: rechtsbündig, Mono.
- Eine ausgewählte Zeile trägt `aria-selected="true"`.

## Regeln

- Text linksbündig, Zahlen rechtsbündig, Einheiten in den Spaltenkopf oder mit geschütztem Leerzeichen an den Wert.
- Der Kopf ist ein durchgehender Balken (Night: `surface-overlay`, Day: Tinte) mit kurzen Spaltenköpfen in Mono-Versalien.
- Zeilen trennt `line` in 2 px; es gibt keine Zebrastreifen und keine senkrechten Linien. Die erste Spalte ist fett.
- Die gewählte Zeile trägt `cyan-wash` und links den Markierungsbalken.
- Status steht als StatusTag in einer eigenen Spalte, nicht als eingefärbte Zeile.
- Fehlende Werte sind ein Halbgeviertstrich, kein leeres Feld und keine Null.
- Auf Telefonen mit mehr als vier Spalten zur Liste wechseln.
