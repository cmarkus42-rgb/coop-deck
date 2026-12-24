/**
 * Heimat eines Projekts (R-63): die Regeln, ohne Datei und ohne Netz. Kern und Oberfläche benutzen sie gleichermaßen;
 * darum kommt hier weder Node noch Electron vor. Die Ablage steht in `heimat.ts`, der Weg zum anderen Rechner in
 * `fern/heimat.ts`.
 *
 * Regel: Nur der Kern des Heimatrechners schreibt `.coop/` eines Projekts, und nur dort laufen seine Sessions.
 *
 * - Die Zuordnung liegt im Zustand jedes Rechners (`heimat.json`), nie im Projekt (V9). Sie gilt je Projektkennung,
 *   der Kennung in `.coop/project.json`, die mit dem Ordner reist; der Pfad unterscheidet sich je Rechner.
 * - Ohne Eintrag ist ein Projekt dort beheimatet, wo es liegt: ein Deck ohne andere Rechner verhält sich wie zuvor.
 * - Eine Zuordnung ist ein Paar: dieser Rechner und eine Gegenstelle, einer von beiden ist Heimat. Sie wird `wirksam`
 *   erst, wenn beide Kerne denselben Vorschlag kennen und an beiden der Mensch im Fenster zugestimmt hat: an einem hat
 *   er sie ausgelöst, am anderen bestätigt (oder vorher selbst dasselbe festgelegt). Was nur ein Kern will, ist
 *   `erwartet` und ändert nichts.
 * - Ein Abgleich schickt alle Einträge mit dieser Gegenstelle, geltende und erwartete. Kennt die Gegenstelle eine
 *   geltende Zuordnung anders oder gar nicht, ist das ein Widerspruch (etwa ein zurückgespielter Zustand): Beide sperren
 *   das Projekt, bis der Mensch neu festlegt. Aufgelöst wird nichts von selbst.
 */

export interface Festlegung {
  /** Kennung des Rechners, der Heimat ist. */
  heimat: string
  /** Kennung des anderen Rechners dieser Zuordnung, aus Sicht dessen, der sie speichert. */
  gegenstelle: string
  /** Seit wann (ISO-Zeit). */
  seit: string
  /** Kennung des Rechners, an dem der Mensch sie ausgelöst hat. */
  von: string
  /** Kennung dieser Festlegung (Zufall): zwei Kerne erkennen daran, dass sie dieselbe meinen. */
  nr: string
}

export interface Eintrag {
  /** Die Zuordnung, auf die sich beide Kerne geeinigt haben. Nur sie wirkt. */
  wirksam?: Festlegung
  /** Was der Mensch hier ausgelöst oder bestätigt hat und die Gegenstelle noch nicht. Bis dahin gilt `wirksam`. */
  erwartet?: Festlegung
  /** Die Kerne kennen verschiedene Zuordnungen: gesperrt an beiden, bis neu festgelegt ist. */
  widerspruch?: { seit: string; gegenstelle: string; dort: Festlegung | null }
  /** Name des Projekts zur Anzeige, falls es hier nicht liegt. */
  name?: string
}

export type Eintraege = Record<string, Eintrag>

/** Was ein Kern beim Abgleich über ein Projekt meldet. */
export interface Meldung {
  projekt: string
  name?: string
  wirksam?: Festlegung
  erwartet?: Festlegung
  widerspruch?: true
  /** Das Projekt ist gerade im Wechsel (R-72) mit dem Empfänger: sein Abgleich ruht, bis der Wechsel endet. */
  umzug?: true
}

export type Stand = 'wirksam' | 'wartet' | 'abgelehnt' | 'widerspruch' | 'frei'

/** Antwort der Gegenstelle je Projekt. `wirksam` trägt die geltende Zuordnung aus ihrer Sicht. */
export interface Antwort {
  projekt: string
  stand: Stand
  wirksam?: Festlegung
  /** Bei `abgelehnt`: welcher Vorschlag. Bei `wartet`: warum er noch nicht gilt. */
  nr?: string
  grund?: 'bestaetigung' | 'sitzungen' | 'liegtNicht' | 'ungueltig' | 'wechsel'
}

