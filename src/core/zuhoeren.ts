/**
 * Zuhören: das Deck hört durchgehend zu und macht aus jedem gesprochenen Satz einen Text (VO-01).
 * Silero entscheidet je Stück Ton, ob jemand spricht; aus der Folge dieser Werte entstehen Sätze.
 * Alles läuft im Deck selbst, kein Ton verlässt die Maschine (VO-07).
 *
 * Herkunft: `Abschnitte` folgt dem VADSegmenter aus einem anderen Projekt desselben Autors, der seinerseits den
 * FrameProcessor von vad-web nachbildet; die Schwellen sind dort im Alltag erprobt.
 */
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { EventEmitter } from 'events'
import type { InferenceSession, Tensor } from 'onnxruntime-web'

export const RATE = 16000
/** Ein Stück Ton, wie Silero es erwartet: 96 ms. */
export const STUECK = 1536

export interface Schwellen {
  /** Ab hier gilt ein Stück als Sprache. */
  sprache: number
  /** Darunter zählt es als Pause. Dazwischen bleibt alles, wie es ist. */
  pause: number
  /** So viele Pausenstücke beenden einen Satz. */
  pausenStuecke: number
  /** Ebenso, während das Deck vorliest: dann zählt nur ein kurzes Wort wie „Stopp“, und es soll schnell wirken. */
  pausenBeimVorlesen: number
  /** So viele Stücke vor dem ersten Sprachstück gehen mit, damit der Anlaut nicht fehlt. */
  vorlauf: number
  /** Weniger Sprachstücke sind ein Geräusch. Ein gesprochenes „stopp“ hat zwei, „hoch“ drei (gemessen): mehr zu verlangen, verschluckt Befehle. */
  mindestens: number
  /** Längster Satz in Abtastwerten; danach wird geschnitten. */
  hoechstens: number
}
export const SCHWELLEN: Schwellen = { sprache: 0.5, pause: 0.25, pausenStuecke: 14, pausenBeimVorlesen: 4, vorlauf: 8, mindestens: 2, hoechstens: 60 * RATE }

export type Schnitt = { art: 'beginn' } | { art: 'verworfen' } | { art: 'ende'; ton: Float32Array; gestoert: boolean }

/** Aus Stücken mit Sprachwahrscheinlichkeit werden Sätze. Reine Rechnung, ohne Modell und ohne Uhr. */
export class Abschnitte {
  private puffer: { ton: Float32Array; sprache: boolean; gestoert: boolean }[] = []
  private laenge = 0
  private spricht = false
  private pausen = 0

  constructor(private readonly s: Schwellen = SCHWELLEN) {}

  /** `gestoert`: währenddessen las das Deck selbst vor. */
  stueck(ton: Float32Array, p: number, gestoert = false): Schnitt[] {
    const aus: Schnitt[] = []
    const sprache = p >= this.s.sprache
    this.puffer.push({ ton, sprache, gestoert })
    this.laenge += ton.length
    if (sprache) this.pausen = 0
    if (sprache && !this.spricht) { this.spricht = true; aus.push({ art: 'beginn' }) }
    const grenze = this.puffer.some((x) => x.sprache && x.gestoert) ? this.s.pausenBeimVorlesen : this.s.pausenStuecke
    if (p < this.s.pause && this.spricht && ++this.pausen >= grenze) aus.push(this.schluss())
    if (this.spricht && this.laenge >= this.s.hoechstens) aus.push(this.schluss())
    while (!this.spricht && this.puffer.length > this.s.vorlauf) this.laenge -= this.puffer.shift()!.ton.length
    return aus
  }

  /** Verwirft, was gerade läuft. Liefert, ob ein Satz offen war. */
  leeren(): boolean {
    const offen = this.spricht
    this.puffer = []
    this.laenge = 0
    this.spricht = false
    this.pausen = 0
    return offen
  }

  private schluss(): Schnitt {
    const teile = this.puffer
    const laenge = this.laenge
    this.leeren()
    if (teile.filter((x) => x.sprache).length < this.s.mindestens) return { art: 'verworfen' }
    const ton = new Float32Array(laenge)
    let bei = 0
    for (const x of teile) { ton.set(x.ton, bei); bei += x.ton.length }
    return { art: 'ende', ton, gestoert: teile.some((x) => x.sprache && x.gestoert) }
  }
}

export interface Sprachmodell {
  wahrscheinlichkeit(ton: Float32Array): Promise<number>
  zuruecksetzen(): void
}

/** Wo Modell und Laufzeit liegen: gebaut neben dem Programm, beim Entwickeln im Repository. */
function dateien(): { modell: string; laufzeit: string } {
  const gebaut = path.join(__dirname, '..', 'vad')
  if (fs.existsSync(path.join(gebaut, 'silero_vad_legacy.onnx'))) return { modell: path.join(gebaut, 'silero_vad_legacy.onnx'), laufzeit: gebaut }
  const wurzel = path.join(__dirname, '..', '..')
  return { modell: path.join(wurzel, 'modelle', 'silero_vad_legacy.onnx'), laufzeit: path.join(wurzel, 'node_modules', 'onnxruntime-web', 'dist') }
}

/** Silero VAD (Fassung 4) über ONNX Runtime als WebAssembly: kein natives Modul, auf jedem System dieselbe Datei. */
export class Silero implements Sprachmodell {
  private h: Tensor
  private c: Tensor

  private constructor(private readonly ort: typeof import('onnxruntime-web'), private readonly netz: InferenceSession) {
    this.h = this.leer()
    this.c = this.leer()
  }

