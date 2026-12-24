/**
 * Projekte und Sessions anderer Rechner für die Oberfläche hier (R-62, Seite A der Fernverbindung).
 *
 * Kennungen: Sessions und Projekte bekommen ihre Kennung je Rechner und können zwischen Rechnern gleich sein. An
 * dieser Grenze, und nur hier, bekommt alles von einem anderen Rechner seinen Namen davor: `@<rechner>:<kennung>`.
 * Lokale Kennungen beginnen nie mit `@` (Sessions sind Hex, Projekte `[a-z0-9-]`), Rechnernamen enthalten keinen
 * Doppelpunkt. Die Oberfläche ruft dieselben Methoden wie für lokale Sessions; trägt eine Kennung einen Rechner,
 * geht der Aufruf dorthin, ohne Präfix, und die Antwort kommt mit Präfix zurück. Ereignisse von dort gehen mit Präfix
 * und dem Feld `rechner` an die Oberfläche, nie an Teile des Kerns hier: Was B schickt, löst hier keine Mitteilung,
 * keine Zustellung und keine Eingabe in eine Session aus (V10). Kennungen innerhalb eines Projekts (Artefakte, Fragen,
 * Hinweise) bleiben, wie sie sind: sie gelten mit dem Projekt.
 *
 * Adressen: Seiten der Artefakte liefert der Kern dort; sie kommen hier unter einer eigenen Herkunft je Rechner an
 * (`seiten.ts`). Adressen, die der Kern dort nennt (`http://127.0.0.1:<port dort>/…`), werden hier dorthin umgeschrieben.
 *
 * Methoden, die eine entfernte Kennung bekommen und nicht hier aufgeführt sind, scheitern mit einer klaren Meldung,
 * statt mit der fremden Kennung lokal etwas zu suchen.
 */
import type { Methoden } from '../kanal'
import type { Fernrechner, Lage } from '.'
import { NAME_MUSTER } from './eingabe'
import { KENNUNG } from '../heimat-regeln'
import { fernSchluessel, type FernMarke } from '../projekte'
import { t } from '../../texte'
import net from 'net'

const FERN_ID = /^@([a-z0-9][a-z0-9_-]{0,31}):(.+)$/s

export function fernId(name: string, id: string): string {
  return `@${name}:${id}`
}

export function zerlegen(x: unknown): { name: string; id: string } | null {
  if (typeof x !== 'string') return null
  const m = FERN_ID.exec(x)
  return m ? { name: m[1], id: m[2] } : null
}

/** Herkunft, unter der die Seiten eines Rechners hier ankommen (siehe `seiten.ts`). */
export function seitenBasis(name: string, port: number): string {
  return `http://${name}.fern.localhost:${port}`
}

/** Loopback und „unbestimmt“ in jeder Schreibweise, die der URL-Parser auf eine IP zurückführt. */
const SCHLEIFE = new net.BlockList()
SCHLEIFE.addSubnet('127.0.0.0', 8, 'ipv4')
SCHLEIFE.addSubnet('0.0.0.0', 8, 'ipv4')
SCHLEIFE.addAddress('::1', 'ipv6')
SCHLEIFE.addAddress('::', 'ipv6')
SCHLEIFE.addSubnet('::ffff:127.0.0.0', 104, 'ipv6')
SCHLEIFE.addSubnet('::ffff:0.0.0.0', 104, 'ipv6')

/**
 * Eine Adresse von einem anderen Rechner, die die Oberfläche hier öffnen darf: nur http(s), und nie auf diesen
 * Rechner selbst. `localhost`, `*.localhost`, 127.0.0.0/8, 0.0.0.0/8, [::1], [::] und deren Abbildungen fallen weg,
 * auch in anderer Schreibweise (der URL-Parser führt Dezimal-, Hex- und Kurzformen auf die IP zurück, schreibt klein;
 * ein abschließender Punkt wird hier abgeschnitten). Auf dem Rechner dort meint `127.0.0.1` den Rechner dort, hier
 * aber diesen; was die Seiten dort meint, schreibt `Grenze.url` vorher auf die Herkunft der Seiten hier um.
 */
