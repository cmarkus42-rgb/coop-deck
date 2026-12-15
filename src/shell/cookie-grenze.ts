/**
 * Wohin die Cookies des Decks gehen dürfen (R-56, erweitert für R-62).
 *
 * Cookies trennen nicht nach Port. `coop_t` trägt den Schlüssel zur Schnittstelle des Kerns und geht nur an
 * `127.0.0.1:<Port des Decks>`. `coop_f` öffnet die Seiten eines anderen Rechners über den Kern hier und geht nur an
 * `<name>.fern.localhost:<Port des Decks>`. Aus jeder anderen Anfrage fallen beide weg, und ein `Set-Cookie` für sie
 * von jeder anderen Adresse wird verworfen. Anfragen an `*.fern.localhost` auf einem anderen Port (oder ohne gültigen
 * Rechnernamen, oder in anderer Schreibweise) werden gar nicht erst gestellt: dort könnte etwas anderes lauschen und
 * bekäme das Cookie, das für diesen Namen gesetzt ist.
 *
 * Ohne Verbindung zum Kern (Port unbekannt) gilt jede Adresse als fremd.
 */
import net from 'net'

export type Herkunft = 'deck' | 'fern' | 'fernFremd' | 'fremd'

const FERN_NAME = /^[a-z0-9][a-z0-9_-]{0,31}\.fern\.localhost$/
const FERN_IRGENDWIE = /(^|\.)fern\.localhost\.*$/

export function herkunft(url: string, port: number | null): Herkunft {
  let u: URL
  try { u = new URL(url) } catch { return 'fremd' }
  const host = u.hostname.toLowerCase()
  const fernartig = FERN_IRGENDWIE.test(host)
  if (!port) return fernartig ? 'fernFremd' : 'fremd'
  const p = u.port || (u.protocol === 'https:' ? '443' : u.protocol === 'http:' ? '80' : '')
  if (u.protocol === 'http:' && host === '127.0.0.1' && p === String(port)) return 'deck'
  if (fernartig) return u.protocol === 'http:' && FERN_NAME.test(host) && p === String(port) ? 'fern' : 'fernFremd'
  return 'fremd'
}

/** Anfragen, die nicht gestellt werden. */
export function abbrechen(url: string, port: number | null): boolean {
  return herkunft(url, port) === 'fernFremd'
}

const COOKIE = { deck: /^coop_t=/i, fern: /^coop_f=/i }
const SETZEN = { deck: /^\s*coop_t\s*=/i, fern: /^\s*coop_f\s*=/i }

/** Kopfzeilen einer Anfrage ohne die Cookies des Decks, die nicht dorthin gehören; andere Cookies bleiben. */
export function anfrageKopf(kopf: Record<string, string>, url: string, port: number | null): Record<string, string> {
  const h = herkunft(url, port)
  const weg = (c: string) => (h !== 'deck' && COOKIE.deck.test(c)) || (h !== 'fern' && COOKIE.fern.test(c))
  const aus: Record<string, string> = {}
  for (const [k, v] of Object.entries(kopf)) {
    if (k.toLowerCase() !== 'cookie') { aus[k] = v; continue }
    const rest = v.split(';').map((c) => c.trim()).filter((c) => c && !weg(c)).join('; ')
    if (rest) aus[k] = rest
  }
  return aus
}

/** Kopfzeilen einer Antwort ohne `Set-Cookie` für Cookies des Decks, die von dieser Adresse nicht kommen dürfen. */
export function antwortKopf(kopf: Record<string, string[]>, url: string, port: number | null): Record<string, string[]> {
  const h = herkunft(url, port)
  const weg = (c: string) => (h !== 'deck' && SETZEN.deck.test(c)) || (h !== 'fern' && SETZEN.fern.test(c))
  return Object.fromEntries(Object.entries(kopf).map(([k, v]) => [k, k.toLowerCase() === 'set-cookie' ? v.filter((c) => !weg(c)) : v]))
}

/** Loopback und „unbestimmt“ in jeder Schreibweise, die der URL-Parser auf eine IP zurückführt (wie `core/fern/weiche.ts`). */
const SCHLEIFE = new net.BlockList()
SCHLEIFE.addSubnet('127.0.0.0', 8, 'ipv4')
SCHLEIFE.addSubnet('0.0.0.0', 8, 'ipv4')
SCHLEIFE.addAddress('::1', 'ipv6')
SCHLEIFE.addAddress('::', 'ipv6')
SCHLEIFE.addSubnet('::ffff:127.0.0.0', 104, 'ipv6')
SCHLEIFE.addSubnet('::ffff:0.0.0.0', 104, 'ipv6')

/** Zeigt die Adresse auf diesen Rechner selbst? Nur http(s) und ws(s); `data:`, `blob:` und Ähnliches nie. */
export function aufDiesenRechner(url: string): boolean {
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (!/^(https?|wss?):$/.test(u.protocol)) return false
  const host = u.hostname.toLowerCase().replace(/\.+$/, '')
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  const ip = host.startsWith('[') ? host.slice(1, -1) : host
  const art = net.isIP(ip)
  return !!art && SCHLEIFE.check(ip, art === 6 ? 'ipv6' : 'ipv4')
}

/**
 * Die Herkunft einer Quelle, wenn sie eine Seite eines anderen Rechners ist. Gelesen wird die Herkunft, nicht der Host:
 * `blob:http://<name>.fern.localhost:<port>/…` hat selbst keinen Host, trägt aber die Herkunft der Seite, die es anlegte.
 */
