/**
 * Rechnerliste (R-61): andere Rechner, die dieses Deck anbindet. Sie liegt im Zustandsordner (`fernrechner.json`),
 * nicht im Projekt: SSH-Ziele sind Angaben dieses Rechners und gehören in kein Repository (V9).
 */
import path from 'path'
import { Ablage, HOME } from '../basis'
import { KENNUNG_MUSTER, NAME_MUSTER, ortPruefen, socketPruefen, zielPruefen } from './eingabe'

export interface Rechner {
  /** Kurzer Name für Befehle (`coop rechner test werkbank`). */
  name: string
  /** SSH-Ziel, wie man es `ssh` gibt: `nutzer@rechner` oder ein Alias aus `~/.ssh/config`. */
  ziel: string
  /** Kennung des Rechners dort (R-60), beim ersten erfolgreichen Verbinden gemerkt. */
  kennung?: string
  /** Name, den der Rechner dort für sich nennt; sonst gilt `name`. */
  anzeige?: string
  /** Ort des Decks dort (Ordner mit `dist/kern/coop-deck-kern.js`); leer: suchen. */
  deck?: string
  /** Zustandsordner dort; leer: Vorgabe des Systems dort. */
  zustand?: string
  /** tmux-Server des Kerns dort; leer: seine Vorgabe. */
  socket?: string
  /** Soll die Verbindung stehen? Der Kern verbindet beim Start wieder, was aktiv ist. */
  aktiv?: boolean
  /** PID des Kerns dort, wenn dieses Deck ihn gestartet hat. */
  gestartet?: number
  seit: string
}

export const LISTE = path.join(HOME, 'fernrechner.json')

/** Nur Einträge, die jede Prüfung bestehen; eine von Hand verdorbene Zeile verbindet nichts. */
function gueltig(r: Rechner): boolean {
  if (!r || typeof r !== 'object' || !NAME_MUSTER.test(String(r.name)) || !zielPruefen(r.ziel).ok) return false
  if (r.kennung !== undefined && !KENNUNG_MUSTER.test(String(r.kennung))) return false
  for (const o of [r.deck, r.zustand]) if (o !== undefined && !ortPruefen(o).ok) return false
  if (r.socket !== undefined && !socketPruefen(r.socket).ok) return false
  if (r.gestartet !== undefined && !(Number.isInteger(r.gestartet) && r.gestartet > 0)) return false
  return true
}

export class Rechnerliste {
  private ablage = new Ablage<{ rechner: Rechner[] }>(LISTE, 1, () => ({ rechner: [] }))

  get fehler(): string | null {
    return this.ablage.fehler
  }

  alle(): Rechner[] {
    return this.ablage.get().rechner.filter(gueltig)
  }

  get(name: string): Rechner | undefined {
    return this.alle().find((r) => r.name === name)
  }

  hinzufuegen(r: Rechner): void {
    if (!gueltig(r)) throw new Error('ungültiger Eintrag')
    this.ablage.get().rechner.push(r)
    this.ablage.save()
  }

  aendern(name: string, patch: Partial<Rechner>): Rechner | undefined {
    const r = this.ablage.get().rechner.find((x) => x.name === name)
    if (!r) return undefined
    const neu = { ...r, ...patch }
    for (const k of Object.keys(neu) as (keyof Rechner)[]) if (neu[k] === undefined || neu[k] === '') delete neu[k]
    if (!gueltig(neu)) throw new Error('ungültiger Eintrag')
    Object.assign(r, patch)
    for (const k of Object.keys(r) as (keyof Rechner)[]) if (r[k] === undefined || r[k] === '') delete r[k]
    this.ablage.save()
    return r
  }

  entfernen(name: string): boolean {
    const l = this.ablage.get().rechner
    const i = l.findIndex((x) => x.name === name)
    if (i < 0) return false
    l.splice(i, 1)
    this.ablage.save()
    return true
  }
}