export function offeneAdresse(x: string): boolean {
  let u: URL
  try { u = new URL(x) } catch { return false }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
  const host = u.hostname.toLowerCase().replace(/\.+$/, '')
  if (!host || host === 'localhost' || host.endsWith('.localhost')) return false
  const ip = host.startsWith('[') ? host.slice(1, -1) : host
  const art = net.isIP(ip)
  if (art && SCHLEIFE.check(ip, art === 6 ? 'ipv6' : 'ipv4')) return false
  return true
}

type Obj = Record<string, unknown>
const obj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x)
const str = (x: unknown): x is string => typeof x === 'string'
/** Nur diese Felder, und nur als Zeichenkette (Wahrheitswerte, wo angegeben); alles andere von dort fällt weg. */
function nur(x: Obj, texte: string[], wahr: string[] = []): Obj {
  const aus: Obj = {}
  for (const k of texte) if (str(x[k])) aus[k] = x[k]
  for (const k of wahr) if (typeof x[k] === 'boolean') aus[k] = x[k]
  return aus
}
/** Arten von `aktion`, die die Oberfläche kennt (app.tsx); andere von dort fallen weg. */
const AKTIONEN = new Set(['sitzung-starten', 'sitzung-neu', 'design-geloest', 'auftrag', 'gemeldet'])
/** Was sich in `dateien` geändert hat: ein kurzes Wort, kein Pfad. */
const WAS = /^[a-z][a-z-]{0,31}$/

/** Übersetzt, was von einem Rechner kommt, für die Oberfläche hier. */
export class Grenze {
  constructor(readonly name: string, private basisDort: () => string | null, private basisHier: string) {}

  id(x: unknown): string | undefined {
    return str(x) ? fernId(this.name, x) : undefined
  }

  url(x: unknown): unknown {
    const dort = this.basisDort()
    if (!str(x) || !dort) return x
    return x === dort || x.startsWith(dort + '/') ? this.basisHier + x.slice(dort.length) : x
  }

  /** Eine Adresse von dort für die Oberfläche hier: umgeschrieben auf die Seiten hier, eine offene Adresse, sonst weg. */
  adresse(x: unknown): string | undefined {
    if (!str(x)) return undefined
    const um = this.url(x)
    return um !== x ? (um as string) : offeneAdresse(x) ? x : undefined
  }

  /** Dienste dort: ihre Adresse meint meist den Rechner dort (127.0.0.1), hier also nichts; sie fällt dann weg. */
  dienste(d: unknown): unknown {
    return Array.isArray(d) ? d.map((x) => (obj(x) ? { ...x, url: this.adresse(x.url) } : x)) : d
  }