/** Ein Vorschlag eines anderen Rechners, der hier auf den Menschen wartet. Nur im Speicher, nie in einer Datei. */
export interface Anfrage {
  projekt: string
  name?: string
  festlegung: Festlegung
  /** Kennung des Rechners, der ihn geschickt hat. */
  von: string
  zeit: string
}

export type Lage = 'hier' | 'anderswo' | 'widerspruch'

export const KENNUNG = /^[a-z0-9][a-z0-9-]{3,63}$/i
const RECHNER = /^[a-f0-9]{16,64}$/
const NR = /^[a-f0-9]{8,64}$/
const ZEIT = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/

export function festlegungGueltig(f: unknown): f is Festlegung {
  const x = f as Festlegung
  return !!x && typeof x === 'object' && RECHNER.test(String(x.heimat)) && RECHNER.test(String(x.gegenstelle)) && RECHNER.test(String(x.von))
    && NR.test(String(x.nr)) && ZEIT.test(String(x.seit))
}

/** Gilt das Projekt hier, anderswo, oder ist es wegen eines Widerspruchs gesperrt? Ohne Eintrag: hier. */
export function lageAus(e: Eintrag | undefined, ich: string): { lage: Lage; heimat?: string } {
  if (e?.widerspruch) return { lage: 'widerspruch' }
  if (e?.wirksam) return { lage: e.wirksam.heimat === ich ? 'hier' : 'anderswo', heimat: e.wirksam.heimat }
  return { lage: 'hier' }
}

const gleich = (a?: Festlegung, b?: Festlegung) => !!a && !!b && a.heimat === b.heimat && a.nr === b.nr

/** Eine Festlegung aus der Sicht des anderen Rechners: dieselbe Heimat, die Gegenstelle ist der Absender. */
function umgedreht(f: Festlegung, gegenstelle: string): Festlegung {
  return { heimat: f.heimat, gegenstelle, seit: f.seit, von: f.von, nr: f.nr }
}

/**
 * Was hier an die Gegenstelle geht: jeder Eintrag mit ihr, geltend, erwartet oder im Widerspruch. Ein Projekt, das mit
 * ihr im Wechsel ist (R-72, `imWechsel`), geht nur als solches hinaus: Während des Wechsels führt der Wechsel die
 * Einträge beider Rechner, und ein Zwischenstand darf keinen Widerspruch auslösen.
 */
export function meldungenFuer(e: Eintraege, gegenstelle: string, imWechsel: ReadonlySet<string> = new Set()): Meldung[] {
  const aus: Meldung[] = [...imWechsel].filter((p) => KENNUNG.test(p)).map((projekt) => ({ projekt, umzug: true as const }))
  for (const [projekt, x] of Object.entries(e)) {
    if (imWechsel.has(projekt)) continue
    const w = x.wirksam?.gegenstelle === gegenstelle ? x.wirksam : undefined
    const v = x.erwartet?.gegenstelle === gegenstelle ? x.erwartet : undefined
    const wi = x.widerspruch?.gegenstelle === gegenstelle
    if (!w && !v && !wi) continue
    aus.push({ projekt, ...(x.name ? { name: x.name } : {}), ...(w ? { wirksam: w } : {}), ...(v ? { erwartet: v } : {}), ...(wi ? { widerspruch: true as const } : {}) })
  }
  return aus
}

export interface Umstaende {
  /** Kennung dieses Rechners. */
  ich: string
  /** Kennung des Absenders, wie er sich nennt. */
  absender: string
  /** Liegt das Projekt mit dieser Kennung hier? */
  liegtHier: (projekt: string) => boolean
  /** Laufen hier Sessions dieses Projekts? */
  laufendHier: (projekt: string) => boolean
  /** Hat der Mensch hier diesen Vorschlag abgelehnt? */
  abgelehnt: (nr: string) => boolean
  jetzt: string
  /** Ist das Projekt hier gerade im Wechsel mit dem Absender (R-72)? Dann ruht sein Abgleich. */
  imWechsel?: (projekt: string) => boolean
}

