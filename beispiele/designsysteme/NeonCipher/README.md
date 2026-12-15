Neon ist Signal, der Rest ist Material. Ein kantiges, lautes System für Web-, Electron- und Android-Oberflächen in zwei Themes: `night` betont mit Licht, `day` mit Masse. Flächen sehen aus wie gefräste Platten, Tasten haben Dicke, Etiketten kleben schief – und Neon steht nur dort, wo etwas bedienbar, ausgewählt oder wichtig ist.

## Grundsätze

1. **Neon ist rationiert.** `cyan` heißt „hier passiert etwas“: primäre Aktion, Auswahl, Fokus. `magenta` ist Marken-Akzent. Der Grund bleibt `ground`, `surface`, `ink` – damit das Neon knallen kann.
2. **Alles hat Material.** Nichts ist eine flache Fläche mit Haarlinie. Platten (Panel, Dialog, Listenzeile) haben Lichtkante (`edge-hi`), Schattenkante (`edge-lo`), sichtbare Dicke (`depth`) und einen Verlauf von `surface-raised` nach `surface`. Tasten haben eine Seitenfläche und sinken beim Drücken ein. Eingaben liegen vertieft in einer Mulde (`well` mit `sunk`). Alles aus Verläufen und Schatten – keine Bilddateien, keine Texturen.
3. **Nichts ist dünn.** Keine Linie unter 2 px (`stroke-md`), keine Schrift unter 12 px, Beschriftungen in Gewicht 600 oder 700. Menüeinträge und Listenzeilen stehen in `ink`, nicht in `ink-muted`.
4. **Punk mit fünf Mitteln – und nur diesen.** Die Schräge (`cut-*`) an Aktionen und Platten. Das Klebeband-Etikett: schräg geschnitten, um 1.5° verdreht, über die Plattenkante geklebt. Der Stempel: gefüllte, schiefe Statusmarke. Warnstreifen (`nc-stripes`) in `warning` und `on-neon`, ausschließlich für Gefahr. Der Fehldruck: Titel mit hartem Versatz in `misprint`. Keine Scanlines, kein Glitch-Flackern, keine Zierkreise, keine Pseudo-Barcodes.
5. **Dunkel, nicht schwarz.** `night` steht auf einem mittleren Indigo (`ground`): Text in `ink` hält rund 12:1. Die Flächen nicht weiter abdunkeln, um Neon „knalliger“ zu machen. Reines Schwarz und reines Weiß kommen als Grund nicht vor.
6. **Night leuchtet, Day stempelt.** In `night` zeigen Glow und Glanzlicht (`shine`) Fokus, Hover und Aktives. In `day` gibt es keinen Glow: Tintenkanten, harte versetzte Schatten, Neon als Druckfarbe.
7. **Lesbarkeit schlägt Stimmung.** Jeder Text hält 4.5:1 auf seiner Fläche, in beiden Themes. Schiefes, Versatz und Glanz gehören an Titel, Etiketten und Flächen – nie an Fließtext, Eingaben oder Tabellenwerte.
8. **Bewegung ist kurz.** Übergänge antworten auf Eingaben und enden ruhig. Nichts pulsiert, flackert oder läuft in Schleife.

## Farbe

