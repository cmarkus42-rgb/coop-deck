## Design: NeonCipher

Alle Oberflächen dieses Projekts folgen dem Designsystem in `design/neoncipher/`.

- Lies zuerst `design/neoncipher/README.md` (Markenbuch) und vor jedem Baustein dessen `components/<Name>/README.md`.
- Farben, Abstände, Schrift und Schatten nur über die CSS-Variablen aus `tokens.css` (Quelle: `tokens.json`). Keine eigenen Farbwerte, keine Linie unter 2 px.
- Bausteine über die Klassen aus `components/bundle.css` (Präfix `nc-`). Fehlt ein Baustein, im selben Stil ergänzen und dort ablegen, nicht im Feature-Code.
- Theme über `data-theme="night"` oder `data-theme="day"` am Wurzelelement; beide Themes müssen funktionieren.
- Icons aus `assets/Icons/` über `nc-icon`, Logo aus `assets/Logos/`. Schriften aus `fonts/`, nichts von einem CDN.
- Icon-Pfade: `--nc-icon: url(…)` nur mit absoluter oder wurzelrelativer URL setzen. Bei relativen Pfaden stattdessen `mask-image: url(…)` direkt im `style` des Elements – relative URLs in CSS-Variablen lösen Browser unterschiedlich auf.
- `components/Showcase/preview.html` ist die Referenz für das Zusammenspiel.