  static async laden(): Promise<Silero> {
    const { modell, laufzeit } = dateien()
    // `require`, nicht `import`: die ESM-Fassung sucht ihren eigenen Ort über import.meta, den es im gebauten Programm (CommonJS) nicht gibt.
    const ort = require('onnxruntime-web') as typeof import('onnxruntime-web')
    ort.env.wasm.numThreads = 1
    ort.env.wasm.wasmPaths = { mjs: pathToFileURL(path.join(laufzeit, 'ort-wasm-simd-threaded.mjs')).href }
    ort.env.wasm.wasmBinary = fs.readFileSync(path.join(laufzeit, 'ort-wasm-simd-threaded.wasm'))
    return new Silero(ort, await ort.InferenceSession.create(fs.readFileSync(modell), { executionProviders: ['wasm'] }))
  }

  private leer(): Tensor { return new this.ort.Tensor('float32', new Float32Array(128), [2, 1, 64]) }

  zuruecksetzen(): void { this.h = this.leer(); this.c = this.leer() }

  async wahrscheinlichkeit(ton: Float32Array): Promise<number> {
    const aus = await this.netz.run({
      input: new this.ort.Tensor('float32', ton, [1, ton.length]),
      sr: new this.ort.Tensor('int64', BigInt64Array.from([BigInt(RATE)]), [1]),
      h: this.h, c: this.c,
    })
    this.h = aus.hn
    this.c = aus.cn
    return Number(aus.output.data[0])
  }
}

export interface HoerTeile {
  modell: () => Promise<Sprachmodell>
  erkennen: (ton: Float32Array) => Promise<string>
  /** Liest das Deck gerade selbst vor? Dann hört das Mikrofon die eigene Stimme mit. */
  liestVor: () => boolean
}

/**
 * Was die Oberfläche erfährt. `nr` zählt die Sätze: das Ziel eines Satzes steht fest, wenn er beginnt,
 * auch wenn der Mensch während des Erkennens den Reiter wechselt.
 */
export type HoerMeldung =
  | { art: 'beginn' | 'erkennt' | 'verworfen'; nr: number }
  | { art: 'text'; nr: number; text: string; gestoert: boolean }
  | { art: 'fehler'; nr: number; text: string }

/** Ton hinein, Sätze heraus, streng der Reihe nach. Was beim Ausschalten noch unterwegs ist, kommt nicht mehr an. */
export class Zuhoerer extends EventEmitter {
  private lauf = 0
  private an = false
  private nr = 0
  private modell: Sprachmodell | null = null
  private abschnitte = new Abschnitte()
  private tonKette: Promise<void> = Promise.resolve()
  private textKette: Promise<void> = Promise.resolve()
  private lasVor = false

  constructor(private readonly teile: HoerTeile) { super() }

  get laeuft(): boolean { return this.an }

  async start(): Promise<void> {
    const lauf = ++this.lauf
    const modell = this.modell ?? await this.teile.modell()
    this.modell = modell
    // Während des Ladens schon wieder ausgeschaltet oder neu gestartet.
    if (lauf !== this.lauf) return
    await this.tonKette
    if (lauf !== this.lauf) return
    modell.zuruecksetzen()
    this.abschnitte.leeren()
    this.lasVor = false
    this.an = true
  }

  stop(): void {
    this.lauf++
    this.an = false
  }

  ton(stueck: Float32Array): void {
    if (!this.an || stueck.length !== STUECK) return
    const lauf = this.lauf
    const liestVor = this.teile.liestVor()
    this.tonKette = this.tonKette.then(async () => {
      if (lauf !== this.lauf) return
      const p = await this.modell!.wahrscheinlichkeit(stueck)
      if (lauf !== this.lauf) return
      // Das Vorlesen ist zu Ende: was bis hier mitgehört wurde, war die eigene Stimme. Der nächste Satz beginnt frisch.
      if (this.lasVor && !liestVor && this.abschnitte.leeren()) this.melde({ art: 'verworfen', nr: this.nr })
      this.lasVor = liestVor
      for (const s of this.abschnitte.stueck(stueck, p, liestVor)) {
        if (s.art === 'beginn') this.melde({ art: 'beginn', nr: ++this.nr })
        else if (s.art === 'verworfen') this.melde({ art: 'verworfen', nr: this.nr })
        else this.erkenne(s.ton, s.gestoert, this.nr, lauf)
      }
    }).catch((e: Error) => {
      if (lauf !== this.lauf) return
      this.stop()
      this.melde({ art: 'fehler', nr: 0, text: e.message })
    })
  }

  /** Wartet, bis alles Eingereichte verarbeitet ist (für Tests). */
  async ruhe(): Promise<void> { await this.tonKette; await this.textKette }

  private erkenne(ton: Float32Array, gestoert: boolean, nr: number, lauf: number): void {
    this.melde({ art: 'erkennt', nr })
    this.textKette = this.textKette.then(async () => {
      if (lauf !== this.lauf) return
      let m: HoerMeldung
      try { m = { art: 'text', nr, text: await this.teile.erkennen(ton), gestoert } } catch (e) { m = { art: 'fehler', nr, text: (e as Error).message } }
      if (lauf === this.lauf) this.melde(m)
    })
  }

  private melde(m: HoerMeldung): void { this.emit('meldung', m) }
}

/** Abtastwerte als WAV (16 Bit, mono), wie whisper-cli es liest. */
export function alsWav(ton: Float32Array): Buffer {
  const b = Buffer.alloc(44 + ton.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + ton.length * 2, 4); b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(ton.length * 2, 40)
  for (let i = 0; i < ton.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ton[i])) * 32767), 44 + i * 2)
  return b
}
