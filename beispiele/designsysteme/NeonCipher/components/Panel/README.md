Der Standard-Container: eine Platte mit Lichtkante, sichtbarer Dicke und zwei abgeschrägten Ecken (`cut-lg`, oben links und unten rechts).

## Was du lieferst

- Ein Block-Element mit `class="nc-panel"` und beliebigem Inhalt.
- Optional als Kopf: `<span class="nc-panel__id">` – die Kennung als Klebeband-Etikett, das schief über der oberen Kante sitzt – und `<h3 class="nc-panel__title">`. Fließtext in `<p class="nc-panel__body">`.
- `nc-panel--raised` für eine Karte, die auf einem anderen Panel liegt (`surface-raised` statt `surface`).
- `nc-panel--active` für den einen ausgewählten oder fokussierten Container der Ansicht.

## Regeln

- Night: die Kante läuft von `edge-hi` nach `edge-lo`, die Platte wirft einen Schatten und zeigt ihre Dicke (`depth`). Das aktive Panel hat eine Cyan-Kante, ein Cyan-Etikett und Glow.
- Day: 2 px Tintenkante und harter Schatten; das aktive Panel bekommt ein Cyan-Etikett und einen Schatten in `cyan-deep`.
- Das Etikett ist höchstens drei Wörter lang. Über dem Panel `space-2` frei lassen, damit es nicht anstößt.
- Höchstens ein `nc-panel--active` pro Ansicht. Leuchten alle, leuchtet keins.
- Der aktive Zustand steht zusätzlich im Text (Kennung „aktiv“, `aria-current` o. ä.) – Rahmenfarbe allein reicht nicht.
- Nicht tiefer als zwei Ebenen schachteln: Panel → raised Panel. Darunter mit Trennern (`line`) arbeiten.
- Schräge und Etikett sind das Ornament. Keine weiteren Zierelemente (Schraffuren, Pseudo-Barcodes, Zierkreise).

## Umsetzung außerhalb des Webs

Compose: `CutCornerShape(topStart = 16.dp, bottomEnd = 16.dp)` mit `BorderStroke(1.dp, line)`. Wo ein Systemcontainer nicht geschnitten werden kann (System-Dialog, Snackbar), gilt `radius-sm`.