/**
 * Seite der Gegenstelle: nimmt den Abgleich eines anderen Kerns an. Liefert die neuen Einträge (nichts wird an Ort und
 * Stelle geändert), die Antworten und die Vorschläge, die auf den Menschen hier warten.
 *
 * Angenommen wird ein Vorschlag nur, wenn hier schon dieselbe Heimat für dieses Paar erwartet ist, also der Mensch hier
 * sie ausgelöst oder bestätigt hat. Sonst wartet er als Anfrage. Ein anderer Rechner kann so weder die Heimat an sich
 * ziehen noch sie hierher schieben.
 */
export function annehmen(alt: Eintraege, meldungen: Meldung[], u: Umstaende): { eintraege: Eintraege; antworten: Antwort[]; anfragen: Anfrage[] } {
  const e: Eintraege = { ...alt }
  const antworten: Antwort[] = []
  const anfragen: Anfrage[] = []
  const S = u.absender
  const genannt = new Set<string>()
  const widerspruch = (projekt: string, dort: Festlegung | null) => {
    const x = e[projekt] ?? {}
    e[projekt] = { ...x, widerspruch: x.widerspruch ?? { seit: u.jetzt, gegenstelle: S, dort } }
    antworten.push({ projekt, stand: 'widerspruch', ...(x.wirksam ? { wirksam: x.wirksam } : {}) })
  }
  for (const m of meldungen) {
    if (!m || typeof m.projekt !== 'string' || !KENNUNG.test(m.projekt) || genannt.has(m.projekt)) continue
    genannt.add(m.projekt)
    // Im Wechsel (R-72), hier oder dort: nichts ändern, nichts sperren, bis der Wechsel endet.
    if (m.umzug || u.imWechsel?.(m.projekt)) { antworten.push({ projekt: m.projekt, stand: 'wartet', grund: 'wechsel' }); continue }
    const r = e[m.projekt]
    // Was hier mit genau diesem Absender gilt; eine Zuordnung mit einem dritten Rechner zählt als andere.
    const rw = r?.wirksam
    const sw = m.wirksam && festlegungGueltig(m.wirksam) && m.wirksam.gegenstelle === u.ich ? umgedreht(m.wirksam, S) : undefined

    // 1. Ein Vorschlag des Absenders.
    const p = m.erwartet
    if (p !== undefined) {
      if (!festlegungGueltig(p) || p.gegenstelle !== u.ich || (p.heimat !== u.ich && p.heimat !== S)) {
        antworten.push({ projekt: m.projekt, stand: 'abgelehnt', nr: String((p as Festlegung)?.nr ?? ''), grund: 'ungueltig' })
        continue
      }
      if (u.abgelehnt(p.nr)) { antworten.push({ projekt: m.projekt, stand: 'abgelehnt', nr: p.nr }); continue }
      // Schon so vereinbart (eine Antwort ging verloren): noch einmal sagen, was gilt.
      if (rw && rw.gegenstelle === S && rw.heimat === p.heimat && !r?.widerspruch) {
        antworten.push({ projekt: m.projekt, stand: 'wirksam', wirksam: rw })
        continue
      }
      const hierErwartet = r?.erwartet && r.erwartet.gegenstelle === S && r.erwartet.heimat === p.heimat
      if (hierErwartet) {
        if (p.heimat === u.ich && !u.liegtHier(m.projekt)) { antworten.push({ projekt: m.projekt, stand: 'wartet', grund: 'liegtNicht' }); continue }
        if (p.heimat !== u.ich && u.laufendHier(m.projekt)) { antworten.push({ projekt: m.projekt, stand: 'wartet', grund: 'sitzungen' }); continue }
        const neu: Festlegung = { heimat: p.heimat, gegenstelle: S, seit: u.jetzt, von: p.von, nr: p.nr }
        e[m.projekt] = { ...(r?.name || m.name ? { name: r?.name ?? m.name } : {}), wirksam: neu }
        antworten.push({ projekt: m.projekt, stand: 'wirksam', wirksam: neu })
        continue
      }
      anfragen.push({ projekt: m.projekt, name: typeof m.name === 'string' ? m.name.slice(0, 120) : undefined, festlegung: umgedreht(p, S), von: S, zeit: u.jetzt })
    }

    // 2. Wieder einig: der Mensch hier hat bestätigt, was der Absender schon für geltend hält (etwa nachdem hier ein
    //    älterer Zustand zurückgespielt wurde).
    if (sw && r?.erwartet && r.erwartet.gegenstelle === S && gleich(r.erwartet, sw)) {
      e[m.projekt] = { ...(r.name ? { name: r.name } : {}), wirksam: sw }
      antworten.push({ projekt: m.projekt, stand: 'wirksam', wirksam: sw })
      continue
    }
    // 3. Kennen beide dieselbe geltende Zuordnung?
    if (r?.widerspruch) { antworten.push({ projekt: m.projekt, stand: 'widerspruch', ...(rw ? { wirksam: rw } : {}) }); continue }
    const hierMitS = rw && rw.gegenstelle === S ? rw : undefined
    if (hierMitS) {
      // Gesperrt wird hier nur, was dieser Kern selbst mit dem Absender vereinbart hat und dieser anders kennt.
      if (m.widerspruch || !gleich(sw, hierMitS)) { widerspruch(m.projekt, sw ?? null); continue }
      antworten.push({ projekt: m.projekt, stand: p !== undefined ? 'wartet' : 'wirksam', wirksam: hierMitS, ...(p !== undefined ? { grund: 'bestaetigung' as const } : {}) })
      continue
    }
    // Hier gilt nichts mit dem Absender. Hält er etwas für geltend, sperrt das hier nichts (sonst sperrte ein fremder Kern
    // ein Projekt mit einer bloßen Behauptung); es steht als Frage da, und der Absender sperrt bei sich.
    if (sw && p === undefined && !u.abgelehnt(sw.nr)) anfragen.push({ projekt: m.projekt, name: typeof m.name === 'string' ? m.name.slice(0, 120) : undefined, festlegung: sw, von: S, zeit: u.jetzt })
    antworten.push({ projekt: m.projekt, stand: p !== undefined ? 'wartet' : 'frei', ...(p !== undefined ? { grund: 'bestaetigung' as const } : {}) })
  }
  // Eine geltende Zuordnung mit dem Absender, die er nicht mehr kennt: auch das ist ein Widerspruch.
  for (const [projekt, x] of Object.entries(alt)) {
    if (genannt.has(projekt) || x.widerspruch || x.wirksam?.gegenstelle !== S || u.imWechsel?.(projekt)) continue
    widerspruch(projekt, null)
  }
  return { eintraege: e, antworten, anfragen }
}

