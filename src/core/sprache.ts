/**
 * Sprache und Fernbedienung (VO-01 bis VO-07). Erkennung und Ausgabe laufen lokal über
 * Programme, die auf der Maschine liegen: nichts davon bringt das Deck mit, und kein Ton
 * verlässt die Maschine (VO-07). Wo sie liegen, steht in den Einstellungen.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { EventEmitter } from 'events'
import { execFile, spawn, type ChildProcess } from 'child_process'
import { HOME, enhancedPath, sprachVorgabe } from './basis'
import { findeProgramm, vorleser } from './plattform'
import { t, sprache as anzeigesprache, type Schluessel } from '../texte'
import { alsWav } from './zuhoeren'

export type SagenStufe = 'aus' | 'knapp' | 'alles'
export const SAGEN_STUFEN: SagenStufe[] = ['aus', 'knapp', 'alles']
/** Die Stufe aus den Einstellungen; ohne Angabe gilt `knapp`. */
export const sagenStufe = (e: SprachEinstellung): SagenStufe => (SAGEN_STUFEN.includes(e.sagen as SagenStufe) ? e.sagen! : 'knapp')

export interface SprachEinstellung {
  /** Whisper-Modell (`ggml-*.bin`). Leer: das erste unter `<Deck-Ordner>/modelle/`. */
  modell?: string
  /** Sprache der Erkennung, z. B. `de`. */
  sprache?: string
  /** Hinweise und Fragen der Session im Fokus vorlesen (VO-05). */
  ausgabe?: boolean
  /**
   * Was eine Session mit `coop sagen` spricht, wenn vorgelesen wird: `knapp` (Vorgabe) nur Ergebnisse und direkte
   * Antworten, `alles` alles Relevante mit Sprechregeln, `aus` gar nichts. Steht im Briefing, wirkt also ab dem Start einer Session.
   */
  sagen?: SagenStufe
  /** Stimme der Ausgabe; leer nimmt die Vorgabe des Systems. Ein Pfad auf eine `.onnx`-Datei wählt eine Piper-Stimme. */
  stimme?: string
  /** Programm `piper` für Piper-Stimmen. Leer: das erste im Suchpfad. */
  piper?: string
  /** Lautstärke des Vorlesens in Prozent, 5 bis 150. Leer: 100. */
  lautstaerke?: number
  /** Programm, das Tasten einer BT-Fernbedienung als JSON-Zeilen meldet (VO-02). */
  bruecke?: string
  /** Taste der Fernbedienung → Aktion des Decks. */
  tasten?: Record<string, string>
  /** Kurzbefehle ohne Rufwort („senden“, „löschen“ …). Fehlt die Angabe, gelten sie. */
  kurzbefehle?: boolean
  /** Zuhören: jeden Satz an eine Session gleich abschicken statt nur eintippen. */
  selbstSenden?: boolean
}

/** Was eine Taste der Fernbedienung oder ein Sprachbefehl im Deck auslösen kann: Kennung → Schlüssel der Beschreibung. */
export const AKTIONEN = {
  diktat: 'aktion.diktat',
  zuhoeren: 'aktion.zuhoeren',
  anheften: 'aktion.anheften',
  senden: 'aktion.senden',
  abbrechen: 'aktion.abbrechen',
  'session-vor': 'aktion.session-vor',
  'session-zurueck': 'aktion.session-zurueck',
  'reiter-vor': 'aktion.reiter-vor',
  'reiter-zurueck': 'aktion.reiter-zurueck',
  hoch: 'aktion.hoch',
  runter: 'aktion.runter',
  'ganz-hoch': 'aktion.ganz-hoch',
  'ganz-runter': 'aktion.ganz-runter',
  'neue-zeile': 'aktion.neue-zeile',
  kopieren: 'aktion.kopieren',
  einfuegen: 'aktion.einfuegen',
  stille: 'aktion.stille',
  eingang: 'aktion.eingang',
} satisfies Record<string, Schluessel>

/** Die Aktionen mit ihrer Beschreibung in der gewählten Sprache. */
export function aktionen(): Record<string, string> {
  return Object.fromEntries(Object.entries(AKTIONEN).map(([k, v]) => [k, t(v)]))
}