  /** Ausgabe eines Dienstes dort (R-80): nur Text, Zeit und ob gekürzt; reiner Text ohne Steuerzeichen, begrenzt. */
  ausgabe(a: unknown): unknown {
    if (!obj(a)) return { text: '', zeit: null, gekuerzt: false }
    // eslint-disable-next-line no-control-regex
    const text = typeof a.text === 'string' ? a.text.slice(-AUSGABE_ZEICHEN).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '') : ''
    return { text, zeit: typeof a.zeit === 'string' ? a.zeit.slice(0, 40) : null, gekuerzt: a.gekuerzt === true || (typeof a.text === 'string' && a.text.length > AUSGABE_ZEICHEN) }
  }

  sitzung(s: unknown): unknown {
    if (!obj(s)) return s
    return { ...s, id: this.id(s.id), projektId: this.id(s.projektId), rechner: this.name }
  }

  /**
   * Ein Projekt von dort. Name und Kennung sind Angaben des anderen Rechners: der Name wird kurz und ohne Steuerzeichen,
   * eine Kennung, die nicht wie eine aussieht, fällt weg (an ihr ordnet die Leiste ein Projekt seiner Heimat zu, R-63).
   */
  projekt(p: unknown): unknown {
    if (!obj(p)) return p
    const { kennung, art, werkzeug, arbeiten: _muster, ...rest } = p
    const kurzName = (x: unknown) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 120) : undefined)
    const name = kurzName(p.name) ?? String(p.id ?? '')
    // Werkzeug und Arbeit (R-74): nur die bekannte Art, das Werkzeug einer Arbeit mit geprüfter Kennung und dem Rechner
    // in seiner Kennung hier. Ältere Decks schicken beides nicht (R-75): dann ist es ein gewöhnliches Projekt.
    const w = obj(werkzeug) && str(werkzeug.id) ? {
      id: this.id(werkzeug.id),
      ...(typeof werkzeug.kennung === 'string' && KENNUNG.test(werkzeug.kennung) ? { kennung: werkzeug.kennung } : {}),
      ...(kurzName(werkzeug.name) !== undefined ? { name: kurzName(werkzeug.name) } : {}),
      // Pfad der Arbeit im Werkzeug: nur relativ, ohne `..`, ohne Steuerzeichen.
      ...(typeof werkzeug.unter === 'string' && werkzeug.unter.length <= 300 && !/[\u0000-\u001f\u007f\\]/.test(werkzeug.unter) && !werkzeug.unter.startsWith('/') && !werkzeug.unter.split('/').some((s) => s === '..' || s === '') ? { unter: werkzeug.unter } : {}),
    } : undefined
    return { ...rest, name, ...(typeof kennung === 'string' && KENNUNG.test(kennung) ? { kennung } : {}), ...(art === 'werkzeug' ? { art } : {}), ...(w ? { werkzeug: w } : {}), id: this.id(p.id), rechner: this.name }
  }

  /**
   * Ein Posten des Eingangs von dort, oder `null`: Nur diese Arten kommen von anderen Rechnern. Eine Frage zur Heimat
   * (R-63) gehört nie dazu; bestätigt wird sie nur im Fenster ihres eigenen Decks.
   */
  posten(e: unknown): unknown {
    if (!obj(e) || !POSTEN_VON_DORT.has(String(e.art))) return null
    const sitzungsKennung = e.art === 'sitzung' ? this.id(e.kennung) : e.art === 'schlange' && str(e.kennung) ? `q:${this.id(e.kennung.replace(/^q:/, ''))}` : e.kennung
    return {
      ...e, projektId: this.id(e.projektId), kennung: sitzungsKennung, sitzung: e.sitzung === undefined ? undefined : this.id(e.sitzung),
      frage: obj(e.frage) ? { ...e.frage, von: this.id(e.frage.von) } : e.frage, rechner: this.name,
    }
  }

  /**
   * `zeigen` von dort. `datei` ist relativ zum Projekt dort und wird über `dateiAdresse` dort aufgelöst; `url` bleibt
   * nur, wenn sie aus der Basis der Seiten dort umgeschrieben wurde oder eine offene Adresse ist (`offeneAdresse`).
   *
   * Einem `zeigen` folgt die Oberfläche nur, wenn das Projekt schon offen ist; sonst zeigt sie einen Hinweis zum
   * Anklicken. Das gilt für Sessions hier wie dort: keine wechselt von sich aus das Projekt.
   */
  zeigen(z: unknown): unknown {
    if (!obj(z)) return z
    const aus: Obj = { ...nur(z, ['artefakt', 'datei', 'ref']), projektId: this.id(z.projektId), rechner: this.name }
    const url = this.adresse(z.url)
    if (url) aus.url = url
    // Die Session, die zeigt: als Kennung mit Rechner davor, ohne ihren Titel.
    const sitzung = this.id(z.sitzung)
    if (sitzung) aus.sitzung = sitzung
    return aus
  }

  raum(r: unknown): unknown {
    if (!obj(r)) return r
    const liste = (x: unknown, f: (y: unknown) => unknown) => (Array.isArray(x) ? x.map(f) : x)
    return {
      ...r,
      projekt: this.projekt(r.projekt),
      artefakte: liste(r.artefakte, (a) => (obj(a) ? { ...a, adresse: this.adresse(a.adresse) } : a)),
      sitzungen: liste(r.sitzungen, (s) => this.sitzung(s)),
      dienste: this.dienste(r.dienste),
      hinweise: liste(r.hinweise, (h) => (obj(h) ? { ...h, von: h.von === undefined ? undefined : this.id(h.von) } : h)),
      rueckmeldungen: liste(r.rueckmeldungen, (m) => (obj(m) ? { ...m, ziel: m.ziel === undefined ? undefined : this.id(m.ziel) } : m)),
      // Das Layout gehört der Oberfläche hier; dort gespeichertes gilt nicht.
      layout: null,
      // Werkzeug nur zum Benutzen (R-74): ein Schalter, kein Text von dort.
      nurNutzen: r.nurNutzen === true || undefined,
      rechner: this.name,
    }
  }

  /** Ein Ereignis von dort, wie es an die Oberfläche hier geht; `null`: fällt weg. */
  ereignis(name: string, a: unknown[]): unknown[] | null {
    // Eine Kennung mit Rechner davor kommt nicht von dort, sondern ist dort schon weitergereicht: verworfen (R-78).
    const erste = str(a[0]) ? a[0] : obj(a[0]) && str(a[0].id) ? a[0].id : ''
    if (erste.startsWith('@')) return null
    switch (name) {
      case 'ausgabe': return str(a[0]) && str(a[1]) ? [this.id(a[0]), a[1], typeof a[2] === 'number' ? a[2] : 0] : null
      case 'neu-verbunden': return str(a[0]) ? [this.id(a[0])] : null
      case 'sitzung': return obj(a[0]) && str(a[0].id) ? [this.sitzung(a[0])] : null
      case 'schlange': return str(a[0]) ? [this.id(a[0]), typeof a[1] === 'number' ? a[1] : 0] : null
      case 'eingang': return []
      case 'heimat': return []
      case 'projekte': return []
      case 'dateien': return str(a[0]) ? [this.id(a[0]), ...(str(a[1]) && WAS.test(a[1]) ? [a[1]] : [])] : null
      case 'dienste': return str(a[0]) ? [this.id(a[0])] : null
      case 'zeigen': return obj(a[0]) && str(a[0].projektId) ? [this.zeigen(a[0])] : null
      // Hinweise tragen nur Text und Verweise in das Projekt dort (`artefakt`, `ref`), keine Adresse.
      case 'hinweis': return str(a[0]) && obj(a[1]) ? [this.id(a[0]), { ...nur(a[1], ['id', 'zeit', 'artefakt', 'ref', 'text'], ['gesehen']), format: 1, von: this.id(a[1].von), rechner: this.name }] : null
      case 'frage': return str(a[0]) && obj(a[1]) ? [this.id(a[0]), { ...a[1], von: this.id(a[1].von), rechner: this.name }] : null
      // Was eine Seite dort auslösen will, gilt dem Projekt dort; die Oberfläche handelt nur im offenen Projekt
      // (app.tsx prüft die Kennung). Ein `auftrag` geht so nur an eine Session dort, nie an eine hier.
      case 'aktion': return str(a[0]) && obj(a[1]) && str(a[1].art) && AKTIONEN.has(a[1].art) ? [this.id(a[0]), nur(a[1], ['art', 'artefakt', 'punkt', 'titel', 'text'])] : null
      default: return null
    }
  }
}