/** Höchstens so viele Antworten eines Abgleichs werden gelesen. */
export const MAX_ANTWORTEN = 500

/**
 * Seite des Absenders: verarbeitet die Antworten der Gegenstelle `gegenstelle` auf einen Abgleich, der genau die
 * Projekte in `angefragt` nannte. Liefert die neuen Einträge, die Vorschläge, die dort abgelehnt wurden, und die
 * Behauptungen über Projekte, die nicht angefragt waren (sie warten als Frage auf den Menschen hier).
 *
 * Gesperrt wird nur ein Projekt, das hier mit genau diesem Rechner eine Zuordnung, einen Vorschlag oder einen
 * Widerspruch hat. Eine Antwort zu einem anderen Projekt ändert nichts: sonst sperrte die Gegenstelle mit einer
 * erfundenen Antwort beliebige Projekte hier.
 */
export function verarbeiten(alt: Eintraege, antworten: Antwort[], gegenstelle: string, ich: string, jetzt: string, angefragt: ReadonlySet<string>, imWechsel: ReadonlySet<string> = new Set()): { eintraege: Eintraege; abgelehnt: string[]; anfragen: Anfrage[] } {
  const e: Eintraege = { ...alt }
  const abgelehnt: string[] = []
  const anfragen: Anfrage[] = []
  const gesehen = new Set<string>()
  for (const a of (Array.isArray(antworten) ? antworten : []).slice(0, MAX_ANTWORTEN)) {
    if (!a || typeof a.projekt !== 'string' || !KENNUNG.test(a.projekt) || gesehen.has(a.projekt)) continue
    gesehen.add(a.projekt)
    // Im Wechsel (R-72): seine Einträge führt der Wechsel; eine Antwort dazu ändert hier nichts.
    if (imWechsel.has(a.projekt) || a.grund === 'wechsel') continue
    const x = e[a.projekt]
    const dort = a.wirksam && festlegungGueltig(a.wirksam) && a.wirksam.gegenstelle === ich && (a.wirksam.heimat === ich || a.wirksam.heimat === gegenstelle) ? umgedreht(a.wirksam, gegenstelle) : undefined
    if (!angefragt.has(a.projekt)) {
      // Nicht gefragt: höchstens eine Frage an den Menschen hier, nie eine Änderung.
      if ((a.stand === 'wirksam' || a.stand === 'widerspruch') && dort && !x) anfragen.push({ projekt: a.projekt, festlegung: dort, von: gegenstelle, zeit: jetzt })
      continue
    }
    const bezug = x?.wirksam?.gegenstelle === gegenstelle || x?.erwartet?.gegenstelle === gegenstelle || x?.widerspruch?.gegenstelle === gegenstelle
    const sperren = () => { if (bezug) e[a.projekt] = { ...(x ?? {}), widerspruch: x?.widerspruch ?? { seit: jetzt, gegenstelle, dort: dort ?? null } } }
    if (a.stand === 'wirksam') {
      if (!dort) continue
      if (x?.erwartet && x.erwartet.gegenstelle === gegenstelle && x.erwartet.heimat === dort.heimat) {
        e[a.projekt] = { ...(x.name ? { name: x.name } : {}), wirksam: dort }
      } else if (x?.wirksam && gleich(x.wirksam, dort) && x.wirksam.gegenstelle === gegenstelle) {
        // Beide kennen dieselbe Zuordnung: ein Widerspruch mit dieser Gegenstelle ist ausgeräumt.
        if (x.widerspruch?.gegenstelle === gegenstelle) { const { widerspruch: _w, ...rest } = x; e[a.projekt] = rest }
      } else if (!x?.widerspruch) sperren()
    } else if (a.stand === 'widerspruch') {
      sperren()
    } else if (a.stand === 'abgelehnt') {
      if (x?.erwartet && x.erwartet.gegenstelle === gegenstelle && (!a.nr || a.nr === x.erwartet.nr)) {
        const { erwartet: _weg, ...rest } = x
        if (rest.wirksam || rest.widerspruch) e[a.projekt] = rest
        else delete e[a.projekt]
        abgelehnt.push(a.projekt)
      }
    } else if (a.stand === 'frei') {
      // Die Gegenstelle kennt nichts zu dem Projekt; hier gilt etwas mit ihr: Widerspruch.
      if (x?.wirksam?.gegenstelle === gegenstelle && !x.widerspruch) sperren()
    }
  }
  return { eintraege: e, abgelehnt, anfragen }
}

