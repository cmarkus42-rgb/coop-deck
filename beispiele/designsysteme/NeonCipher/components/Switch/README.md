Schaltet eine Einstellung sofort ein oder aus.

## Was du lieferst

- Ein `<label class="nc-switch">` mit drei Kindern in dieser Reihenfolge: `<input type="checkbox" role="switch">`, `<span class="nc-switch__track">`, `<span class="nc-switch__label">` mit der Beschriftung.
- Zustand über `checked` und `disabled` am Input.
- Touch: `nc-switch--lg` hebt die Zeilenhöhe auf `control-lg`.

## Regeln

- Ein Switch wirkt sofort, ohne Speichern-Button. Braucht die Änderung eine Bestätigung, ist es eine Checkbox in einem Formular.
- Die Beschriftung nennt die Sache („Auto-Sync“), nicht den Zustand („Auto-Sync an“).
- Ein und Aus unterscheiden sich in Position, Füllung und Rahmen – nie nur in der Farbe.
- Die ganze Zeile ist die Klickfläche; den Switch nicht ohne Label einsetzen.
- Der Schalter gleitet mit `dur-base` und `ease-out`, ohne Überschwingen.
