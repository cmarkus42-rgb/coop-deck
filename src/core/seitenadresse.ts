/**
 * Der Schlüssel der Seiten an einer Adresse (R-53). Eine Stelle für Kern (`Deck.mitToken`) und Oberfläche
 * (`mitToken` in `src/ui/app.tsx`), ohne DOM und ohne Node, damit beide dieselbe Prüfung haben und Tests sie sehen.
 *
 * Den Schlüssel bekommt nur genau die Herkunft `basis`, nach dem Zerlegen mit `URL` geprüft: ohne Name und Kennwort und
 * nicht der abgeschottete Teil unter `/u/`, so zerlegt wie im Server (leere Teile fallen weg, jeder Teil entschlüsselt).
 * Ein Vergleich des Anfangs als Text ließe `http://127.0.0.1:<port>@fremd.example/` oder einen längeren Port durch.
 * Alles andere kommt unverändert zurück.
 */
export function mitSchluessel(adr: string, basis: string, schluessel: string): string {
  if (!schluessel) return adr
  let u: URL
  let b: URL
  try { u = new URL(adr); b = new URL(basis) } catch { return adr }
  if (u.origin !== b.origin || u.username || u.password) return adr
  let erster: string
  try { erster = u.pathname.split('/').filter(Boolean).map(decodeURIComponent)[0] ?? '' } catch { return adr }
  if (erster === 'u') return adr
  // Der Anker bleibt am Ende: er trägt, wohin eine Ansicht springen soll.
  const [vorn, anker] = adr.split(/#(.*)/s)
  return vorn + (vorn.includes('?') ? '&' : '?') + 't=' + schluessel + (anker !== undefined ? `#${anker}` : '')
}

/** Nimmt einen Schlüssel aus einem Text, etwa einer Fehlermeldung, bevor sie an eine Session geht. */
export function ohneSchluessel(text: string, schluessel: string): string {
  return schluessel ? text.split(schluessel).join('…') : text
}