- Flächen: `ground` (App) → `surface` (Panel) → `surface-raised` (Karte, Menü) → `surface-overlay` (Hover, Popover). Höhe zeigt die Fläche; `lift` nur für wirklich Schwebendes.
- **Füllung und Schrift sind getrennte Tokens.** `cyan`, `magenta`, `violet`, `success`, `warning`, `danger` sind Füllungen und in beiden Themes dieselben Neonwerte; darauf steht immer `on-neon`. Für Text und Linien in diesen Farben gibt es `cyan-ink`, `magenta-ink`, `violet-ink`, `success-ink`, `warning-ink`, `danger-ink`. Nie eine Füllfarbe als Textfarbe verwenden – in `day` wäre sie unlesbar.
- In `day` hält Neon auf Papier keinen Kontrast. Jede Neon-Füllung steht dort entweder in einer Tintenkante (`line-strong`) oder auf `track`.
- Text: `ink` für Inhalt, `ink-muted` für Sekundäres, `ink-faint` für Platzhalter und Metadaten.
- Rahmen: `line` ist Trenner, immer 2 px. Was bedienbar ist, bekommt `line-strong` oder eine Füllung. Plattenkanten laufen von `edge-hi` nach `edge-lo`.
- Tiefe: `cyan-deep`, `magenta-deep`, `danger-deep` sind die Seitenflächen der Tasten, `well` die Mulde, `shine` das Glanzlicht, `shade` der Schlagschatten. Keiner dieser Töne ist je Textfarbe.
- Ausgewählte Zeilen und eingeschaltete Zustände füllen mit `cyan-wash`, nicht mit vollem `cyan`.
- Muss eine Fläche einen Zustand tragen (Zeile mit Fehler, geänderter Wert, Hinweis), füllt sie mit `success-wash`, `warning-wash`, `danger-wash` oder `violet-wash`; Text darauf in `ink`, das Wort bleibt (seit 25.11.2026).
- Status ist eine Lampe mit Wort, kein Kästchen: eine kleine leuchtende Form (Kreis, Dreieck, Quadrat, Raute) in der Statusfarbe, daneben das Wort in `ink`. `success` und `danger` unterscheiden sich in der Helligkeit, nicht nur im Farbton. In `day` ist Statustext Tinte; die Farbe sitzt in der Füllung.
- `magenta` und `danger` liegen im Farbton nah beieinander. Deshalb: `magenta` signalisiert nie einen Zustand und nie eine destruktive Aktion; `danger` erscheint nie ohne Wort.
- Diagramme: Reihenfolge `cyan`, `magenta`, `violet`, `warning`, in `day` auf `track` oder mit Tintenkante. Mehr als vier Reihen über Muster oder Beschriftung trennen.

## Typografie

- `display`, `h1`–`h3`, `action` und `status` in Chakra Petch (`--font-display`), Gewicht 700: kantig und laut, für Titel, Tasten, Tabs, Etiketten. Nie für Fließtext.
- `body-lg`, `body`, `body-sm`, `label` in IBM Plex Sans (`--font-text`): alles, was gelesen wird. Standard ist `body` mit 16 px.
- `data`, `overline`, `code` in JetBrains Mono (`--font-mono`), Gewicht 600 für Werte und Labels: alles, was gemessen, gezählt oder kopiert wird.
- Versalien in `action`, `status` und `overline`, mit der Laufweite des Stils. Keine Versalien in Sätzen.
- Fehldruck (`nc-title`): nur an Titeln ab 24 px. Der Versatz ist hart (keine Unschärfe) und sitzt rechts unten.
- Die Schriftdateien liegen in `fonts/`: Chakra Petch in den Schnitten 500, 600 und 700, IBM Plex Sans und JetBrains Mono als variable Schriften. Jede Plattform bündelt diese Dateien – Web und Electron per `@font-face`, Android unter `res/font`. Nichts von einem Font-CDN laden.
- Alle drei stehen unter der SIL Open Font License 1.1; die Lizenztexte liegen in `licenses/` und werden mit ausgeliefert. Die Dateien unverändert lassen: „Plex“ ist ein reservierter Schriftname.

## Form und Abstand

- Raster: 4 px (`space-1`). Abstände nur aus der Skala `space-1` bis `space-12`.
- Abgeschrägt (`cut-*`): Tasten, Tabs, Panels, Dialoge. Rechteckig (`radius-xs`): Inputs, Switches, Tabellen, Listenzeilen. Schräg geschnitten und verdreht: Etiketten und Stempel.
- Linien: `stroke-md` (2 px) für Rahmen und Trenner, `stroke-lg` (3 px) für Grundlinien und Kopfkanten, `stroke-xl` (6 px) für den Markierungsbalken des aktuellen Eintrags.
- Runde Formen gibt es nur für Avatare und Statuslampen (`radius-pill`).
- Höhen: `control-md` auf Web und Desktop, `control-sm` nur in dichten Desktop-Toolbars, `control-lg` für alles auf Touch.
- Verdrehtes braucht Luft: Über einem Panel mit Etikett mindestens `space-2` frei lassen.

## Zustände

