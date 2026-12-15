/**
 * Adressen der Ansichten rechts, wenn der Kern neu gestartet ist. Ohne DOM, damit Tests sie in Node prüfen.
 *
 * Jeder Start des Kerns bringt einen neuen Port und ein neues Token (`src/core/server.ts`). Eine offene Ansicht trägt
 * noch die alte Adresse: `127.0.0.1:<alter Port>` antwortet nicht mehr, und dieselbe Adresse auf dem neuen Port ohne
 * `?t=` scheitert am alten Cookie mit „Kein Zugriff“. Ebenso tragen die Seiten anderer Rechner den Port des Kerns
 * hier (`<name>.fern.localhost:<Port>`) und ihren Schlüssel, der aus dem Token folgt.
 */

export interface Seitenbasis { basis: string; token: string }
export interface FernBasis extends Seitenbasis { name: string }
/** Was die Oberfläche vom Kern weiß: eigene Seiten und die der anderen Rechner. */
export interface KernStand extends Seitenbasis { fern: FernBasis[] }

const herkunftVon = (adr: string): string | null => {
  try { return new URL(adr).origin } catch { return null }
}

/**
 * Die Adresse, unter der dieselbe Seite beim neuen Kern lädt, ohne Schlüssel (den hängt `mitToken` an); `null`, wenn
 * sie nicht zum Deck oder zu den Seiten eines anderen Rechners gehört oder sich nichts geändert hat.
 * Pfad, Abfrage und Anker bleiben. Projektinhalt unter `/u/<Lesekennung>/p/<Projekt>/` bekommt die neue Lesekennung
 * des Projekts (`lesebasis`), weil sie aus dem Token folgt; ohne sie bleibt die Adresse, wie sie ist.
 */
export function nachNeustart(adr: string, alt: KernStand, neu: KernStand, lesebasis: (pid: string) => string | undefined): string | null {
  let u: URL
  try { u = new URL(adr) } catch { return null }
  if (u.username || u.password) return null
  let basis: Seitenbasis | undefined
  let eigen = false
  if (u.origin === herkunftVon(alt.basis)) { basis = neu; eigen = true }
  else {
    const f = alt.fern.find((x) => herkunftVon(x.basis) === u.origin)
    // Ein getrennter Rechner hat beim neuen Kern (noch) keine Seiten: die Adresse bleibt, bis er wieder da ist.
    if (f) basis = neu.fern.find((x) => x.name === f.name)
    if (basis && f && basis.basis === f.basis && basis.token === f.token) return null
  }
  if (!basis) return null
  if (eigen && neu.basis === alt.basis && neu.token === alt.token) return null
  u.searchParams.delete('t')
  let pfad = u.pathname
  // `/u/<Lesekennung>/p/<Projekt>/<Rest>`; Designsysteme (`/u/<k>/d/…`) zeigt keine Ansicht als Reiter.
  const roh = pfad.split('/')
  if (eigen && roh[1] === 'u') {
    if (roh[3] !== 'p' || !roh[4]) return null
    let pid: string
    try { pid = decodeURIComponent(roh[4]) } catch { return null }
    const lb = lesebasis(pid)
    if (!lb) return null
    pfad = [new URL(lb).pathname.replace(/\/$/, ''), ...roh.slice(5)].join('/')
  }
  return `${new URL(basis.basis).origin}${pfad}${u.search}${u.hash}`
}