/** Vorgabe für die Fernbedienung mit zwei Tasten. */
export const TASTEN_VORGABE: Record<string, string> = { big: 'diktat', small: 'senden' }

const finde = (name: string): string | null => findeProgramm(name, enhancedPath())

/** Das Vorleseprogramm dieses Systems, sofern eines da ist: `say` unter macOS, sonst `espeak-ng`. */
function findeVorleser(e: SprachEinstellung): { datei: string; argumente: string[] } | null {
  const stimme = /^[\p{L}\p{N} ().+_-]{1,60}$/u.test(e.stimme ?? '') ? e.stimme! : undefined
  for (const v of vorleser(process.platform, { stimme, sprache: anzeigesprache() })) {
    const datei = finde(v.programm)
    if (datei) return { datei, argumente: v.argumente }
  }
  return null
}

function findeModell(e: SprachEinstellung): string | null {
  if (e.modell?.trim()) {
    const f = e.modell.trim().replace(/^~(?=\/|$)/, os.homedir())
    return fs.existsSync(f) ? f : null
  }
  const dir = path.join(HOME, 'modelle')
  try {
    const n = fs.readdirSync(dir).filter((x) => /^ggml-.*\.bin$/.test(x)).sort()[0]
    return n ? path.join(dir, n) : null
  } catch { return null }
}

export interface SprachLage {
  erkennung: boolean
  ausgabe: boolean
  /** Womit vorgelesen wird: eine Piper-Stimme, das Programm des Systems oder nichts. */
  vorleser: 'piper' | 'system' | null
  /** Was dem Vorlesen fehlt, in Worten. */
  vorleserFehlt: string | null
  /** Weitere Piper-Stimmen im Ordner der gewählten. */
  stimmen: string[]
  /** Was fehlt, in Worten. */
  fehlt: string[]
  modell: string | null
  fernbedienung: boolean
}

export function lage(e: SprachEinstellung): SprachLage {
  const fehlt: string[] = []
  if (!finde('whisper-cli')) fehlt.push(t('voice.whisperFehlt'))
  if (!finde('ffmpeg')) fehlt.push(t('voice.ffmpegFehlt'))
  const modell = findeModell(e)
  if (!modell) fehlt.push(e.modell?.trim() ? t('voice.modellFehlt', { modell: e.modell }) : t('voice.keinModell', { ordner: path.join(HOME, 'modelle') }))
  const p = piperLage(e)
  const vorleser = p.gewollt ? (p.fehlt ? null : 'piper') : findeVorleser(e) ? 'system' : null
  return { erkennung: !fehlt.length, ausgabe: !!vorleser, vorleser, vorleserFehlt: p.gewollt ? p.fehlt : null, stimmen: p.stimmen, fehlt, modell, fernbedienung: !!e.bruecke?.trim() && fs.existsSync(e.bruecke.trim()) }
}

const lauf = (bin: string, args: string[], eingabe?: Buffer, frist = 120000) => new Promise<string>((ok, nein) => {
  const kind = execFile(bin, args, { env: { ...process.env, PATH: enhancedPath() }, timeout: frist, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) nein(new Error(`${path.basename(bin)}: ${String(stderr || err.message).trim().split('\n').slice(-2).join(' ')}`))
    else ok(String(stdout))
  })
  kind.stdin?.on('error', () => undefined)
  kind.stdin?.end(eingabe)
})


