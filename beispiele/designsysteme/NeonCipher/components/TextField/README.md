Einzeiliges Eingabefeld mit Label darüber und optionalem Hilfe- oder Fehlertext darunter.

## Was du lieferst

- Ein `<label class="nc-field">` mit drei Kindern in dieser Reihenfolge: `<span class="nc-field__label">`, `<input class="nc-input">`, optional `<span class="nc-field__hint">`.
- Fehlerzustand: `nc-field--error` am Label, `aria-invalid="true"` am Input, und der Fehlertext im `nc-field__hint` (per `aria-describedby` verknüpft).
- Touch: `nc-field--lg` setzt die Feldhöhe auf `control-lg`.

## Regeln

- Das Label steht immer sichtbar über dem Feld. Ein Platzhalter ist ein Beispiel, kein Label.
- Fehlertexte beginnen mit dem Wort „Fehler:“ und sagen, was gültig wäre. Die Farbe `danger` und das Quadrat davor sind Zusatz, nicht die Botschaft.
- Felder liegen vertieft: Füllung `well`, Innenschatten `sunk`, 2 px Rahmen in `line-strong`.
- Felder sind rechteckig (`radius-xs`), nicht abgeschrägt: Die Schräge gehört Aktionen und Containern, damit Eingaben auf einen Blick als Eingaben erkennbar bleiben.
- Fokus zeigt ein 2 px breiter Ring in `focus` plus `signal` (Night: Glow, Day: harter Schatten). `signal` darf man weglassen (Android), den Ring nicht.
- Fehlerrahmen und Fehlertext nutzen `danger-ink`, nicht `danger`.
- Eingegebener Text ist `ink`; Platzhalter `ink-faint`; Hilfetext `ink-muted`.
