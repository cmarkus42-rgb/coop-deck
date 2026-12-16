/**
 * Seiten eines anderen Rechners (R-62): Artefakte, Dokumente, Dateibrowser, Roadmap, Designsystem samt Schriften und
 * Bausteinen kommen vom Kern dort, durch denselben Tunnel wie die Aufrufe. Hier liegt davon keine Datei.
 *
 * Entscheidung: Der Kern hier reicht durch, unter einer eigenen Herkunft je Rechner, `http://<rechner>.fern.localhost:
 * <port hier>`, auf dem Server, den es ohnehin gibt. Kein zweiter Tunnel und kein weiterer Port. Verworfen: die
 * Oberfläche lädt über einen zweiten Tunnel auf einem Port hier direkt vom Kern dort. Cookies trennen nicht nach Port;
 * das Cookie des Kerns dort (sein Token) hätte das des Kerns hier überschrieben und ginge an jeden Dienst auf
 * `127.0.0.1`, und jeder Prozess hier hätte die Seiten dort über den Port erreicht. Verworfen auch ein Pfad wie
 * `/r/<rechner>/…` unter der Herkunft hier: die Seiten der Typen sprechen `/api/…` und `/lib/…` vom Wurzelpfad an, und
 * eine gemeinsame Herkunft teilte Speicher und Cookie mit den Seiten hier.
 *
 * `*.localhost` führt ohne DNS auf diesen Rechner (RFC 6761; Chromium löst es selbst auf). Jede Herkunft hat ihren
 * eigenen Cookie-Speicher: Das Cookie `coop_f` gilt nur für den Rechnernamen und nur hier, und die Regel aus R-56
 * („das Cookie des Decks geht nur an das Deck“) gilt damit je Rechner.
 *
 * Was durchgeht:
 * - Anfragen mit dem Schlüssel für diesen Rechner (`?t=` beim ersten Laden, danach das Cookie), sonst nur `/u/…` und
 *   `/lib/…`, die auch dort ohne Anmeldung gelten. Nie `/kern…` (Kanal, Beweis) und nie `/api/cli`.
 * - Nach dort gehen weder Cookies noch der Schlüssel von hier; dort meldet sich der Kern hier mit dem Seitenschlüssel
 *   des Fernzugangs an (`x-coop-seiten`). Von Antworten kommen nur Kopfzeilen einer Positivliste zurück (nie
 *   `set-cookie`), Statuscodes nur ganzzahlig 200–599, sonst 502. Adressen des Kerns dort werden auf die Herkunft hier
 *   umgeschrieben (Kopfzeilen und Texte), damit die Richtlinien der Seiten (CSP) weiter greifen.
 * - Eine kaputte Antwort von dort beendet nur diese eine Anfrage, nie den Kern hier.
 * - Fremder Inhalt eines Projekts dort bleibt fremd: der Kern dort liefert ihn abgeschottet aus, wie lokal (V10).
 */
import http from 'http'
import crypto from 'crypto'
import type { Fernrechner } from '.'
import { offeneAdresse, seitenBasis } from './weiche'
import { t } from '../../texte'

export const FERN_HOST = /^([a-z0-9][a-z0-9_-]{0,31})\.fern\.localhost(?::(\d{1,5}))?$/

/** Größte Antwort, die zum Umschreiben gepuffert wird; größere gehen unverändert durch. */
const UMSCHREIBEN_MAX = 24 * 1024 * 1024
const TEXT = /^(text\/(html|css|javascript|plain)|application\/(json|javascript)|image\/svg\+xml)/i
const WEG_NACH_DORT = new Set(['cookie', 'host', 'origin', 'referer', 'x-coop-token', 'x-coop-seiten', 'connection', 'upgrade', 'keep-alive', 'proxy-connection', 'te', 'trailer', 'transfer-encoding'])
/**
 * Kopfzeilen, die von dort zurückkommen dürfen: eine Positivliste. Alles andere (Cookies, Verbindungs- und
 * Übertragungsangaben wie trailer, upgrade, te, proxy-connection, transfer-encoding, content-length) fällt weg.
 */
const ZURUECK = new Set(['content-type', 'cache-control', 'content-security-policy', 'location', 'x-content-type-options', 'etag', 'last-modified',
  'content-disposition', 'content-language', 'access-control-allow-origin', 'retry-after', 'expires', 'vary', 'accept-ranges', 'content-range'])
/** Ein Wert, den `writeHead` sicher annimmt: sichtbare Zeichen, Leerzeichen und Tab, keine Steuerzeichen. */
const WERT = /^[\t\x20-\x7e\x80-\xff]*$/