/** Welche Argumente einer Methode Kennungen von Sessions (`s`) oder Projekten (`p`) sind; `o`: Objekt mit `projektId`. */
const ROUTEN: Record<string, { arg: 's' | 'p' | 'o'; aus?: 'sitzung' | 'raum' | 'url' | 'ziel' | 'artefakt' | 'dienste' | 'ausgabe' }> = {
  sitzungFortsetzen: { arg: 's', aus: 'sitzung' },
  sitzungBeenden: { arg: 's' },
  sitzungEntfernen: { arg: 's' },
  sitzungBenennen: { arg: 's' },
  sitzungAendern: { arg: 's' },
  verbinden: { arg: 's' },
  eingabe: { arg: 's' },
  sprachEingabe: { arg: 's' },
  groesse: { arg: 's' },
  jetztZustellen: { arg: 's' },
  auftragSenden: { arg: 's' },
  sitzungStarten: { arg: 'o', aus: 'sitzung' },
  projektOeffnen: { arg: 'p', aus: 'raum' },
  dienste: { arg: 'p', aus: 'dienste' },
  dienstStoppen: { arg: 'p', aus: 'dienste' },
  dienstAktiv: { arg: 'p', aus: 'dienste' },
  dienstEntfernen: { arg: 'p', aus: 'dienste' },
  dienstAusgabe: { arg: 'p', aus: 'ausgabe' },
  dateiAdresse: { arg: 'p', aus: 'url' },
  pfadZuAdresse: { arg: 'p', aus: 'url' },
  pfadZiel: { arg: 'p', aus: 'ziel' },
  briefingVorschau: { arg: 'p' },
  artefaktNeu: { arg: 'p', aus: 'artefakt' },
  rueckmeldungVorschau: { arg: 'p' },
  rueckmeldungSenden: { arg: 'p' },
  frageBeantworten: { arg: 'p' },
  frageAbraeumen: { arg: 'p' },
  hinweisGesehen: { arg: 'p' },
  anfrageGesehen: { arg: 'p' },
}

