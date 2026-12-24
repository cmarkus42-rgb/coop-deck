/**
 * Fernprotokoll (R-75): welche Rechner einander verstehen.
 *
 * Bis R-73 verband das Deck zwei Rechner nur bei genau gleicher Fassung (Version und Prüfsumme der Kernquellen). Jeder
 * neue Stand trennte sie, bis beide neu gebaut waren. Jetzt zählt die Nummer des Fernprotokolls: Sie steigt nur, wenn
 * sich der Kanal zwischen zwei Rechnern unverträglich ändert. Bei gleicher Nummer wird verbunden, auch wenn die
 * Fassungen verschieden sind; die Fassung dort zeigt das Deck dann nur noch an.
 *
 * Was „verträglich“ heißt (auch in `CONTRIBUTING.md`):
 * - Eine Methode oder ein Ereignis kommt hinzu: verträglich. Der Abdruck unten bekommt eine Ergänzung. Ein älterer
 *   Rechner kennt sie nicht; wer sie dort ruft, bekommt hier sofort „dort zu alt“ (`verbindung.ts`), ohne Anfrage.
 * - Eine Methode oder ein Ereignis fällt weg, bedeutet etwas anderes, bekommt andere Argumente oder eine andere Antwort,
 *   oder an der Sicherheit ändert sich etwas (Nachweis, Freigabe, eigene Fassungen): neue Nummer, neuer Abdruck.
 *
 * Sicherheit geht vor Verträglichkeit: Jede Seite prüft weiter nach ihrer eigenen Liste (`fernTabelle` in
 * `freigabe.ts`), ihren eigenen Fassungen (`NUR_ALS_ERSATZ`) und mit dem Nachweis aus `beweis.ts`. Die Nummer entscheidet
 * nur, ob überhaupt verbunden wird; was ein Rechner erlaubt, sagt allein er selbst.
 *
 * Der Abdruck hält je Nummer fest, was der Kanal hergibt. Ein Test (`test/fern-protokoll.test.ts`) vergleicht ihn mit
 * `freigabe.ts`: Wer die Liste ändert, muss hier entscheiden. Der Grundstock einer Nummer ist zugleich das, was ein
 * Rechner mit dieser Nummer mindestens kann, wenn er selbst nichts darüber sagt (der Stand vor R-75 kennt
 * `fernFaehigkeiten` nicht).
 */
import { FERN_EREIGNISSE, FERN_METHODEN, NUR_ALS_ERSATZ } from './freigabe'

/** Die Nummer dieses Stands. Nur erhöhen, wenn der Kanal unverträglich wird (siehe oben). */
export const PROTOKOLL_NUMMER = 1

/**
 * Die Nummer, mit der dieser Kern auftritt. `COOP_DECK_FERN_PROTOKOLL` überschreibt sie, damit sich ein unverträglicher
 * Rechner nachstellen lässt (Tests), wie `COOP_DECK_FASSUNG` die Fassung.
 */
export const FERN_PROTOKOLL: number = (() => {
  const n = Number(process.env.COOP_DECK_FERN_PROTOKOLL)
  return Number.isInteger(n) && n > 0 ? n : PROTOKOLL_NUMMER
})()

/** Ein Rechner, der eine Fassung nennt, aber keine Nummer, ist der Stand vor R-75: Nummer 1. */
export const PROTOKOLL_OHNE_NUMMER = 1

/** Rufe des Kanals selbst, neben den freigegebenen Methoden (`kanal.ts`, `fernAufrufen`). */
export const FERN_KANAL = ['puls', 'fernAbo', 'fernTerminal', 'fernFaehigkeiten'] as const

export interface Teile {
  /** Freigegebene Methoden (`FERN_METHODEN`). */
  methoden?: readonly string[]
  /** Ereignisse auf Abo (`FERN_EREIGNISSE`). */
  ereignisse?: readonly string[]
  /** Methoden nur in eigener Fassung (`NUR_ALS_ERSATZ`). */
  nurAlsErsatz?: readonly string[]
  /** Rufe des Kanals (`FERN_KANAL`). */
  kanal?: readonly string[]
}

export interface Ergaenzung extends Teile {
  /** Woher die Ergänzung kommt, etwa der Roadmap-Punkt. */
  was: string
}

/**
 * Abdruck je Nummer: der Grundstock, mit dem die Nummer eingeführt wurde, und verträgliche Ergänzungen in der Reihenfolge,
 * in der sie kamen. Nur hinzufügen; was hier einmal steht, bleibt.
 */