// --- Leiste der Oberfläche ----------------------------------------------------

/** Was die Oberfläche je Projekt über die Heimat weiß (`Deck.heimatSicht`). */
export interface HeimatSicht {
  lage: Lage
  /** Ist eine Zuordnung wirksam? Ohne: das Projekt ist dort beheimatet, wo es liegt. */
  festgelegt: boolean
  heimat?: string
  heimatName?: string
  gegenstelle?: string
  gegenstelleName?: string
  seit?: string
  /** Ein Vorschlag von hier wartet auf die Gegenstelle. */
  wartet?: { heimat: string; heimatName: string; gegenstelleName: string; seit: string }
  /** Im Wechsel der Heimat (R-72) und darum hier gesperrt: warum, für die Leiste. */
  wechsel?: string
}

export interface LeisteProjekt {
  id: string
  kennung?: string
  rechner?: string
  getrennt?: boolean
  heimat?: HeimatSicht
  /** Werkzeug (R-74): hat keine Heimat zum Benutzen, seine Heimat gilt nur der Weiterentwicklung. */
  art?: 'werkzeug'
  /** Eine Arbeit (R-74): Kennung ihres Werkzeugs und ihr Pfad darin. */
  werkzeug?: { kennung?: string; unter?: string }
}

export interface LeisteRechner { name: string; kennung?: string; zustand: string }