function fernartig(url: string | null | undefined): URL | null {
  if (!url) return null
  try {
    const o = new URL(url).origin
    if (!o || o === 'null') return null
    const u = new URL(o)
    return FERN_IRGENDWIE.test(u.hostname.toLowerCase()) ? u : null
  } catch { return null }
}

/**
 * Zweite Sperre für Seiten anderer Rechner (R-62). Was von einer `*.fern.localhost`-Herkunft ausgeht, erreicht diesen
 * Rechner nicht: Anfragen, Navigationen, Weiterleitungen und neue Fenster auf 127.0.0.0/8, 0.0.0.0/8, localhost,
 * `*.localhost`, [::1], [::] und deren Abbildungen werden abgebrochen, nur die eigene Herkunft bleibt. Der Kern schreibt
 * Adressen und Weiterleitungen von dort schon um (`core/fern/seiten.ts`); baut eine Seite eine Adresse selbst oder
 * fällt dort etwas durch, hält die Hülle sie hier auf. Auf dem anderen Rechner meinte `127.0.0.1` ihn selbst, hier
 * meint es diesen, mit seinen Diensten und dem Deck.
 *
 * `quellen`: was über den Ursprung bekannt ist (Adresse der Ansicht, des Rahmens, Referrer, Beginn der Navigation).
 * Ist eine davon eine Seite eines anderen Rechners, gilt die Anfrage als von dort.
 */
export function fernAufSchleife(ziel: string, quellen: (string | null | undefined)[]): boolean {
  if (!aufDiesenRechner(ziel)) return false
  // Eine WebSocket-Verbindung zur eigenen Herkunft zählt als dieselbe Herkunft.
  const herkunftVon = (u: URL) => `${u.protocol === 'ws:' ? 'http:' : u.protocol === 'wss:' ? 'https:' : u.protocol}//${u.host}`
  let zu: string
  try { zu = herkunftVon(new URL(ziel)) } catch { return true }
  return quellen.some((q) => { const u = fernartig(q); return !!u && herkunftVon(u) !== zu })
}

/** Partition der Ansichten eines anderen Rechners: je Rechner eine eigene, mit eigenem Speicher und eigenen Cookies. */
export const FERN_PARTITION = /^persist:fern-([a-z0-9][a-z0-9_-]{0,31})$/
export const fernPartition = (name: string) => `persist:fern-${name}`
/** Die eingebaute PDF-Anzeige lädt ihre Teile von zwei festen Adressen im Programm; das ist kein Netz. */
export const PDF_ANZEIGE = /^(chrome-extension:\/\/mhjfbmdgcfjbbpaeojofohoefgiehjai\/|chrome:\/\/resources\/)/

/**
 * Was eine Ansicht in der Partition eines anderen Rechners laden darf (R-62): nur ihre eigene Herkunft
 * `<name>.fern.localhost:<Port des Decks>` (auch als WebSocket), daraus erzeugte `blob:`-Adressen, `data:`, leere Seiten
 * und die PDF-Anzeige. Alles andere bricht ab, gleich ob die Anfrage aus einem Rahmen, einem Worker oder ohne erkennbare
 * Quelle kommt (fail closed). Damit erreicht eine Seite von dort weder diesen Rechner (Loopback, Namen, die dorthin
 * aufgelöst werden) noch das Netz; Verweise nach außen öffnet die Hülle in einem eigenen Web-Reiter.
 */
export function fernErlaubt(url: string, name: string, port: number | null): boolean {
  if (!port) return false
  if (url.startsWith('data:') || url === 'about:blank' || url === 'about:srcdoc' || PDF_ANZEIGE.test(url) || url.startsWith('devtools:')) return true
  let u: URL
  try { u = new URL(url) } catch { return false }
  const eigen = (x: URL) => (x.protocol === 'http:' || x.protocol === 'ws:') && x.hostname === `${name}.fern.localhost` && x.port === String(port) && !x.username && !x.password
  if (u.protocol === 'blob:') { try { return eigen(new URL(u.origin)) } catch { return false } }
  return eigen(u)
}

/** Ein Verweis aus einer Seite eines anderen Rechners, den die Hülle als Web-Reiter öffnen darf: http(s), nicht auf diesen Rechner. */
export function nachAussen(url: string): string | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || aufDiesenRechner(u.href)) return null
  return u.href
}

/**
 * Wohin ein Verweis aus einer Seite eines anderen Rechners geht (neues Fenster oder Navigation aus der Seite): die eigene
 * Herkunft als Reiter im Deck (in der Partition dieses Rechners), eine Adresse außen in den Browser des Systems, nichts
 * auf diesen Rechner. Außen nicht im Deck: ein Reiter dort verlöre, woher er kam, und eine Adresse im Netz, die auf
 * 127.0.0.1 weiterleitet oder deren Name dorthin zeigt, erreichte aus der gewöhnlichen Partition die Dienste hier.
 */
export function fernVerweis(url: string, name: string, port: number | null): { art: 'reiter' | 'extern'; url: string } | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  if (fernErlaubt(u.href, name, port)) return { art: 'reiter', url: u.href }
  const aussen = nachAussen(u.href)
  return aussen ? { art: 'extern', url: aussen } : null
}
