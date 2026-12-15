/**
 * Magnetisches Andocken des Artefaktfensters an das Hauptfenster (R-81): reine Rechnung mit Rechtecken in
 * Bildschirmkoordinaten, ohne Electron, damit Tests sie prüfen. Die Hülle (`src/shell/artefaktfenster.ts`) misst, ruft
 * hier und setzt die Fenster.
 *
 * Die Seite nennt, wo das Artefaktfenster am Hauptfenster hängt: `rechts` heißt, seine linke Kante liegt an der
 * rechten des Hauptfensters. Angedockt richtet sich das Artefaktfenster nach dem Hauptfenster: an der Seite die
 * Höhe und die Oberkante, oben und unten die Breite und die linke Kante.
 */
export interface Rechteck { x: number; y: number; width: number; height: number }
export type Seite = 'rechts' | 'links' | 'unten' | 'oben'
export interface Masse { width: number; height: number }

/** Ab diesem Abstand zweier passender Kanten rastet ein Fenster ein. */
export const SCHWELLE = 20
/** So weit müssen sich zwei Fenster entlang der Kante mindestens überdecken, damit sie aneinander passen. */
export const UEBERDECKUNG = 60
export const MIN_HAUPT: Masse = { width: 560, height: 480 }
export const MIN_ARTEFAKTE: Masse = { width: 360, height: 320 }

const rechts = (r: Rechteck) => r.x + r.width
const unten = (r: Rechteck) => r.y + r.height
const ueberdeckung = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0)

/**
 * An welcher Seite liegt das Artefaktfenster nah genug am Hauptfenster, um einzurasten? Die passende Kante muss
 * höchstens `schwelle` entfernt sein (davor oder schon darüber) und die Fenster müssen sich entlang der Kante
 * überdecken. Passen mehrere Seiten, gewinnt die nächste.
 */
export function andockSeite(haupt: Rechteck, art: Rechteck, schwelle = SCHWELLE): Seite | null {
  const senkrecht = ueberdeckung(haupt.y, unten(haupt), art.y, unten(art)) >= Math.min(UEBERDECKUNG, haupt.height, art.height)
  const waagrecht = ueberdeckung(haupt.x, rechts(haupt), art.x, rechts(art)) >= Math.min(UEBERDECKUNG, haupt.width, art.width)
  const kandidaten: [Seite, number, boolean][] = [
    ['rechts', Math.abs(art.x - rechts(haupt)), senkrecht],
    ['links', Math.abs(rechts(art) - haupt.x), senkrecht],
    ['unten', Math.abs(art.y - unten(haupt)), waagrecht],
    ['oben', Math.abs(unten(art) - haupt.y), waagrecht],
  ]
  let beste: [Seite, number] | null = null
  for (const [seite, abstand, passt] of kandidaten) if (passt && abstand <= schwelle && (!beste || abstand < beste[1])) beste = [seite, abstand]
  return beste?.[0] ?? null
}

/** Lage des Artefaktfensters, bündig an der Seite des Hauptfensters; seine eigene Breite (Seite) oder Höhe (oben/unten) bleibt. */
export function angedockt(haupt: Rechteck, art: Rechteck, seite: Seite): Rechteck {
  switch (seite) {
    case 'rechts': return { x: rechts(haupt), y: haupt.y, width: art.width, height: haupt.height }
    case 'links': return { x: haupt.x - art.width, y: haupt.y, width: art.width, height: haupt.height }
    case 'unten': return { x: haupt.x, y: unten(haupt), width: haupt.width, height: art.height }
    case 'oben': return { x: haupt.x, y: haupt.y - art.height, width: haupt.width, height: art.height }
  }
}

/** Das Hauptfenster wurde an das Artefaktfenster gezogen: es rückt bündig heran, Größe und die andere Achse bleiben. */
export function hauptAngelegt(haupt: Rechteck, art: Rechteck, seite: Seite): Rechteck {
  switch (seite) {
    case 'rechts': return { ...haupt, x: art.x - haupt.width }
    case 'links': return { ...haupt, x: rechts(art) }
    case 'unten': return { ...haupt, y: art.y - haupt.height }
    case 'oben': return { ...haupt, y: unten(art) }
  }
}

/**
 * Das angedockte Artefaktfenster wurde in der Größe geändert: das Hauptfenster folgt der gemeinsamen Kante (wie ein
 * Teiler) und auf der anderen Achse dem Artefaktfenster. Kleiner als `min` wird es nicht; dann richtet sich danach
 * das Artefaktfenster wieder am Hauptfenster aus.
 */