/** Wie ein Projekt in der Leiste erscheint, seit es eine Heimat hat. */
export interface LeisteMarke {
  /** Liegt auch auf diesem Rechner (verbunden), ohne festgelegte Heimat: die Leiste bietet ruhig an, sie festzulegen. */
  auchDort?: string
  /** Heimat ist dieser Rechner, er ist gerade nicht verbunden: ruhig getrennt, ohne lesende Kopie. */
  heimatGetrennt?: string
  widerspruch?: true
  /** Im Wechsel der Heimat (R-72), hier gesperrt: der Grund. */
  wechsel?: string
}

/**
 * Ordnet Projekte hier und auf anderen Rechnern für die Leiste:
 * - Ein Projekt, dessen Heimat anderswo ist, steht nur einmal da, als das Projekt seiner Heimat. Ist die Heimat nicht
 *   verbunden und ihre Liste unbekannt, steht hier die eigene Zeile ruhig als getrennt (geöffnet wird sie nicht).
 * - Eine Zeile eines anderen Rechners, die dort nicht Heimat ist, fällt weg.
 * - Liegt dasselbe Projekt hier und auf einem verbundenen Rechner, ohne festgelegte Heimat, bleiben beide stehen und
 *   tragen den Hinweis, die Heimat festzulegen.
 * - Ein Werkzeug (R-74) steht hier immer da, wenn es hier liegt, gleich wo seine Entwicklungs-Heimat ist: benutzt wird
 *   es an jedem Rechner. Dasselbe Werkzeug eines anderen Rechners fällt dann weg; eines, das nur dort liegt, bleibt.
 * - Eine Arbeit ohne eigene Kennung (noch nie geöffnet, keine Heimat) ist dieselbe wie die hier, wenn Werkzeug und Pfad
 *   darin gleich sind: Sie steht einmal da, hier, ohne Zusatz (beide Rechner haben ihr Werkzeug, die Arbeit ist dieselbe).
 */