/** Was Whisper ausgibt, wenn niemand spricht, ist kein Text. */
export function saeubern(roh: string): string {
  // Steuerzeichen und unsichtbare Richtungszeichen gehören nicht in eine Eingabe, die in ein Terminal getippt wird.
  return roh.split('\n').map((z) => z.trim()).filter((z) => z && !/^[\[(].*[\])]$/.test(z)).join(' ').replace(/[\u0000-\u001f\u007f\u200e\u200f]/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Wörter, die Whisper bei Rauschen und Stille erfindet (Abspänne aus seinen Trainingsdaten) oder endlos wiederholt.
 * Nur für Zuhören: dort kommt jedes Geräusch an. Wer ein Diktat auslöst, hat etwas gesagt, auch wenn es „Vielen Dank“ ist.
 * Liste aus einem anderen Projekt desselben Autors.
 */
export function ohneGeraeusch(text: string): string {
  const s = text.replace(/\[.*?\]|\(.*?\)|♪[^♪]*♪?/g, ' ').replace(/\s+/g, ' ').trim()
  const kern = s.toLowerCase().replace(/[\s.,!?…–—-]+$/u, '')
  if (kern.length < 2) return ''
  if (/^(musik|gesang|music|singing|untertitel( (von|im auftrag|der amara).*)?|subtitles( by.*)?|vielen dank|thank you|thanks for watching|danke f(ü|ue)rs zuschauen|mou|swr( 20\d\d)?|zdf|ard|verwendet)$/u.test(kern)) return ''
  if (/^([\p{L}\p{N}]+)(?:[\s,.;-]+\1){2,}$/iu.test(kern)) return ''
  return s
}

/** Ein kurzer Laufordner für eine Tondatei; er verschwindet, sobald der Text da ist. */
async function mitWav(fuelle: (wav: string) => Promise<void>, e: SprachEinstellung): Promise<string> {
  const l = lage(e)
  if (!l.erkennung) throw new Error(l.fehlt.join(' '))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-ton-'))
  const wav = path.join(dir, 'ton.wav')
  try {
    await fuelle(wav)
    // Ohne eigene Angabe wird in der Sprache des Systems erkannt, nicht in der der Oberfläche: wer das Deck englisch
    // benutzt und deutsch spricht, bekäme sein Diktat sonst übersetzt. Der Hinweis nennt Whisper Rufwort und Befehle.
    const sprache = /^[a-z]{2,3}$/.test(e.sprache ?? '') ? e.sprache! : sprachVorgabe()
    return saeubern(await lauf(finde('whisper-cli')!, ['-m', l.modell!, '-l', sprache, '-nt', '-np', '--prompt', t('voice.rufworte'), '-f', wav]))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** Aufnahme (beliebiges Format, das ffmpeg liest) → Text. */
export function erkennen(audio: Buffer, e: SprachEinstellung): Promise<string> {
  return mitWav(async (wav) => { await lauf(finde('ffmpeg')!, ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-y', wav], audio, 30000) }, e)
}

/** Ein Satz aus dem Zuhören-Modus (16 kHz, mono) → Text. Geräusche, aus denen Whisper Wörter macht, ergeben nichts. */
export async function erkennenSatz(ton: Float32Array, e: SprachEinstellung): Promise<string> {
  return ohneGeraeusch(await mitWav((wav) => fs.promises.writeFile(wav, alsWav(ton)), e))
}

/**
 * Wie `erkennen`, aber aus einer Datei und ohne Rufwort-Hinweis: für gesprochene Notizen vom Handy,
 * die länger sein dürfen und in Containern kommen, die ffmpeg nicht aus einem Strom lesen kann (m4a).
 */
export async function erkennenDatei(datei: string, e: SprachEinstellung): Promise<string> {
  const l = lage(e)
  if (!l.erkennung) throw new Error(l.fehlt.join(' '))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-ton-'))
  const wav = path.join(dir, 'ton.wav')
  try {
    await lauf(finde('ffmpeg')!, ['-hide_banner', '-loglevel', 'error', '-i', datei, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-y', wav], undefined, 300000)
    // Ohne eigene Angabe erkennt Whisper die Sprache selbst: eine Notiz ist in der Sprache des Menschen, nicht in der der Oberfläche.
    // Mit einer festen anderen Sprache gäbe Whisper den Satz übersetzt aus.
    const sprache = /^[a-z]{2,3}$/.test(e.sprache ?? '') ? e.sprache! : 'auto'
    return saeubern(await lauf(finde('whisper-cli')!, ['-m', l.modell!, '-l', sprache, '-nt', '-np', '-f', wav], undefined, 1800000))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** Was gerade spricht oder die Stimme dafür erzeugt; `halt` bricht es ab. */
interface Laut { halt: () => void }
let spricht: Laut | null = null
let zuletztLaut = 0
/** So lange nach dem Ende gilt die Stimme noch als hörbar: Lautsprecher und Mikrofon hinken nach. */
const NACHHALL_MS = 600
/** Ansagen, die nach der laufenden kommen (`coop sagen`): eine Session sagt oft zwei Dinge hintereinander. */
const reihe: { text: string; e: SprachEinstellung }[] = []
/** Mehr wartet nicht: eine Session in einer Schleife soll das Deck nicht minutenlang reden lassen. */
const REIHE_MAX = 8
function verstummt(l: Laut | null): void {
  if (!l || spricht !== l) return
  spricht = null
  zuletztLaut = Date.now()
  for (let n = reihe.shift(); n; n = reihe.shift()) if (sprecheJetzt(n.text, n.e)) break
}
const alsLaut = (kind: ChildProcess): Laut => ({ halt: () => { try { kind.kill() } catch { /* schon still */ } } })

/**
 * Spielt eine fertige Tondatei im Fenster des Decks ab und liefert, wie man sie anhält, oder null ohne Fenster.
 * Dort kennt die Echounterdrückung des Mikrofons die eigene Stimme und zieht sie ab; spielt `say` oder `afplay`
 * selbst, hört das Mikrofon sie voll mit, und ein „Stopp“ geht darin unter.
 */
export type Abspielen = (wav: Buffer, fertig: () => void) => (() => void) | null
let imFenster: Abspielen | null = null
export function abspielenImFenster(f: Abspielen | null): void { imFenster = f }

/** Dauer einer WAV-Datei aus ihrem Kopf, in Millisekunden. */
export function wavDauer(wav: Buffer): number {
  const proSekunde = wav.length >= 44 ? wav.readUInt32LE(28) : 0
  return proSekunde > 0 ? Math.round(((wav.length - 44) / proSekunde) * 1000) : 0
}

/** Erzeugt die Stimme als Datei und spielt sie ab. `eingabe` geht über stdin, nie als Argument und nie durch eine Shell. */
function erzeugenUndSpielen(start: (wav: string, dir: string) => ChildProcess, eingabe?: string): boolean {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coopdeck-stimme-'))
  const wav = path.join(dir, 'satz.wav')
  const weg = () => fs.rmSync(dir, { recursive: true, force: true })
  const kind = start(wav, dir)
  const l = alsLaut(kind)
  spricht = l
  if (eingabe !== undefined) { kind.stdin?.on('error', () => undefined); kind.stdin?.end(eingabe) }
  kind.on('error', () => { verstummt(l); weg() })
  kind.on('exit', (code) => {
    // Inzwischen unterbrochen oder gescheitert: nichts abspielen.
    if (spricht !== l || code !== 0 || !fs.existsSync(wav)) { verstummt(l); return weg() }
    spielen(wav, weg, l)
  })
  return true
}

function spielen(wav: string, weg: () => void, vorher: Laut): void {
  if (imFenster) {
    let ton: Buffer | null = null
    try { ton = fs.readFileSync(wav) } catch { /* gleich weg */ }
    if (ton) {
      const l: Laut = { halt: () => undefined }
      // Meldet das Fenster das Ende nicht (neu geladen, abgestürzt), gilt die Stimme nach ihrer Dauer als still.
      const uhr = setTimeout(() => { l.halt(); verstummt(l) }, wavDauer(ton) + 3000)
      const halt = imFenster(ton, () => { clearTimeout(uhr); verstummt(l) })
      if (halt) {
        weg()
        l.halt = () => { clearTimeout(uhr); halt() }
        spricht = l
        return
      }
      clearTimeout(uhr)
    }
  }
  const abspiel = abspieler()
  if (!abspiel) { verstummt(vorher); return weg() }
  const spiel = spawn(abspiel.datei, [...abspiel.argumente, wav], { stdio: 'ignore' })
  const l = alsLaut(spiel)
  spricht = l
  spiel.on('exit', () => { verstummt(l); weg() })
  spiel.on('error', () => { verstummt(l); weg() })
}

/**
 * Vorlesen (VO-05). Ein neuer Text unterbricht den laufenden; mit `anhaengen` wartet er, bis der laufende
 * zu Ende ist. Der Text geht als Argument, nie durch eine Shell.
 */
export function sprechen(text: string, e: SprachEinstellung, anhaengen = false): boolean {
  if (anhaengen && spricht) {
    if (reihe.length >= REIHE_MAX) return false
    reihe.push({ text, e })
    return true
  }
  schweigen()
  return sprecheJetzt(text, e)
}

function sprecheJetzt(text: string, e: SprachEinstellung): boolean {
  const sauber = text.replace(/[`*_#>\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)
  if (!sauber) return false
  const p = piperLage(e)
  const laut = lautstaerke(e)
  if (p.gewollt) return p.fehlt ? false : sprechenMitPiper(sauber, p.programm!, p.stimme!, laut)
  const programm = findeVorleser(e)
  if (!programm) return false
  // `say` kennt keinen Schalter für die Lautstärke, aber eine Anweisung im Text; espeak nimmt sie als Amplitude.
  const istSay = path.basename(programm.datei) === 'say'
  const argumente = istSay || laut === 1 ? programm.argumente : [...programm.argumente, '-a', String(Math.round(laut * 100))]
  const worte = istSay && laut !== 1 ? `[[volm ${laut.toFixed(2)}]] ${sauber}` : sauber
  // Mit Fenster schreibt das Programm eine Datei, die das Fenster abspielt; ohne spricht es selbst.
  if (imFenster) {
    const ziel = (wav: string) => (istSay ? ['-o', wav, '--data-format=LEI16@22050'] : ['-w', wav])
    return erzeugenUndSpielen((wav) => spawn(programm.datei, [...argumente, ...ziel(wav), '--', worte], { stdio: 'ignore' }))
  }
  const kind = spawn(programm.datei, [...argumente, '--', worte], { stdio: 'ignore' })
  const l = alsLaut(kind)
  spricht = l
  // Nur die eigene Ansage abmelden: das Ende einer abgebrochenen käme sonst, während die nächste schon spricht.
  kind.on('exit', () => verstummt(l))
  kind.on('error', () => verstummt(l))
  return true
}

/** Lautstärke als Faktor: 1 ist, wie die Stimme von sich aus klingt. */
export function lautstaerke(e: SprachEinstellung): number {
  const n = Number(e.lautstaerke)
  return Number.isFinite(n) && n > 0 ? Math.min(150, Math.max(5, Math.round(n))) / 100 : 1
}

const heim = (p: string) => p.trim().replace(/^~(?=\/|$)/, os.homedir())

/** Piper ist gewählt, sobald die Stimme eine `.onnx`-Datei ist. Dann zählt nur Piper: fehlt etwas, bleibt das Deck still, statt mit fremder Stimme zu sprechen. */
function piperLage(e: SprachEinstellung): { gewollt: boolean; fehlt: string | null; programm?: string; stimme?: string; stimmen: string[] } {
  const roh = e.stimme?.trim() ?? ''
  if (!/\.onnx$/i.test(roh)) return { gewollt: false, fehlt: null, stimmen: [] }
  const stimme = heim(roh)
  let stimmen: string[] = []
  try { stimmen = fs.readdirSync(path.dirname(stimme)).filter((n) => n.endsWith('.onnx')).sort().map((n) => path.join(path.dirname(stimme), n)) } catch { /* Ordner fehlt */ }
  const programm = e.piper?.trim() ? (fs.existsSync(heim(e.piper)) ? heim(e.piper) : null) : finde('piper')
  const fehlt = !fs.existsSync(stimme) ? t('voice.stimmeFehlt', { pfad: roh })
    : !fs.existsSync(`${stimme}.json`) ? t('voice.stimmeOhneAngaben', { pfad: `${roh}.json` })
      : !programm ? (e.piper?.trim() ? t('voice.piperFehlt', { pfad: e.piper.trim() }) : t('voice.piperNichtGefunden'))
        : !abspieler() && !imFenster ? t('voice.abspielerFehlt') : null
  return { gewollt: true, fehlt, programm: programm ?? undefined, stimme, stimmen }
}

/** Spielt eine WAV-Datei ab: `afplay` unter macOS, sonst was da ist. */
function abspieler(): { datei: string; argumente: string[] } | null {
  for (const [name, argumente] of (process.platform === 'darwin' ? [['afplay', []]] : [['paplay', []], ['aplay', ['-q']], ['ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet']]]) as [string, string[]][]) {
    const datei = finde(name)
    if (datei) return { datei, argumente }
  }
  return null
}

const aussprachen = new Map<string, { zeit: number; ersetze: (text: string) => string }>()

/**
 * Aussprachetabelle einer Stimme: `<stimme ohne .onnx>.respellings.json` neben dem Modell, ein flaches
 * Objekt „Wort oder Wendung → wie es gesprochen werden soll“. Eine deutsche Stimme liest englische
 * Fachwörter sonst buchstabengetreu. Zeigt die Stimme als Verweis auf ein anderes Modell, gilt dessen Tabelle mit.
 */
export function aussprache(stimme: string): (text: string) => string {
  const kandidaten = [stimme]
  try { kandidaten.push(fs.realpathSync(stimme)) } catch { /* Verweis ins Leere */ }
  const datei = kandidaten.map((s) => s.replace(/\.onnx$/i, '.respellings.json')).find((f) => fs.existsSync(f))
  if (!datei) return (text) => text
  const zeit = fs.statSync(datei).mtimeMs
  const alt = aussprachen.get(datei)
  if (alt && alt.zeit === zeit) return alt.ersetze
  let tabelle: Record<string, unknown> = {}
  try { tabelle = JSON.parse(fs.readFileSync(datei, 'utf-8')) as Record<string, unknown> } catch { /* unlesbar: ohne Tabelle */ }
  const paare = Object.entries(tabelle).filter((p): p is [string, string] => typeof p[1] === 'string' && !!p[0].trim())
  const genau = new Map(paare)
  const klein = new Map(paare.map(([k, v]) => [k.toLowerCase(), v]))
  // Längste Wendung zuerst, damit „Pull Request“ vor „Pull“ greift; nur ganze Wörter.
  const muster = paare.length
    ? new RegExp(`(?<![\\p{L}\\p{N}])(${paare.map(([k]) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
    : null
  const ersetze = (text: string) => (muster ? text.replace(muster, (w) => genau.get(w) ?? klein.get(w.toLowerCase()) ?? w) : text)
  aussprachen.set(datei, { zeit, ersetze })
  return ersetze
}

function sprechenMitPiper(text: string, programm: string, stimme: string, laut = 1): boolean {
  if (!imFenster && !abspieler()) return false
  return erzeugenUndSpielen((wav, dir) => spawn(programm, ['-m', stimme, '-f', wav, ...(laut === 1 ? [] : ['--volume', laut.toFixed(2)])], { cwd: dir, stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, PATH: enhancedPath() } }), aussprache(stimme)(text) + '\n')
}

/** Liest das Deck gerade vor (oder bereitet die Stimme dafür vor)? */
export const liestVor = (): boolean => spricht !== null || Date.now() - zuletztLaut < NACHHALL_MS

export function schweigen(): void {
  reihe.length = 0
  if (spricht) zuletztLaut = Date.now()
  const l = spricht
  spricht = null
  l?.halt()
}

/** Kleingeschrieben, ohne Satzzeichen und doppelte Leerzeichen: so werden Äußerungen verglichen. */
const schlicht = (s: string) => s.toLowerCase().replace(/[.,!?;:…–—'"„“”‚‘’»«()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * Kurzbefehle ohne Rufwort, nach cipher-mux-electron (MIT). Sie gelten nur, wenn sie die ganze Äußerung sind:
 * „Den Knopf zum Löschen prüfen“ bleibt Text. Deutsche und englische Wörter gelten nebeneinander.
 * Anders als im Mux fehlen „weiter“, „ende“, „anfang“ und „okay“: so antwortet man einer Session.
 */
export const KURZ: Record<string, string[]> = {
  senden: ['senden', 'abschicken', 'absenden', 'bitte senden', 'bitte abschicken', 'bitte absenden', 'enter', 'send', 'submit'],
  abbrechen: ['löschen', 'leeren', 'alles weg', 'eingabe löschen', 'eingabe leeren', 'clear', 'clear input'],
  'neue-zeile': ['neue zeile', 'zeilenumbruch', 'new line', 'newline'],
  kopieren: ['kopieren', 'copy'],
  einfuegen: ['einfügen', 'einsetzen', 'paste'],
  hoch: ['hoch', 'rauf', 'nach oben', 'scroll hoch', 'scroll up'],
  runter: ['runter', 'nach unten', 'scroll runter', 'scroll down'],
  'ganz-hoch': ['ganz hoch', 'ganz nach oben', 'scroll to top'],
  'ganz-runter': ['ganz runter', 'ganz nach unten', 'scroll to bottom'],
  'session-vor': ['nächste session', 'next session'],
  'session-zurueck': ['vorige session', 'vorherige session', 'previous session'],
  'reiter-vor': ['nächster reiter', 'next tab'],
  'reiter-zurueck': ['voriger reiter', 'vorheriger reiter', 'previous tab'],
  'haft-an': ['session anheften', 'pin session'],
  'haft-aus': ['session lösen', 'unpin session'],
  'zuhoeren-aus': ['mikrofon aus', 'zuhören aus', 'microphone off', 'stop listening'],
}
/** Beenden das Vorlesen. Nur während vorgelesen wird: sonst ist „Stopp“ eine Antwort an die Session. */
const STILLE = ['stopp', 'stop', 'halt', 'still', 'ruhe', 'reicht', 'genug', 'danke reicht', 'okay danke', 'ok danke', 'aufhören', 'quiet', 'enough']

export function kurzBefehl(text: string): { aktion: string } | null {
  const s = schlicht(text)
  // Ohne Leerzeichen verglichen: Whisper schreibt „Session an Heften“ und „Neuezeile“.
  const eng = (x: string) => x.replace(/ /g, '')
  const aktion = Object.keys(KURZ).find((k) => KURZ[k].some((x) => eng(x) === eng(s)))
  return aktion ? { aktion } : null
}

export const istStille = (text: string): boolean => STILLE.includes(schlicht(text))

/** `rufwort`: mit „Deck“ gesprochen, also bewusst an das Deck gerichtet. */
export type Befehl = { aktion: string; name?: string; rufwort?: true }

/** Was eine Äußerung bedeutet: ein Befehl mit Rufwort, ein Kurzbefehl (sofern eingeschaltet) oder null für Diktat. */
export function befehlAus(text: string, e: SprachEinstellung): Befehl | null {
  const mit = deckBefehl(text)
  if (mit) return { ...mit, rufwort: true }
  return e.kurzbefehle === false ? null : kurzBefehl(text)
}

/**
 * Was ein beim Zuhören gesprochener Satz bedeutet. Las das Deck währenddessen vor, hat das Mikrofon die eigene
 * Stimme mitgehört: dann zählt nur ein Wort, das das Vorlesen beendet, alles andere fällt weg.
 */
export function satzDeuten(text: string, gestoert: boolean, e: SprachEinstellung): { text: string; befehl: Befehl | null } {
  if (gestoert) return { text: '', befehl: istStille(text) || deckBefehl(text)?.aktion === 'stille' ? { aktion: 'stille' } : null }
  return { text, befehl: befehlAus(text, e) }
}

/**
 * Sprachbefehl für das Deck (VO-06). Er beginnt mit „Deck“, damit ein diktierter Satz
 * nicht versehentlich etwas auslöst. Alles andere ist Diktat oder ein Kurzbefehl.
 */
export function deckBefehl(text: string): Befehl | null {
  // Whisper schreibt das Rufwort gelegentlich anders und setzt den Satz in Anführungszeichen.
  const m = /^[\s"„“»«']*(?:hey\s+)?(?:deck|dek|däck|dick)\b[\s,.:!]*(.*?)[\s"“”»«']*$/i.exec(text)
  if (!m) return null
  const t = m[1].toLowerCase().replace(/[.!?,]/g, ' ').replace(/\s+/g, ' ').trim()
  // Deutsche und englische Wörter gelten nebeneinander, gleich welche Sprache gewählt ist.
  const vor = /nächste|weiter|vor\b|next|forward/
  const zurueck = /vorige|vorherige|zurück|previous|back\b/
  const reiter = /reiter|artefakt|artifact|tab/
  const kurz = kurzBefehl(t)
  if (kurz) return kurz
  if (istStille(t)) return { aktion: 'stille' }
  if (/^(zuhören|hör zu|hands.?free|listen)( an| ein| on)?$/.test(t)) return { aktion: 'zuhoeren-an' }
  if (/^(hör auf( zuzuhören)?|zuhören aus|hands.?free off)$/.test(t)) return { aktion: 'zuhoeren-aus' }
  if (/^(anheften|pin)$/.test(t)) return { aktion: 'haft-an' }
  if (/^(lösen|loslösen|unpin)$/.test(t)) return { aktion: 'haft-aus' }
  if (/eingang|inbox/.test(t)) return { aktion: 'eingang' }
  if (/^(schick(e)? (das )?ab|los|send it|go)$/.test(t)) return { aktion: 'senden' }
  if (/^(abbrechen|verwerfen|lösch(e|en)? das|lösche|cancel|discard|clear that)$/.test(t)) return { aktion: 'abbrechen' }
  if (t.includes('session') && vor.test(t)) return { aktion: 'session-vor' }
  if (t.includes('session') && zurueck.test(t)) return { aktion: 'session-zurueck' }
  if (reiter.test(t) && vor.test(t)) return { aktion: 'reiter-vor' }
  if (reiter.test(t) && zurueck.test(t)) return { aktion: 'reiter-zurueck' }
  const session = /^(?:(?:wechsle? )?(?:zur )?session|switch to (?:the )?session|fokus(?: auf)?|focus(?: on)?) (.+)$/.exec(t)
  if (session) return { aktion: 'session', name: session[1].trim() }
  const projekt = /^(?:projekt|wechsle? zu(?:m projekt)?|öffne(?: das)? projekt|project|switch to(?: (?:the )?project)?|open(?: the)? project) (.+)$/.exec(t)
  if (projekt) return { aktion: 'projekt', name: projekt[1].trim() }
  return { aktion: 'unbekannt', name: t }
}

/**
 * BT-Fernbedienung (VO-02). Die Tasten liest ein eigenes kleines Programm, das unter macOS
 * die Rechte für Eingabeüberwachung braucht; es meldet je Druck eine JSON-Zeile mit `button`.
 * Das Deck ordnet der Taste eine Aktion zu. Fällt das Programm aus, startet es nach einer Pause neu.
 */
export class Fernbedienung extends EventEmitter {
  private kind: ChildProcess | null = null
  private neu: ReturnType<typeof setTimeout> | null = null
  private pfad = ''
  fehler: string | null = null

  start(pfad: string | undefined): void {
    this.stop()
    this.pfad = (pfad ?? '').trim()
    this.fehler = null
    if (!this.pfad) return
    if (!fs.existsSync(this.pfad)) { this.fehler = t('voice.fernFehlt', { pfad: this.pfad }); return }
    this.verbinden()
  }

  private verbinden(): void {
    const kind = spawn(this.pfad, ['--relay'], { stdio: ['ignore', 'pipe', 'ignore'] })
    this.kind = kind
    let puffer = ''
    kind.stdout!.on('data', (d: Buffer) => {
      puffer += d.toString('utf-8')
      let nl: number
      while ((nl = puffer.indexOf('\n')) >= 0) {
        const taste = tasteAusZeile(puffer.slice(0, nl))
        puffer = puffer.slice(nl + 1)
        if (taste) this.emit('taste', taste)
      }
    })
    kind.on('error', (e) => { this.fehler = t('voice.fernFehler', { text: e.message }) })
    kind.on('exit', () => {
      if (this.kind !== kind) return
      this.kind = null
      this.neu = setTimeout(() => { if (this.pfad) this.verbinden() }, 5000)
    })
  }

  stop(): void {
    if (this.neu) clearTimeout(this.neu)
    this.neu = null
    const k = this.kind
    this.kind = null
    this.pfad = ''
    try { k?.kill() } catch { /* schon weg */ }
  }
}

/** Eine Zeile des Tastenprogramms. Nur kurze, schlichte Namen gelten als Taste. */
export function tasteAusZeile(zeile: string): string | null {
  try {
    const m = JSON.parse(zeile) as { button?: unknown }
    return typeof m.button === 'string' && /^[a-z0-9_-]{1,24}$/i.test(m.button) ? m.button.toLowerCase() : null
  } catch { return null }
}
