Zeigt ein Icon aus `assets/Icons/` in der Schriftfarbe seiner Umgebung.

## Was du lieferst

- Ein `<span class="nc-icon" aria-hidden="true">` mit `style="--nc-icon: url(…)"`, wobei die URL auf die SVG-Datei des Icons zeigt.
- Größe: ohne Zusatz 20 px (im Text, in Buttons); `nc-icon--lg` für 24 px (Touch-Ziele, alleinstehend).
- Farbe: keine eigene. Das Icon übernimmt `color` vom Elternelement – also `ink`, `ink-muted`, eine `*-ink`-Farbe oder `on-neon` in gefüllten Buttons.

## Regeln

- In Buttons steht das Icon vor dem Text; der Abstand kommt vom Button (`space-2`).
- Ein Icon ohne Text braucht am Bedienelement ein `aria-label`. Dekorative Icons bleiben `aria-hidden`.
- Nie eine Neon-Füllfarbe (`cyan`, `magenta` …) als Icon-Farbe auf hellem Grund: dafür gibt es `cyan-ink` und Geschwister.
- Icons nicht drehen, spiegeln, füllen oder mit Glow versehen. Für „lädt“ einen Text verwenden, kein rotierendes `refresh`.
- Nicht als `<img>` einbinden: Dann bleibt die feste Zeichenfarbe der Datei stehen und das Icon folgt dem Theme nicht.