export function leisteOrdnen<P extends LeisteProjekt>(lokal: P[], fern: P[], rechner: LeisteRechner[]): { lokal: (P & { marke?: LeisteMarke })[]; fern: (P & { marke?: LeisteMarke })[] } {
  const kennungVon = (name?: string) => rechner.find((r) => r.name === name)?.kennung
  const nameVon = (kennung?: string) => rechner.find((r) => r.kennung && r.kennung === kennung)?.name
  const werkzeugHier = new Set(lokal.filter((l) => l.art === 'werkzeug' && l.kennung).map((l) => l.kennung))
  // Arbeiten (R-74), die hier und dort im selben Werkzeug am selben Ort liegen: Schlüssel aus Werkzeug und Pfad darin.
  const arbeitSchluessel = (p: LeisteProjekt) => (p.werkzeug?.kennung && p.werkzeug.unter ? `${p.werkzeug.kennung}|${p.werkzeug.unter}` : '')
  const arbeitHier = new Map(lokal.filter((l) => arbeitSchluessel(l) && !l.heimat?.festgelegt).map((l) => [arbeitSchluessel(l), l]))
  const fernDa = fern.filter((f) => {
    if (f.art === 'werkzeug') return !(f.kennung && werkzeugHier.has(f.kennung))
    const s = arbeitSchluessel(f)
    // Noch ohne eigene Kennung oder mit derselben, dort ohne festgelegte Heimat: dieselbe Arbeit, sie steht hier.
    if (s && arbeitHier.has(s) && !f.heimat?.festgelegt && (!f.kennung || f.kennung === arbeitHier.get(s)!.kennung || !arbeitHier.get(s)!.kennung)) {
      return false
    }
    return f.heimat?.lage !== 'anderswo'
  })
  const lokalAus: (P & { marke?: LeisteMarke })[] = []
  const widerspruch = new Set<string>()
  for (const l of lokal) {
    const h = l.heimat
    if (h?.lage === 'anderswo' && l.art !== 'werkzeug') {
      const dort = fernDa.find((f) => f.kennung && f.kennung === l.kennung && kennungVon(f.rechner) === h.heimat)
      if (dort) continue
      lokalAus.push({ ...l, getrennt: true, marke: { heimatGetrennt: nameVon(h.heimat) ?? h.heimatName ?? '' } })
      continue
    }
    if (h?.wechsel) {
      lokalAus.push({ ...l, marke: { wechsel: h.wechsel } })
      continue
    }
    if (h?.lage === 'widerspruch') {
      if (l.kennung) widerspruch.add(l.kennung)
      lokalAus.push({ ...l, marke: { widerspruch: true } })
      continue
    }
    const doppelt = !h?.festgelegt && l.kennung && !l.werkzeug ? (l.art === 'werkzeug' ? fern : fernDa).find((f) => f.kennung === l.kennung && !f.getrennt && !f.heimat?.festgelegt && f.heimat?.lage === 'hier') : undefined
    lokalAus.push(doppelt ? { ...l, marke: { auchDort: doppelt.rechner } } : l)
  }
  const fernAus = fernDa
    .filter((f) => !(f.kennung && widerspruch.has(f.kennung)))
    .map((f) => {
      if (f.heimat?.lage === 'widerspruch') return { ...f, marke: { widerspruch: true as const } }
      const doppelt = !f.heimat?.festgelegt && f.kennung && !f.getrennt ? lokal.find((l) => l.kennung === f.kennung && l.heimat?.lage === 'hier' && !l.heimat?.festgelegt) : undefined
      return doppelt ? { ...f, marke: { auchDort: '' } } : f
    })
  return { lokal: lokalAus, fern: fernAus }
}

/**
 * Das Werkzeug an seiner Entwicklungs-Heimat (R-101): die Zeile des anderen Rechners zu einem Werkzeug hier, dessen
 * Entwicklungs-Heimat dieser Rechner ist und der gerade verbunden ist. In der Leiste steht sie nicht (`leisteOrdnen`:
 * das Werkzeug steht einmal da, hier, und seine Arbeiten darunter); geöffnet wird sie über Projektmenü und Nutz-Fläche.
 */
export function werkzeugDort<P extends LeisteProjekt>(p: P | undefined, fern: P[], rechner: LeisteRechner[]): P | undefined {
  const h = p?.heimat
  if (!p || p.rechner || p.art !== 'werkzeug' || h?.lage !== 'anderswo' || !p.kennung) return undefined
  const r = rechner.find((x) => x.zustand === 'verbunden' && ((h.heimat && x.kennung === h.heimat) || (!!h.heimatName && x.name === h.heimatName)))
  if (!r) return undefined
  return fern.find((f) => f.rechner === r.name && f.kennung === p.kennung && f.art === 'werkzeug')
}