- **Hover:** `night` – Glow auf gefüllten Tasten, Markierungsbalken auf Zeilen. `day` – der harte Schatten wächst. Auf Touch gibt es keinen Hover.
- **Pressed:** Die Taste sinkt um 3 px in ihre Seitenfläche. In beiden Themes.
- **Fokus:** 2 px durchgezogener Ring in `focus`, mit Abstand; an Feldern zusätzlich `signal`. Immer sichtbar bei Tastaturbedienung.
- **Ausgewählt:** `cyan-wash` als Füllung plus Markierungsbalken (`stroke-xl`) in `cyan` (Night) bzw. `ink` (Day), dazu fettere Schrift. Gewählte Tabs sind voll in `cyan` gefüllt.
- **Deaktiviert:** `surface-overlay` als Füllung, `ink-faint` als Text, kein Glanz, kein Glow.

## Bewegung

- `dur-fast` für Hover, Pressed und Fokus; `dur-base` für Switches, Tabs und kleine Flächen; `dur-slow` für Panels, Sheets und Seitenwechsel.
- `ease-out` für alles, was erscheint oder reagiert; `ease-in` nur für Verschwinden.
- Animiert werden Opazität, Transform und Farbe – nicht Layout.
- Bei `prefers-reduced-motion` (Android: „Animationen entfernen“) entfallen alle Übergänge.

## Sprache

- Kurz, sachlich, im Aktiv. Buttons beginnen mit dem Verb: „Deploy“, „Session löschen“.
- Kennungen und Labels in `overline` dürfen technisch klingen („Node 02“, „Uplink“); Sätze nicht. Kein Hacker-Jargon, kein Leetspeak, keine erfundenen Systemmeldungen als Dekoration.
- Fehlertexte sagen, was passiert ist und was gültig wäre.
- Keine Emoji.

## Logo

- Das Cipher-Logo liegt in `assets/Logos/`: die Vorlage als PNG und eine daraus nachgezogene Vektorfassung, die in der Schriftfarbe zeichnet und so beiden Themes folgt. Eingebunden wird es inline über die Komponente Logo.
- Es steht in `ink` oder `cyan-ink`, nie in `magenta`, nie mit Glow oder Schatten, mindestens 24 px groß.
- Das Logo ist rund und flächig gezeichnet, das System kantig und linear. Der Gegensatz bleibt stehen: Das Logo wird nicht an die Schräge angepasst.

## Icons

- Der eigene Satz liegt in `assets/Icons/`: 55 Linien-Icons auf 24er-Raster, 2 px Strich, eckige Enden und Ecken. Keine anderen Icon-Bibliotheken mischen; fehlt ein Motiv, im selben Raster nachzeichnen.
- Einbinden über die Klasse `nc-icon` (siehe Komponente Icon): Das Icon nimmt die Schriftfarbe seiner Umgebung an und folgt damit beiden Themes. Die Dateien selbst tragen eine feste Zeichenfarbe und sind nicht als `<img>` in der Oberfläche gedacht.
- 20 px im Text und in Buttons, 24 px (`nc-icon--lg`) in Touch-Zielen und als alleinstehendes Icon.
- Ein Icon allein ist kein Label: Icon-Buttons brauchen `aria-label`, Status-Icons stehen neben dem Wort.
- `status-ok`, `status-warning`, `status-error`, `status-info` tragen dieselben Formen wie die Status-Tags (Kreis, Dreieck, Quadrat, Raute).

## Plattformen