/** So viel Ausgabe eines Dienstes dort nimmt die Oberfläche hier höchstens an. */
const AUSGABE_ZEICHEN = 128 * 1024

/** Methoden, die mit einer Kennung nur hier etwas finden; eine entfernte bekommt eine klare Meldung. */
const NUR_HIER = new Set(['projektAendern', 'projektSpeichern', 'projektVergessen', 'projektZeigen', 'dienstSpeichern', 'dienstStarten', 'dienstNeustarten', 'ablageBildSpeichern', 'ablageDatei', 'zeigeDatei', 'anfrageZurueckziehen', 'heimatAntworten', 'wechselZustimmen', 'wechselAblehnen', 'wechselAbbrechen', 'wechselZuruecknehmen', 'wechselVerwaistSichern'])

/** Arten von Eingangsposten, die von anderen Rechnern kommen dürfen (Positivliste). */
const POSTEN_VON_DORT = new Set(['frage', 'sitzung', 'hinweis', 'schlange', 'anfrage', 'lieferung', 'dienst'])

/** Wie lange der gesammelte Eingang auf einen anderen Rechner wartet; wer nicht antwortet, fehlt dieses Mal. */
const EINGANG_MS = 4000

export interface WeicheKontext {
  ferne: Fernrechner
  /** Port des Servers hier: unter ihm kommen die Seiten der anderen Rechner an. */
  port: () => number
  /** Ereignis an die Oberfläche hier. */
  melden: (name: string, ...args: unknown[]) => void
  /** Token der Seiten hier, aus dem je Rechner ein eigenes abgeleitet wird. */
  seitenToken: (name: string) => string
}

