Führt zu den Hauptbereichen der Anwendung: als Seitenleiste auf Desktop, als untere Leiste auf Telefonen, dazu eine Kopfleiste.

## Was du lieferst

- **Seitenleiste:** ein `<nav aria-label="…">` mit `<div class="nc-nav">`; darin `nc-nav__item`-Links, optional gegliedert durch `<span class="nc-nav__label">`. Jeder Eintrag: optional ein Icon, der Name, optional `<span class="nc-nav__count">`.
- **Untere Leiste:** `<nav class="nc-nav nc-nav--bar">` mit drei bis fünf `nc-nav__item`, jeweils Icon (`nc-icon--lg`) über dem Namen.
- **Kopfleiste:** `<header class="nc-topbar">` mit optionalem Logo, `<h1 class="nc-topbar__title">` und `<div class="nc-topbar__end">` für Icon-Buttons (`nc-btn--quiet nc-btn--icon`, mit `aria-label`).
- Der aktuelle Bereich trägt `aria-current="page"`.

## Regeln

- Seitenleiste ab etwa 840 px Breite (Web, Electron, Tablets), darunter die untere Leiste. Nie beide zugleich.
- In der unteren Leiste hat jeder Eintrag Icon und Wort; nur Icons reichen nicht.
- Einträge stehen in `ink`, Gewicht 500. Der aktuelle Eintrag hat einen 6 px starken Balken (Night: Cyan, Day: Tinte), eine Füllung (`cyan-wash` bzw. `cyan`) und fette Schrift.
- Zähler stehen in Mono und zweistellig, damit die Spalte nicht springt.
- Die Navigation enthält Orte, keine Aktionen. „Neue Session“ ist ein Button in der Ansicht.
- Höchstens zwei Ebenen: Gruppen-Label und Einträge. Tiefere Strukturen gehören in die Ansicht (Tabs, Liste).

## Umsetzung außerhalb des Webs

Compose: `NavigationRail` bzw. `NavigationBar` mit den Token-Farben; den Indikator als rechteckige Fläche in `cyan-wash` statt der Standard-Pille. Electron: Die Kopfleiste kann als Ziehbereich des Fensters dienen (`-webkit-app-region: drag`, Buttons davon ausgenommen).