/** Nur ganzzahlige Statuscodes von 200 bis 599; alles andere von dort gilt als kaputte Antwort. */
export function statusVonDort(code: unknown): number {
  return typeof code === 'number' && Number.isInteger(code) && code >= 200 && code <= 599 ? code : 502
}

/**
 * Ziel einer Weiterleitung von dort, so wie es der Browser hier bekommt, oder nichts. Nur druckbares ASCII: sonst läse
 * der Browser die Bytes anders als diese Prüfung. Ein Pfad bleibt ein Pfad; alles andere geht als die geprüfte,
 * normalisierte Adresse hinaus, damit Prüfung und Browser dieselbe Adresse sehen.
 */
function weiterleitung(ziel: string, hier: string): string | undefined {
  if (!/^[\x21-\x7e]+$/.test(ziel)) return undefined
  if (/^\/(?![\/\\])/.test(ziel)) return ziel
  try {
    const u = new URL(ziel)
    if (u.origin === new URL(hier).origin) return u.href
    return (u.protocol === 'http:' || u.protocol === 'https:') && offeneAdresse(u.href) ? u.href : undefined
  } catch { return undefined }
}

/** Kopfzeilen der Antwort von dort für die Antwort hier, Adressen des Kerns dort umgeschrieben. */
export function kopfVonDort(kopf: http.IncomingHttpHeaders, dort: string, hier: string): Record<string, string | string[]> {
  const aus: Record<string, string | string[]> = {}
  for (const [roh, w] of Object.entries(kopf)) {
    const n = roh.toLowerCase()
    if (!ZURUECK.has(n) || w === undefined) continue
    const werte = (Array.isArray(w) ? w : [w]).map((x) => String(x)).filter((x) => WERT.test(x))
    if (!werte.length) continue
    const um = n === 'location' || n === 'content-security-policy' ? werte.map((x) => x.split(dort).join(hier)) : werte
    // Eine Weiterleitung von dort bleibt auf den Seiten dieses Rechners hier oder geht an eine offene Adresse, nie auf diesen Rechner selbst.
    if (n === 'location') {
      const gut = um.length === 1 ? weiterleitung(um[0], hier) : undefined
      if (gut) aus[n] = gut
      continue
    }
    aus[n] = um.length === 1 ? um[0] : um
  }
  return aus
}

/**
 * Richtlinie, die der Kern hier jeder Seite von dort mitgibt, zusätzlich zu der von dort (beide gelten, die strengere
 * zählt): keine Worker, auch keine Service Worker, Verbindungen nur zur eigenen Herkunft. So hängt die Abschottung nicht
 * allein an dem, was der Kern dort schickt (R-62).
 */
export const SEITEN_RICHTLINIE = "worker-src 'none'; connect-src 'self'"

function sicherGleich(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

/**
 * Schlüssel der Seiten eines Rechners hier, abgeleitet aus dem Schlüssel der Seiten dieses Kerns (R-53), nie aus dem
 * Token der Sessions: sonst schriebe eine Session über die durchgereichten Seiten in Projekte des anderen Rechners.
 */
export function seitenToken(schluessel: string, name: string): string {
  return crypto.createHmac('sha256', schluessel).update(`fern-seiten:${name}`).digest('hex').slice(0, 48)
}

export interface SeitenKontext {
  ferne: Fernrechner
  port: () => number
  /** Schlüssel der Seiten dieses Kerns (`deck.seitenToken`). */
  token: () => string
}

function antworten(res: http.ServerResponse, code: number, text: string, extra: Record<string, string> = {}): void {
  res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra })
  res.end(text)
}

