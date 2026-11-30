Zeigt den Zustand eines Objekts als Lampe mit Wort – ohne Kasten.

## Was du lieferst

- Ein `<span class="nc-tag nc-tag--…">` mit einem Wort oder zwei. Versalien setzt das CSS.
- Genau eine Statusklasse: `nc-tag--success` (Kreis), `nc-tag--warning` (Dreieck), `nc-tag--danger` (Quadrat), `nc-tag--info` (Raute), `nc-tag--neutral` (leerer Ring).
- Optional `nc-tag--stamp` zusätzlich: der Stempel, eine gefüllte, schräg geschnittene und leicht verdrehte Marke.

## Regeln

- Die Lampe trägt die Farbe, das Wort steht in `ink`. So bleibt der Status in Listen und Tabellen lesbar, ohne dass jede Zeile einen Rahmen bekommt.
- Jeder Status hat seine eigene Form. Die Formen nicht tauschen und nicht weglassen: Sie tragen die Bedeutung für alle, die Rot und Grün nicht unterscheiden.
- Night: die Lampe leuchtet (Glanzlicht und Glow in ihrer Farbe). Day: die Form ist mit Tinte umrandet, kein Glow.
- Der Stempel ist für den einen Status, der eine ganze Ansicht bestimmt („Ausfall“, „Deployed“) – höchstens einer pro Ansicht, nie in Tabellenzeilen.
- Das Wort benennt den Zustand („Online“, „Fehler“), nicht die Farbe.
- `magenta` und `cyan` sind keine Statusfarben.
- Tags sind nicht klickbar.