export function weiche(lokal: Methoden, k: WeicheKontext): { methoden: Methoden; grenze: (name: string) => Grenze } {
  const grenzen = new Map<string, Grenze>()
  const grenze = (name: string): Grenze => {
    let g = grenzen.get(name)
    if (!g) {
      g = new Grenze(name, () => { const z = k.ferne.seitenZiel(name); return z ? `http://127.0.0.1:${z.port}` : null }, seitenBasis(name, k.port()))
      grenzen.set(name, g)
    }
    return g
  }
  /** Zuletzt bekannte Projekte je Rechner: ein getrennter Rechner verschwindet nicht aus der Leiste. */
  const zuletzt = new Map<string, { projekte: unknown[]; laufend: Record<string, number> }>()

  k.ferne.on('ereignis', (name: string, ereignis: string, args: unknown[]) => {
    // Ein Ereignis, das sich nicht übersetzen oder weitergeben lässt, fällt weg; der Kern hier läuft weiter.
    try {
      const a = grenze(name).ereignis(ereignis, args)
      if (a) k.melden(ereignis, ...a)
    } catch { /* verworfen */ }
  })

  const aussen = (g: Grenze, art: (typeof ROUTEN)[string]['aus'], w: unknown): unknown => {
    if (art === 'sitzung') return g.sitzung(w)
    if (art === 'raum') return g.raum(w)
    if (art === 'url') return g.adresse(w)
    if (art === 'dienste') return g.dienste(w)
    if (art === 'ausgabe') return g.ausgabe(w)
    if (art === 'ziel' || art === 'artefakt') return obj(w) ? { ...w, adresse: g.adresse(w.adresse) } : w
    return w
  }

  /** Gemerktes Layout hier zu einer Kennung (`layoutSpeichern` legt es unter ihr ab); ohne Eintrag keins. */
  const layoutHier = (pid: unknown): unknown => {
    try {
      const l = (lokal.oberflaeche?.() as { layout?: Record<string, unknown> } | undefined)?.layout
      return typeof pid === 'string' && l && Object.hasOwn(l, pid) ? l[pid] : null
    } catch { return null }
  }

  const methoden: Methoden = {}
  for (const [name, m] of Object.entries(lokal)) {
    const route = ROUTEN[name]
    methoden[name] = (...args: unknown[]) => {
      const ziel = route ? zerlegen(route.arg === 'o' ? (obj(args[0]) ? args[0].projektId : undefined) : args[0]) : null
      if (!ziel) {
        // Eine entfernte Kennung an einer Methode, die nur hier gilt: klar scheitern, statt lokal zu suchen.
        if (NUR_HIER.has(name) && zerlegen(args[0])) throw new Error(t('fern.nurHier', { methode: name }))
        if ((name === 'rueckmeldungSenden' || name === 'rueckmeldungVorschau') && obj(args[1]) && zerlegen(args[1].ziel)) throw new Error(t('fern.rechnerGemischt'))
        return m(...args)
      }
      if (!NAME_MUSTER.test(ziel.name)) throw new Error(t('fern.unbekannt', { name: ziel.name, liste: '' }))
      const dort = [...args]
      if (route.arg === 'o') dort[0] = { ...(args[0] as Obj), projektId: ziel.id }
      else dort[0] = ziel.id
      // Eine Rückmeldung nennt die Session, die sie bekommt: sie muss auf demselben Rechner laufen.
      if ((name === 'rueckmeldungSenden' || name === 'rueckmeldungVorschau') && obj(args[1]) && args[1].ziel !== undefined && args[1].ziel !== null) {
        const s = zerlegen(args[1].ziel)
        if (!s || s.name !== ziel.name) throw new Error(t('fern.rechnerGemischt'))
        dort[1] = { ...args[1], ziel: s.id }
      }
      // Terminalstrom erst, wenn die Oberfläche hier das Terminal öffnet; es bleibt, bis sie `terminalZu` sagt.
      if (name === 'verbinden') k.ferne.terminal(ziel.name, ziel.id, true)
      return k.ferne.ruf(ziel.name, name, dort).then((w) => {
        const aus = aussen(grenze(ziel.name), route.aus, w)
        // Das Layout eines entfernten Projekts merkt sich die Oberfläche hier, unter der Kennung mit Rechner.
        return name === 'projektOeffnen' && obj(aus) ? { ...aus, layout: layoutHier(args[0]) } : aus
      })
    }
  }

  /** Eingang hier und von jedem verbundenen Rechner. Wer nicht antwortet, fehlt; ein Fehler im Eingang wird es nicht. */
  methoden.eingang = async () => {
    const hier = (await lokal.eingang()) as { zeit: string }[]
    const dort = await Promise.all(k.ferne.verbunden().map(async (name) => {
      try { return ((await k.ferne.ruf(name, 'eingang', [], EINGANG_MS)) as unknown[]).map((e) => grenze(name).posten(e)).filter((e) => e !== null) as { zeit: string }[] } catch { return [] }
    }))
    return [...hier, ...dort.flat()].sort((a, b) => String(b.zeit).localeCompare(String(a.zeit)))
  }

  /** Projekte hier und auf allen Rechnern, mit der Lage jedes Rechners. Ein getrennter behält seine letzte Liste. */
  methoden.projekteAlle = async () => {
    const lage = k.ferne.lage()
    // Favorit und Ausblenden eines Projekts dort gelten, wie sie HIER gesetzt sind (R-82); was der Rechner dort für
    // sich gesetzt hat, gilt dort. Die Marken stehen im Zustand dieses Decks, nichts davon geht über die Verbindung.
    const marken = ((lokal.fernMarken?.() ?? {}) as Record<string, FernMarke>)
    const markiert = (name: string, x: Obj): Obj => {
      const m = marken[fernSchluessel(name, { id: String(x.id), kennung: str(x.kennung) ? x.kennung : undefined })]
      return { ...x, favorit: !!m?.favorit, ausgeblendet: !!m?.ausgeblendet }
    }
    /** Ein Projekt dort, von dem hier nur die Marke bekannt ist: steht getrennt da, bis der Rechner antwortet. */
    const platzhalter = (m: FernMarke): Obj => ({
      id: fernId(m.rechner, m.id), name: m.name, pfad: '', rechner: m.rechner, ...(m.kennung ? { kennung: m.kennung } : {}),
      favorit: true, ausgeblendet: !!m.ausgeblendet, getrennt: true, zuletzt: 0, cli: 'claude', autostart: 'nein', hatCoop: false,
      meta: { veroeffentlichung: 'privat', grundregel: true }, ordner: [], ordnerOffen: false,
    })
    const verbunden = new Set(k.ferne.verbunden())
    const ferne = await Promise.all(lage.map(async (l: Lage) => {
      if (verbunden.has(l.name)) {
        try {
          const [p, n] = await Promise.all([k.ferne.ruf(l.name, 'projekte', [], EINGANG_MS), k.ferne.ruf(l.name, 'laufend', [], EINGANG_MS)])
          const g = grenze(l.name)
          const laufend: Record<string, number> = {}
          for (const [pid, z] of Object.entries(obj(n) ? n : {})) if (typeof z === 'number') laufend[g.id(pid)!] = z
          zuletzt.set(l.name, { projekte: (Array.isArray(p) ? p : []).map((x) => g.projekt(x)), laufend })
        } catch { /* wie getrennt: die letzte Liste gilt */ }
      }
      const z = zuletzt.get(l.name)
      const projekte: Obj[] = (z?.projekte ?? []).map((x) => markiert(l.name, { ...(x as Obj), getrennt: !verbunden.has(l.name) || undefined }))
      // Ein Favorit hier, dessen Rechner seit dem Start noch nicht verbunden war, steht trotzdem da: ausgegraut (R-82).
      if (!verbunden.has(l.name)) {
        const da = new Set(projekte.map((x) => fernSchluessel(l.name, { id: String(x.id), kennung: str(x.kennung) ? x.kennung : undefined })))
        for (const [k, m] of Object.entries(marken)) if (m.rechner === l.name && m.favorit && !da.has(k)) projekte.push(platzhalter(m))
      }
      return { rechner: l.name, anzeige: l.anzeige, kennung: l.kennung, zustand: l.zustand, neustart: l.neustart, gefunden: l.gefunden, fassung: l.fassung, projekte, laufend: z?.laufend ?? {} }
    }))
    return {
      projekte: [...(lokal.projekte() as unknown[]), ...ferne.flatMap((f) => f.projekte)],
      laufend: Object.assign({}, lokal.laufend() as Record<string, number>, ...ferne.map((f) => f.laufend)),
      // Mit Kennung: an ihr ordnet die Leiste ein Projekt seiner Heimat zu (R-63, `leisteOrdnen`).
      // Dazu, ob ein Neustart des Kerns dort die Störung behebt (R-73): die Leiste bietet ihn an.
      // Und die Fassung hier und dort, wenn verbunden (R-75): die Leiste markiert ruhig, wenn sie abweicht.
      rechner: ferne.map(({ rechner, anzeige, kennung, zustand, neustart, gefunden, fassung }) => ({ name: rechner, anzeige, kennung, zustand, ...(neustart ? { neustart, gefunden } : {}), ...(zustand === 'verbunden' && fassung ? { fassung } : {}) })),
    }
  }

  /** Ordner dort als Projekt aufnehmen (R-73): das Projekt kommt wie die anderen von dort, mit Rechner in der Kennung. */
  if (lokal.rechnerProjekt) {
    methoden.rechnerProjekt = async (name: unknown, pfad: unknown) => {
      const p = await lokal.rechnerProjekt(name, pfad)
      return typeof name === 'string' && NAME_MUSTER.test(name) ? grenze(name).projekt(p) : p
    }
  }

  /** Terminal einer entfernten Session geschlossen: ihr Strom geht nicht mehr durch den Tunnel. Lokal gibt es nichts zu tun. */
  methoden.terminalZu = (sid: unknown) => {
    const z = zerlegen(sid)
    if (z) k.ferne.terminal(z.name, z.id, false)
  }

  /** Wo die Seiten jedes verbundenen Rechners hier ankommen, mit dem Schlüssel, den die Oberfläche anhängt (wie `?t=`). */
  methoden.fernSeiten = () => k.ferne.verbunden().map((name) => ({ name, basis: seitenBasis(name, k.port()), token: k.seitenToken(name) }))

  return { methoden, grenze }
}