/** Nimmt eine Anfrage an, wenn sie an die Seiten eines anderen Rechners geht. */
export function seitenAnfrage(k: SeitenKontext, req: http.IncomingMessage, res: http.ServerResponse): boolean {
  const m = FERN_HOST.exec(String(req.headers.host ?? '').toLowerCase())
  if (!m) return false
  const name = m[1]
  const hier = seitenBasis(name, k.port())
  // Nur genau unter dem Port hier; ein anderer Host-Kopf (anderer Port, Großschreibung im Namen) zählt nicht.
  if (m[2] !== String(k.port())) { antworten(res, 400, t('server.nichtGefunden')); return true }
  let url: URL
  let teile: string[]
  try {
    url = new URL(req.url ?? '/', hier)
    teile = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  } catch { antworten(res, 400, t('server.nichtGefunden')); return true }
  if (teile[0] === 'kern' || (teile[0] === 'api' && teile[1] === 'cli')) { antworten(res, 403, t('server.keinZugriff')); return true }
  // Ein Service Worker überdauerte die Seite und stellte Anfragen ohne Rahmen; Seiten von dort bekommen keinen.
  if (String(req.headers['service-worker'] ?? '').toLowerCase() === 'script') { antworten(res, 403, t('server.keinZugriff')); return true }

  const soll = seitenToken(k.token(), name)
  const tk = url.searchParams.get('t')
  const keks = /(?:^|;\s*)coop_f=([a-f0-9]+)/.exec(String(req.headers.cookie ?? ''))?.[1] ?? ''
  const mitT = !!tk && sicherGleich(tk, soll)
  const angemeldet = mitT || sicherGleich(keks, soll)
  // Ohne Anmeldung nur, was auch dort ohne gilt: abgeschotteter Inhalt mit Lesekennung im Pfad und die Bibliothek.
  const oeffentlich = teile[0] === 'u' || teile[0] === 'lib'
  if (!angemeldet && !oeffentlich) { antworten(res, 403, t('server.keinZugriffDeck')); return true }
  const methode = req.method ?? 'GET'
  const herkunft = req.headers.origin
  if (methode !== 'GET' && methode !== 'HEAD' && herkunft !== undefined && herkunft !== hier) { antworten(res, 403, t('server.fremdeHerkunft')); return true }
  url.searchParams.delete('t')

  const ziel = k.ferne.seitenZiel(name)
  if (!ziel) { antworten(res, 503, t('fern.seiteGetrennt', { name }), { 'retry-after': '5' }); return true }
  const dort = `http://127.0.0.1:${ziel.port}`

  const kopf: Record<string, string | string[]> = {}
  for (const [n, w] of Object.entries(req.headers)) if (w !== undefined && !WEG_NACH_DORT.has(n.toLowerCase())) kopf[n] = w
  kopf.host = `127.0.0.1:${ziel.port}`
  if (angemeldet && !oeffentlich) kopf['x-coop-seiten'] = ziel.schluessel
  // Nur diese eine Anfrage endet, wenn etwas schiefgeht; nie der Kern.
  let hin: http.ClientRequest | null = null
  const abbrechen = () => { hin?.destroy(); res.destroy() }
  const kopfSchreiben = (code: number, k: Record<string, string | string[]>): boolean => {
    try { res.writeHead(code, k); return true } catch { abbrechen(); return false }
  }
  hin = http.request({ socketPath: ziel.sock, path: url.pathname + url.search, method: methode, headers: kopf }, (an) => {
    an.on('error', abbrechen)
    const code = statusVonDort(an.statusCode)
    const zurueck = kopfVonDort(an.headers, dort, hier)
    const csp = zurueck['content-security-policy']
    zurueck['content-security-policy'] = [...(csp === undefined ? [] : Array.isArray(csp) ? csp : [csp]), SEITEN_RICHTLINIE]
    if (mitT) zurueck['set-cookie'] = `coop_f=${soll}; Path=/; HttpOnly; SameSite=Strict`
    const art = String(an.headers['content-type'] ?? '')
    const laenge = Number(an.headers['content-length'] ?? NaN)
    // Texte des Kerns dort (Seiten, JSON der Typseiten) tragen seine Adresse oft ohne Längenangabe: puffern und umschreiben.
    if (TEXT.test(art) && !(Number.isFinite(laenge) && laenge > UMSCHREIBEN_MAX)) {
      const stuecke: Buffer[] = []
      let n = 0
      an.on('data', (d: Buffer) => { n += d.length; if (n > UMSCHREIBEN_MAX) { abbrechen(); return } stuecke.push(d) })
      an.on('end', () => {
        if (n > UMSCHREIBEN_MAX || res.destroyed) return
        const body = Buffer.from(Buffer.concat(stuecke).toString('utf-8').split(dort).join(hier), 'utf-8')
        if (kopfSchreiben(code, { ...zurueck, 'content-length': String(body.length) })) res.end(body)
      })
      return
    }
    // Strom (Ereignisse der Seite, Bilder, Ton): unverändert durch.
    if (kopfSchreiben(code, zurueck)) an.pipe(res)
    else an.destroy()
  })
  hin.on('error', () => { if (!res.headersSent && !res.destroyed) antworten(res, 502, t('fern.seiteGetrennt', { name })); else res.destroy() })
  res.on('error', abbrechen)
  req.on('error', abbrechen)
  res.on('close', () => { if (!res.writableFinished) hin?.destroy() })
  req.pipe(hin)
  return true
}