- **Theme setzen:** `data-theme="night"`, `data-theme="dusk"`, `data-theme="ember"`, `data-theme="scuba"`, `data-theme="scuba-day"` oder `data-theme="day"` am Wurzelelement. `dusk` (seit 24.11.2026, für das Coop Deck) ist eine gedämpfte zweite Nacht: Grund in Grau-Blau-Grün statt Indigo, dieselben Neonfüllungen, dieselben Regeln wie `night` (Glow, Glanz), jeder Text hält 4.5:1. `ember` (seit 02.12.2026, für das Coop Deck) ist eine warme dritte Nacht: Grund in Umbra und Rost, Kanten in Sand, Schrift in Creme, dieselben Neonfüllungen und Regeln wie `night`; Cyan steht darauf als Gegenfarbe, die Titel mit Fehldruck stehen in Neongelb (`title-ink`) über bernsteinfarbenem Versatz statt in Tinte über Magenta, jeder Text hält 4.5:1. `scuba` (seit 15.12.2026, für das Coop Deck, Motto „yellow scuba gear“) ist eine vierte Nacht unter Wasser: Grund in tiefem Petrol, Mulde und Schattenkante in Neopren-Schwarzblau, das Glanzlicht (`shine`) leicht cyan wie Wasserlicht, dieselben Neonfüllungen und Regeln wie `night`; die Titel mit Fehldruck stehen in Signalgelb (`title-ink`) über tiefem Cyan (`misprint` = `cyan-deep`), `warning-wash` ist ein sattes Flaschengelb, jeder Text hält 4.5:1. `scuba-day` (seit 15.12.2026, für das Coop Deck) ist das helle Gegenstück, ein zweiter Tag in Signalgelb: Grund, Flächen und Platten in Gelbstufen von Tauchflasche und Jacket (`ground` #f0cd3c, `surface` #f6db66, `surface-raised` #fbe892, `surface-overlay` #e3bb26, `well` #fdf2c0; hell, nicht grell, kein Weiß), Schrift, Kanten und harte Schatten in Neopren-Blauschwarz (`ink` #111c22), Cyan als Text in tiefem Petrol (`cyan-ink` #0a4c5a), `warning-wash` in Bojen-Orange, die Titel in Tinte über dunkelgelbem Fehldruck (`misprint` #a88000). Es folgt allen Regeln von `day` (Tintenkante, harter Schatten, kein Glow); in `components/bundle.css` gelten die Day-Regeln für beide (`:is([data-theme="day"], [data-theme="scuba-day"])`). Volle Auswahl darf dort statt in Neon-Cyan in `cyan-ink` mit Schrift in `surface-raised` stehen (7.8:1), weil Cyan auf Gelb nur als Spielzeugfarbe trägt; so macht es das Coop Deck, das im Tauchgang das Fenster in `scuba-day` und Terminal und Seiten in `scuba` zeigt. Jeder Text hält 4.5:1; erzeugt mit `_werkzeug/neoncipher_scuba_day.py`. `night` ist der Standard; `day` ist für helle Umgebungen und als bewusste Stilwahl gedacht, nicht als abgeschwächte Kopie.
- **Web und Electron:** Komponenten über die Klassen aus `components/bundle.css` (Präfix `nc-`), Werte über die CSS-Variablen der Tokens. Schräge per `clip-path` auf Pseudo-Elementen, damit Fokusring, Glow und Schatten nicht abgeschnitten werden. Schatten an geschnittenen Formen sind `drop-shadow`-Filter – sparsam einsetzen, nicht auf Hunderte Listenzeilen.
- **Electron:** Fensterhintergrund `ground` des aktiven Themes, damit beim Start nichts aufblitzt. `control-sm` ist für Toolbars erlaubt.
- **Android (Compose):** Tokens als `Color`, `Dp` und `TextStyle` abbilden, je Theme ein `ColorScheme`; Schräge mit `CutCornerShape`. Farbiger Glow entfällt auch in `night` – Fokus und Auswahl zeigen Kante und Füllung; Dicke und Lichtkante entstehen durch eine versetzte zweite Form und einen Verlauf. Der harte Schatten von `day` ist eine versetzte zweite Form in `ink`, kein `elevation`. Alle Bedienelemente mindestens `control-lg` hoch.
- **Aufbau einer Ansicht:** Navigation (Seitenleiste ab etwa 840 px, sonst untere Leiste) → Kopf mit Titel und höchstens einer primären Aktion → Tabs für gleichrangige Teilansichten → Inhalt in Panels, Listen oder Tabellen. Dialoge nur für Entscheidungen, die nicht warten können.
- Messwerte in Mulden (Readout), Hinweise über dem Inhalt (Banner), Wahl aus wenigen Werten (Segment) und die Sekundärtaste `nc-btn--secondary` sind seit 25.11.2026 Teil des Systems (aus der Systemübersicht).
- `components/Showcase/preview.html` zeigt einen Beispiel-Screen mit den Komponenten im Zusammenspiel und einem Umschalter zwischen beiden Themes.
