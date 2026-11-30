Unterbricht für eine Entscheidung, die nicht warten kann.

## Was du lieferst

- Ein natives `<dialog class="nc-dialog">` (per `showModal()` geöffnet) oder ein `<div class="nc-dialog" role="dialog" aria-modal="true">` in einem `<div class="nc-scrim">`.
- Bei destruktiven Entscheidungen als erstes Kind `<div class="nc-stripes" aria-hidden="true">` – der Warnstreifen.
- Darin `<h2 class="nc-dialog__title">`, `<p class="nc-dialog__body">` und `<div class="nc-dialog__actions">` mit den Buttons; Titel und Text per `aria-labelledby` und `aria-describedby` verknüpft.
- Bei der `div`-Variante liefert die Anwendung Fokusfalle, Escape zum Schließen und die Rückgabe des Fokus.

## Regeln

- Der Titel ist die Frage oder Aussage in einem Satz; der Text sagt, was passiert und ob es umkehrbar ist.
- Höchstens zwei Aktionen. Die bestätigende steht rechts und benennt die Tat („Session löschen“), die abbrechende links als `nc-btn--quiet`.
- Destruktive Bestätigung ist `nc-btn--danger`; der Fokus liegt beim Öffnen auf „Abbrechen“.
- Kein Dialog für Erfolgsmeldungen, Hinweise oder Formulare mit mehr als drei Feldern.
- Der Dialog ist höchstens 480 px breit: eine Platte mit Dicke und Schatten (Night) bzw. Tintenkante und hartem Schatten (Day). Der Titel trägt den Fehldruck-Versatz. Kein Glow.
- Warnstreifen nur, wenn die Aktion etwas zerstört. Nie als Schmuck.
- Nie Dialog über Dialog.

## Umsetzung außerhalb des Webs

Compose: `Dialog` mit `CutCornerShape(topStart = 16.dp, bottomEnd = 16.dp)`; auf kleinen Bildschirmen als Bottom Sheet mit denselben Inhalten.