export const ABDRUCK: Record<number, { grund: Required<Teile>; ergaenzungen: Ergaenzung[] }> = {
  1: {
    // Stand 57ee949 (R-73), der letzte, der exakt die Fassung verglich.
    grund: {
      methoden: [
        'fernRechner', 'projekte', 'laufend', 'sitzungenListe', 'eingang', 'clis', 'projektOeffnen', 'dienste', 'suche',
        'dateiAdresse', 'pfadZiel', 'pfadZuAdresse', 'briefingVorschau', 'rueckmeldungVorschau',
        'sitzungStarten', 'sitzungFortsetzen', 'sitzungBeenden', 'sitzungEntfernen', 'sitzungBenennen',
        'verbinden', 'eingabe', 'groesse', 'jetztZustellen', 'auftragSenden',
        'sprachEingabe', 'sitzungAendern',
        'artefaktNeu', 'rueckmeldungSenden', 'frageBeantworten', 'frageAbraeumen', 'hinweisGesehen', 'anfrageGesehen',
        'heimatAbgleich',
        'projektHinzufuegen',
      ],
      ereignisse: ['sitzung', 'schlange', 'eingang', 'dateien', 'zeigen', 'hinweis', 'frage', 'aktion', 'dienste', 'neu-verbunden', 'heimat', 'projekte'],
      nurAlsErsatz: ['heimatAbgleich', 'projektHinzufuegen'],
      kanal: ['puls', 'fernAbo', 'fernTerminal'],
    },
    ergaenzungen: [
      { was: 'R-75', kanal: ['fernFaehigkeiten'] },
      { was: 'R-80', methoden: ['dienstAusgabe', 'dienstStoppen', 'dienstAktiv', 'dienstEntfernen'] },
      // Heimat wechseln: nur neue Methoden, alle in eigener Fassung. Ein älterer Rechner kennt sie nicht; mit ihm wird
      // kein Wechsel ausgelöst (`kann` in `fern/wechsel.ts`), der Abgleich der Heimat (R-63) bleibt wie er war.
      {
        was: 'R-72',
        methoden: ['wechselAbgleich', 'wechselManifest', 'wechselLesen', 'wechselUebergeben', 'wechselBeginnen', 'wechselSchreiben', 'wechselPruefen', 'wechselAnnehmen', 'wechselAbbrechen', 'fensterOffen'],
        nurAlsErsatz: ['wechselAbgleich', 'wechselManifest', 'wechselLesen', 'wechselUebergeben', 'wechselBeginnen', 'wechselSchreiben', 'wechselPruefen', 'wechselAnnehmen', 'wechselAbbrechen', 'fensterOffen'],
      },
      // Aktualisierung: nur neue Methoden, alle in eigener Fassung. Ein älterer Rechner kennt sie nicht; als Quelle sagt
      // das Deck dann „kann das noch nicht“, die Verbindung bleibt (`kann` in `aktualisierung.ts`).
      {
        was: 'R-99',
        methoden: ['aktualisierungStand', 'aktualisierungBuendel', 'aktualisierungLesen'],
        nurAlsErsatz: ['aktualisierungStand', 'aktualisierungBuendel', 'aktualisierungLesen'],
      },
    ],
  },
}

/** Alles, was eine Nummer nach Grundstock und Ergänzungen umfasst. */
export function abdruckVoll(nr: number): Required<Teile> | null {
  const a = ABDRUCK[nr]
  if (!a) return null
  const voll = { methoden: [...a.grund.methoden], ereignisse: [...a.grund.ereignisse], nurAlsErsatz: [...a.grund.nurAlsErsatz], kanal: [...a.grund.kanal] }
  for (const e of a.ergaenzungen) {
    for (const k of ['methoden', 'ereignisse', 'nurAlsErsatz', 'kanal'] as const) voll[k].push(...(e[k] ?? []))
  }
  return voll
}

/** Was dieser Stand tatsächlich hat, aus `freigabe.ts` und `kanal.ts`. */
export function stand(): Required<Teile> {
  return { methoden: [...FERN_METHODEN], ereignisse: [...FERN_EREIGNISSE], nurAlsErsatz: [...NUR_ALS_ERSATZ], kanal: [...FERN_KANAL] }
}

/**
 * Was ein Rechner dort kann, wie er es selbst sagt (`fernFaehigkeiten`) oder, wenn er schweigt, der Grundstock seiner
 * Nummer. Hier gilt es nur, um einen Aufruf, den der Rechner dort nicht kennt, gar nicht erst hinauszuschicken; erlaubt
 * wird dort weiter nur, was dessen eigene Liste hergibt.
 */
export interface Gegenueber {
  protokoll: number
  fassung: string
  methoden: string[]
  ereignisse: string[]
  /** Hat der Rechner selbst geantwortet, oder gilt der Grundstock? */
  selbst: boolean
}

const NAME = /^[A-Za-z][A-Za-z0-9-]{0,63}$/

/** Liest die Antwort auf `fernFaehigkeiten`; Unlesbares fällt weg. Ohne Antwort: der Grundstock. */
export function gegenueberLesen(roh: unknown, protokoll: number, fassung: string): Gegenueber {
  const o = roh && typeof roh === 'object' ? roh as Record<string, unknown> : null
  const namen = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is string => typeof n === 'string' && NAME.test(n)).slice(0, 1000) : null)
  const methoden = namen(o?.methoden)
  const ereignisse = namen(o?.ereignisse)
  if (o && methoden && ereignisse) {
    const p = typeof o.protokoll === 'number' && Number.isInteger(o.protokoll) && o.protokoll > 0 ? o.protokoll : protokoll
    return { protokoll: p, fassung, methoden, ereignisse, selbst: true }
  }
  const g = ABDRUCK[protokoll]?.grund
  return { protokoll, fassung, methoden: [...(g?.methoden ?? [])], ereignisse: [...(g?.ereignisse ?? [])], selbst: false }
}

/** Was hier zum Fernkanal gehört, dort aber fehlt. */
export function fehltDort(g: Gegenueber): { methoden: string[]; ereignisse: string[] } {
  const m = new Set(g.methoden)
  const e = new Set(g.ereignisse)
  return { methoden: FERN_METHODEN.filter((x) => !m.has(x)), ereignisse: FERN_EREIGNISSE.filter((x) => !e.has(x)) }
}