export function hauptNachArt(haupt: Rechteck, art: Rechteck, seite: Seite, min: Masse = MIN_HAUPT): Rechteck {
  switch (seite) {
    case 'rechts': return { x: haupt.x, y: art.y, width: Math.max(min.width, art.x - haupt.x), height: Math.max(min.height, art.height) }
    case 'links': {
      const breite = Math.max(min.width, rechts(haupt) - rechts(art))
      return { x: rechts(haupt) - breite, y: art.y, width: breite, height: Math.max(min.height, art.height) }
    }
    case 'unten': return { x: art.x, y: haupt.y, width: Math.max(min.width, art.width), height: Math.max(min.height, art.y - haupt.y) }
    case 'oben': {
      const hoehe = Math.max(min.height, unten(haupt) - unten(art))
      return { x: art.x, y: unten(haupt) - hoehe, width: Math.max(min.width, art.width), height: hoehe }
    }
  }
}

/**
 * Lösen: das Hauptfenster wird so schmal, wie die Fläche links vom Artefaktbereich war, und rechts daneben steht das
 * Artefaktfenster in derselben Lage und Größe wie der Bereich vorher. `inhaltLinks` ist der Abstand vom äußeren Rand
 * des Fensters zu seinem Inhalt (unter Linux der Rahmen), `teilung` die linke Kante des Bereichs im Inhalt.
 * Ist das Fenster zu schmal für beide Mindestbreiten, behält das Hauptfenster seine und das Artefaktfenster wird breiter.
 */
export function aufteilen(haupt: Rechteck, inhaltLinks: number, teilung: number, minHaupt: Masse = MIN_HAUPT, minArt: Masse = MIN_ARTEFAKTE): { haupt: Rechteck; art: Rechteck } {
  const breite = Math.max(minHaupt.width, Math.round(inhaltLinks + teilung))
  const neu = { ...haupt, width: breite }
  return { haupt: neu, art: { x: rechts(neu), y: haupt.y, width: Math.max(minArt.width, haupt.width - breite), height: haupt.height } }
}

/** Zurückholen eines angedockten Bereichs: das Hauptfenster nimmt die Fläche beider Fenster ein. */
export function vereint(haupt: Rechteck, art: Rechteck): Rechteck {
  const x = Math.min(haupt.x, art.x)
  const y = Math.min(haupt.y, art.y)
  return { x, y, width: Math.max(rechts(haupt), rechts(art)) - x, height: Math.max(unten(haupt), unten(art)) - y }
}

/** Lücke zwischen zwei Rechtecken: 0, wenn sie sich berühren oder überdecken. */
export function abstand(a: Rechteck, b: Rechteck): number {
  const dx = Math.max(0, a.x - rechts(b), b.x - rechts(a))
  const dy = Math.max(0, a.y - unten(b), b.y - unten(a))
  return Math.max(dx, dy)
}

/** Größter Unterschied zweier Rechtecke in einer ihrer Angaben; 0 heißt gleich. */
export function abweichung(a: Rechteck, b: Rechteck): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height))
}

/**
 * Gemerkte Lage nach einem Neustart: liegt sie auf keinem Bildschirm mehr sichtbar (Monitor abgezogen, MacBook ohne
 * zweiten Bildschirm), kommt sie auf den ersten, in dessen Grenzen. `flaechen` sind die Arbeitsflächen der Bildschirme,
 * die erste ist die des Hauptbildschirms.
 */
export function aufBildschirm(r: Rechteck, flaechen: Rechteck[], sichtbar = 80): Rechteck {
  const da = flaechen.some((f) => ueberdeckung(f.x, rechts(f), r.x, rechts(r)) >= Math.min(sichtbar, r.width) && ueberdeckung(f.y, unten(f), r.y, unten(r)) >= Math.min(sichtbar, r.height))
  const f = flaechen[0]
  if (da || !f) return r
  const width = Math.min(r.width, f.width)
  const height = Math.min(r.height, f.height)
  return { x: Math.min(Math.max(r.x, f.x), rechts(f) - width), y: Math.min(Math.max(r.y, f.y), unten(f) - height), width, height }
}

/** Ganze, endliche Zahlen; sonst ist es kein Rechteck (etwa aus einer beschädigten Datei). */
export function rechteckAus(x: unknown): Rechteck | null {
  const r = x as Partial<Rechteck> | null
  const zahl = (n: unknown) => typeof n === 'number' && Number.isFinite(n)
  if (!r || typeof r !== 'object' || !zahl(r.x) || !zahl(r.y) || !zahl(r.width) || !zahl(r.height) || r.width! <= 0 || r.height! <= 0) return null
  return { x: Math.round(r.x!), y: Math.round(r.y!), width: Math.round(r.width!), height: Math.round(r.height!) }
}

