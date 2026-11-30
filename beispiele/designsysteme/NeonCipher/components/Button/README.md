Löst eine Aktion aus; die gefüllte Cyan-Variante ist die eine primäre Aktion eines Screens.

## Was du lieferst

- Ein `<button class="nc-btn">` mit kurzem Text (ein bis zwei Wörter, Verb zuerst). Versalien setzt das CSS – im Markup normal schreiben.
- Variante über eine Zusatzklasse: `nc-btn--outline` (sekundär), `nc-btn--quiet` (tertiär, ohne Fläche), `nc-btn--accent` (Marken-Akzent in `magenta`), `nc-btn--danger` (destruktiv).
- Größe: ohne Klasse `control-md`; `nc-btn--sm` für dichte Desktop-Toolbars; `nc-btn--lg` auf Touch.
- Deaktiviert über `disabled` oder `aria-disabled="true"`.

## Regeln

- Höchstens ein gefüllter Cyan-Button pro Ansicht. Alles Weitere ist `outline` oder `quiet`.
- `nc-btn--accent` ist für Marken-Momente (Upgrade, Onboarding), nie für Standardaktionen und nie neben einem gefüllten Cyan-Button.
- Destruktive Aktionen heißen beim Namen („Session löschen“, nicht „OK“). `magenta` ist kein Ersatz für `danger`.
- Text auf gefüllten Buttons ist immer `on-neon`, nie Weiß.
- Auf Android immer `nc-btn--lg` (48 px Mindesthöhe).
- Jede Taste außer `quiet` hat eine Seitenfläche (`depth`) und ein Glanzlicht; beim Drücken sinkt die Fläche um 3 px ein.
- Night: die Seitenfläche ist der tiefe Ton der Füllung (`cyan-deep`, `magenta-deep`, `danger-deep`); Glow erscheint nur bei Hover.
- Day: Körper und Kante sind Tinte, dazu ein harter, versetzter Schatten. Kein Glow.
- Beschriftung der `outline`-Variante ist `cyan-ink` (Night) bzw. `ink` (Day) – nie die Füllfarbe `cyan`.

## Umsetzung außerhalb des Webs

Die abgeschrägte Form (`cut-sm`, oben links und unten rechts) entspricht in Jetpack Compose `CutCornerShape(topStart = 6.dp, bottomEnd = 6.dp)`. Farbiger Glow ist auf Android teuer – dort entfällt er; der Pressed-Zustand wechselt stattdessen die Füllung. Der harte Schatten des Day-Themes ist eine zweite, um 3 dp versetzte Form in `ink` hinter dem Button.
