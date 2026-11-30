Ein gemessener Wert in einer Mulde: Lage-Leisten, Kennzahlen, Zähler. Seit 25.11.2026, aus der Systemübersicht.

## Was du lieferst

- `<div class="nc-readout">` mit `<span class="nc-readout__label">` (was gemessen wird, `overline`), `<span class="nc-readout__value">` (der Wert, kurz) und optional `<span class="nc-readout__sub">` (Quelle, Details).
- Zustand über `nc-readout--warning`, `nc-readout--danger` oder `nc-readout--active` (arbeitet jetzt); veraltete Werte mit `nc-readout--stale`.
- Mehrere Readouts nebeneinander stehen auf einem Panel (`nc-panel`), das Panel ist das Gerät, die Readouts die Anzeigen.

## Regeln

- Nur für Gemessenes. Beschreibung, Bedienung und Zustandswörter in Listen bleiben auf der Platte.
- Der Wert steht in `data` (JetBrains Mono 600) in `ink`. Abweichung zeigt der Markierungsbalken links (`stroke-xl`) plus die Schriftfarbe des Zustands (`warning-ink`, `danger-ink`, `cyan-ink`). Gesund ist ruhig: ohne Balken, in Tinte.
- Kein Glow, keine Scanlines, kein Phosphor. Die Mulde ist `well` mit `sunk` und einer Kante von 2 px.
- Veraltet heißt `ink-faint` und kein Balken, nicht durchsichtig.
