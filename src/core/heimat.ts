/**
 * Zuordnung der Heimat (R-63) im Zustand dieses Rechners: `heimat.json` im Zustandsordner, je Projektkennung. Die
 * Regeln stehen in `heimat-regeln.ts`, der Weg zur Gegenstelle in `fern/heimat.ts`, was daraus für Schreiben und
 * Sessions folgt, in `deck.ts` (`heimatSperre`).
 *
 * Nur im Speicher, nie in einer Datei: Vorschläge anderer Rechner und Aufträge aus `coop projekt heimat`, die auf den
 * Klick im Fenster warten (`fragen`), und was der Mensch hier abgelehnt hat. Ein Neustart vergisst sie; der andere
 * Rechner schickt seinen Vorschlag beim nächsten Abgleich wieder.
 */
import fs from 'fs'
import path from 'path'
import { Ablage, HOME, id } from './basis'
import { festlegungGueltig, KENNUNG, type Anfrage, type Eintraege, type Eintrag, type Festlegung } from './heimat-regeln'

export const HEIMAT_DATEI = path.join(HOME, 'heimat.json')

/** Eine Festlegung, die auf den Klick des Menschen hier wartet: Vorschlag eines anderen Rechners oder Auftrag aus `coop`. */
export interface HeimatFrage {
  id: string
  art: 'fern' | 'befehl'
  /** Projektkennung. */
  projekt: string
  name: string
  /** Kennung der vorgeschlagenen Heimat und der Gegenstelle. */
  heimat: string
  gegenstelle: string
  zeit: string
  /** `fern`: der Vorschlag, wie er kam, und der Name, den der Absender sich selbst gibt (nur zur Anzeige im Fenster). */
  anfrage?: Anfrage
  vonName?: string
  /** `befehl`: wer ihn gab und wohin. */
  befehl?: { ziel: string; mit?: string; sitzung?: string; von: string; pid: string }
}

/** Nur gültige Einträge: eine von Hand verdorbene Zeile sperrt kein Projekt und gibt keins frei. */
function bereinigt(roh: unknown): Eintraege {
  const aus: Eintraege = {}
  if (!roh || typeof roh !== 'object') return aus
  for (const [k, x] of Object.entries(roh as Record<string, Eintrag>)) {
    if (!KENNUNG.test(k) || !x || typeof x !== 'object') continue
    const e: Eintrag = {}
    if (x.wirksam && festlegungGueltig(x.wirksam)) e.wirksam = x.wirksam
    if (x.erwartet && festlegungGueltig(x.erwartet)) e.erwartet = x.erwartet
    // Ein Widerspruch bleibt auch, wenn sein Inhalt verdorben ist: sonst gäbe eine kaputte Zeile ein gesperrtes Projekt frei.
    if (x.widerspruch) e.widerspruch = { seit: String(x.widerspruch.seit ?? ''), gegenstelle: String(x.widerspruch.gegenstelle ?? ''), dort: festlegungGueltig(x.widerspruch.dort) ? x.widerspruch.dort : null }
    if (typeof x.name === 'string') e.name = x.name.slice(0, 120)
    if (e.wirksam || e.erwartet || e.widerspruch) aus[k] = e
  }
  return aus
}

export class Heimaten {
  private ablage = new Ablage<{ projekte: Eintraege }>(HEIMAT_DATEI, 1, () => ({ projekte: {} }))
  /** Warten auf den Klick im Fenster; Schlüssel ist die Kennung der Frage. */
  readonly fragen = new Map<string, HeimatFrage>()
  private abgelehnt = new Set<string>()

  get fehler(): string | null {
    return this.ablage.fehler
  }

  /** Alle Einträge, geprüft. Eine Kopie: geändert wird nur über `setzen`. */
  eintraege(): Eintraege {
    return bereinigt(this.ablage.get().projekte)
  }

  eintrag(projekt: string | undefined): Eintrag | undefined {
    if (!projekt) return undefined
    const e = this.eintraege()
    return Object.hasOwn(e, projekt) ? e[projekt] : undefined
  }

  /** Schreibt die Einträge, wenn sie sich geändert haben. Liefert, ob. */
  setzen(neu: Eintraege): boolean {
    const vorher = JSON.stringify(this.eintraege())
    const nachher = bereinigt(neu)
    if (JSON.stringify(nachher) === vorher) return false
    this.ablage.get().projekte = nachher
    this.ablage.save()
    // Kein Geheimnis, aber eine Angabe dieses Rechners: nur sein Benutzer liest sie.
    try { fs.chmodSync(HEIMAT_DATEI, 0o600) } catch { /* Dateisystem ohne Rechte */ }
    return true
  }

  /** Der Mensch hier will diese Heimat: erwartet, bis die Gegenstelle zustimmt. */
  erwarten(projekt: string, f: Omit<Festlegung, 'nr' | 'seit'> & { nr?: string }, name?: string): Festlegung {
    const e = this.eintraege()
    const erwartet: Festlegung = { heimat: f.heimat, gegenstelle: f.gegenstelle, von: f.von, nr: f.nr ?? id(8), seit: new Date().toISOString() }
    e[projekt] = { ...(e[projekt] ?? {}), erwartet, ...(name ? { name: name.slice(0, 120) } : {}) }
    this.setzen(e)
    return erwartet
  }

  /** Nimmt den eigenen, noch nicht vereinbarten Vorschlag zurück. Was gilt, bleibt. */
  zurueckziehen(projekt: string): boolean {
    const e = this.eintraege()
    if (!e[projekt]?.erwartet) return false
    const { erwartet: _weg, ...rest } = e[projekt]
    if (rest.wirksam || rest.widerspruch) e[projekt] = rest
    else delete e[projekt]
    return this.setzen(e)
  }

  frageNeu(f: Omit<HeimatFrage, 'id' | 'zeit'>): HeimatFrage {
    // Eine neuere Anfrage zum selben Projekt und derselben Gegenstelle ersetzt die ältere.
    for (const [k, x] of this.fragen) if (x.projekt === f.projekt && x.gegenstelle === f.gegenstelle && x.art === f.art) this.fragen.delete(k)
    const neu: HeimatFrage = { ...f, id: `heimat-${id(6)}`, zeit: new Date().toISOString() }
    this.fragen.set(neu.id, neu)
    return neu
  }

  ablehnen(nr: string): void {
    this.abgelehnt.add(nr)
  }

  istAbgelehnt(nr: string): boolean {
    return this.abgelehnt.has(nr)
  }
}
