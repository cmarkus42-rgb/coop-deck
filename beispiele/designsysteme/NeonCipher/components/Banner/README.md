Hinweis über dem Inhalt einer Ansicht: Störung, veraltete Daten, Erfolg nach einer Aktion. Seit 25.11.2026, aus der Systemübersicht.

## Was du lieferst

- `<p class="nc-banner" role="status">` mit einem Satz. Info ist die Grundform (Raute in `violet`).
- `nc-banner--warning` (Dreieck) für Prüfen und Veraltet, `nc-banner--danger` (Quadrat, Warnstreifen links) für Ausfall; dann `role="alert"`.

## Regeln

- Nur bei Abweichung zeigen. „Alles in Ordnung“ und „Stand 18:05“ sind keine Banner, sie gehören in den Kopf der Platte.
- Der Text steht in `ink`, die Farbe sitzt in Balken und Lampe. `danger` nie ohne Wort.
- Der Satz sagt, was passiert ist und was gilt („NAS nicht erreichbar. Die Werte sind der letzte bekannte Stand.“).
- Höchstens ein Banner je Ansicht; mehrere Befunde gehören in eine Liste.
