Segmentierter Balken für Fortschritt oder Auslastung, immer mit dem Zahlenwert daneben.

## Was du lieferst

- Ein `<div class="nc-meter">` mit `style="--value: N"` (0–100) und den passenden ARIA-Attributen: `role="progressbar"` für einen laufenden Vorgang, `role="meter"` für einen Messwert; dazu `aria-valuenow`, `aria-valuemin`, `aria-valuemax` und `aria-label`.
- Darin `<div class="nc-meter__head">` mit `<span class="nc-meter__label">` (was gemessen wird) und einem zweiten `<span>` mit dem Wert in Ziffern.
- Darunter `<div class="nc-meter__track"><span class="nc-meter__fill"></span></div>`.
- Zustand über `nc-meter--warning` oder `nc-meter--danger`; `nc-meter--accent` für eine zweite Datenreihe in `magenta`.

## Regeln

- Die Spur ist `track`: in Night die Mulde, in Day tintenschwarz. Die Segmente sind schräg geschnitten, die Füllung trägt ein Glanzlicht.
- Der Wert steht immer als Zahl im Kopf (Stil `data`). Der Balken ist die Illustration, die Zahl die Information.
- Warn- und Fehlerzustand stehen als Wort neben der Zahl („84 % · Warnung“), nicht nur als Farbe.
- Die Schwellen legt das Produkt fest, nicht die Komponente. Sie wechselt die Farbe nie von selbst.
- Die Füllung animiert mit `dur-slow` und `ease-out`. Keine Dauerschleifen, kein Pulsieren, kein Scan-Effekt; für unbestimmte Dauer einen Text („Verbinde …“) statt eines endlosen Balkens.