/** Gelöst: zwei Fenster, jedes für sich. Angedockt: das Artefaktfenster hängt an einer Seite und geht mit. */
export type Kopplung = { zustand: 'geloest' } | { zustand: 'angedockt'; seite: Seite }

export interface Bewegung {
  kopplung: Kopplung
  /** Welches Fenster der Mensch bewegt oder in der Größe ändert. */
  wer: 'haupt' | 'art'
  /** Nur verschoben (`lage`) oder in der Größe geändert (`groesse`, dabei kann sich auch die Lage ändern). */
  was: 'lage' | 'groesse'
  /** Die Bewegung ist zu Ende (Maus losgelassen); erst dann rastet ein gelöstes Fenster ein. */
  ende: boolean
  haupt: Rechteck
  art: Rechteck
  schwelle?: number
  minHaupt?: Masse
  /** Lage beider Fenster zu Beginn der Bewegung. Gelöst rastet nur ein, wer sich dem anderen genähert hat. */
  vorher?: { haupt: Rechteck; art: Rechteck }
}

/** Was nach einer Bewegung gilt: die Kopplung und, wenn eines zu setzen ist, die neue Lage der Fenster. */
export interface Folge { kopplung: Kopplung; haupt?: Rechteck; art?: Rechteck }

/**
 * Das Verhalten beim Bewegen (R-81), als eine Regel:
 * - Angedockt nimmt das Hauptfenster das Artefaktfenster mit, beim Verschieben wie beim Ändern der Größe.
 * - Ändert der Mensch die Größe des angedockten Artefaktfensters, folgt das Hauptfenster der gemeinsamen Kante.
 * - Zieht er das angedockte Artefaktfenster weiter als die Schwelle weg, ist es gelöst; weniger weit rastet es am
 *   Ende wieder ein.
 * - Gelöst rastet ein Fenster ein, wenn es am Ende einer Bewegung mit einer Kante nah an der passenden des anderen
 *   steht und sich ihm dabei genähert hat. Wer gezogen hat, rückt heran; das Artefaktfenster übernimmt Höhe oder
 *   Breite des Hauptfensters. Direkt nach dem Lösen stehen beide aneinander, ohne gekoppelt zu sein: wer eines davon
 *   wegzieht oder nur seine Höhe ändert, nähert sich nicht, und nichts rastet ein.
 */
export function nachBewegung(b: Bewegung): Folge {
  const schwelle = b.schwelle ?? SCHWELLE
  const k = b.kopplung
  if (k.zustand === 'angedockt') {
    if (b.wer === 'haupt') return { kopplung: k, art: angedockt(b.haupt, b.art, k.seite) }
    if (b.was === 'groesse') {
      const haupt = hauptNachArt(b.haupt, b.art, k.seite, b.minHaupt)
      return { kopplung: k, haupt, art: angedockt(haupt, b.art, k.seite) }
    }
    const ziel = angedockt(b.haupt, b.art, k.seite)
    if (abweichung(b.art, ziel) > schwelle) return { kopplung: { zustand: 'geloest' } }
    return b.ende ? { kopplung: k, art: ziel } : { kopplung: k }
  }
  if (!b.ende) return { kopplung: k }
  if (b.vorher && abstand(b.haupt, b.art) >= abstand(b.vorher.haupt, b.vorher.art)) return { kopplung: k }
  const seite = andockSeite(b.haupt, b.art, schwelle)
  if (!seite) return { kopplung: k }
  const haupt = b.wer === 'haupt' ? hauptAngelegt(b.haupt, b.art, seite) : b.haupt
  let art = angedockt(haupt, b.art, seite)
  // Hat der Mensch die Größe des Artefaktfensters geändert, bleibt seine äußere Kante, wo er sie hingezogen hat.
  if (b.wer === 'art' && b.was === 'groesse') {
    if (seite === 'rechts') art = { ...art, width: Math.max(MIN_ARTEFAKTE.width, b.art.x + b.art.width - art.x) }
    if (seite === 'links') art = { ...art, x: b.art.x, width: Math.max(MIN_ARTEFAKTE.width, haupt.x - b.art.x) }
    if (seite === 'unten') art = { ...art, height: Math.max(MIN_ARTEFAKTE.height, b.art.y + b.art.height - art.y) }
    if (seite === 'oben') art = { ...art, y: b.art.y, height: Math.max(MIN_ARTEFAKTE.height, haupt.y - b.art.y) }
  }
  return { kopplung: { zustand: 'angedockt', seite }, ...(b.wer === 'haupt' ? { haupt } : {}), art }
}
