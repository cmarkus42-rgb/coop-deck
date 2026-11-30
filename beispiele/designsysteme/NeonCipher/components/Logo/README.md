Das Cipher-Logo als Inline-SVG, das die Schriftfarbe des Themes übernimmt.

## Was du lieferst

- Den Inhalt von `assets/Logos/cipher-logo-clean.svg` unverändert inline, am `<svg>` die Klasse `nc-logo` sowie `role="img"` und `aria-label="Cipher"`.
- Größe: ohne Zusatz 40 px; `nc-logo--lg` für 64 px. Kleiner als 40 px werden die Leiterbahnen zu fein – darunter nur, wo es nicht anders geht, und nie unter 24 px. Ab etwa 128 px die Fassung mit Körnung (`cipher-logo.svg`) verwenden.
- Farbe: Standard ist `ink`. Für einen Akzent `color` am Elternelement auf `cyan-ink` setzen. Schlüsselloch und Knotenpunkte sind Löcher und zeigen die Fläche dahinter.

## Regeln

- Das Logo steht in `ink` oder `cyan-ink`, nie in `magenta`, nie in einer Statusfarbe, nie mit Glow oder hartem Schatten.
- Neben dem Logo steht der Name in `--font-display`, Versalien, mit `space-3` Abstand.
- Die Zeichnung nicht verändern: nicht abschrägen, nicht in Teilen umfärben, nicht drehen.
- Wo nur eine Bilddatei geht (App-Icon, Favicon, Splash), `cipher-logo-night.svg`, `cipher-logo-day.svg` oder die Vorlage `cipher-logo.png` verwenden.
