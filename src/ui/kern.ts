/**
 * Verbindung der Oberfläche zum Kern (R-58): ein WebSocket auf dem Server des Kerns trägt Aufrufe,
 * Ereignisse und den Terminalstrom. Reißt er ab, verbindet sie sich von selbst neu und meldet
 * `kern-verbunden` mit `wieder = true`; die Terminals holen sich dann ihren Bildschirm neu aus tmux.
 *
 * Ohne DOM und ohne Electron, damit Tests sie in Node gegen den echten Server laufen lassen.
 */
import { PROTOKOLL, dekodieren, kodieren, type Meldung } from '../core/kanal-format'
import { t } from '../texte'

export interface Zugang { adresse: string; schluessel: string }
export type Hoerer = (name: string, ...args: any[]) => void

interface Zeiten {
  /** So oft fragt die Oberfläche, ob der Kern noch antwortet. */
  pulsMs: number
  /** So lange Stille gilt als Abriss, auch wenn der Socket noch offen scheint (Schlaf, getrennter Tunnel). */
  stilleMs: number
  /** So lange wartet ein Aufruf auf die Verbindung, bevor er scheitert. */
  warteMs: number
  /** Längste Pause zwischen zwei Versuchen, neu zu verbinden. */
  maxPauseMs: number
}

const VORGABE: Zeiten = { pulsMs: 5000, stilleMs: 20000, warteMs: 15000, maxPauseMs: 3000 }

export class KernVerbindung {
  private ws: WebSocket | null = null
  private nr = 0
  private offen = new Map<number, { ja: (v: unknown) => void; nein: (e: Error) => void }>()
  private warten: (() => void)[] = []
  private hoerer: Hoerer[] = []
  private versuche = 0
  private zuletzt = 0
  private puls: ReturnType<typeof setInterval> | null = null
  private neu: ReturnType<typeof setTimeout> | null = null
  private aus = false
  /** So oft war die Verbindung schon offen; ab dem zweiten Mal ist es ein Wiederverbinden. */
  private mal = 0
  private zeiten: Zeiten
  verbunden = false

  constructor(private zugang: () => Promise<Zugang | null>, zeiten: Partial<Zeiten> = {}, private Ws: typeof WebSocket = WebSocket) {
    this.zeiten = { ...VORGABE, ...zeiten }
  }

  start(): void {
    this.aus = false
    this.puls ??= setInterval(() => this.pulsen(), this.zeiten.pulsMs)
    void this.verbinden()
  }

  stop(): void {
    this.aus = true
    if (this.puls) clearInterval(this.puls)
    if (this.neu) clearTimeout(this.neu)
    this.puls = null
    const ws = this.ws
    if (ws) { this.abgerissen(ws); ws.close() }
  }

  bei(fn: Hoerer): void {
    this.hoerer.push(fn)
  }

  private antworter: ((ruf: string, args: unknown[]) => unknown) | null = null

  /** Nur die Hülle des Fensters (R-59): beantwortet Fragen des Kerns nach Fensterfähigkeiten. */
  beantworten(fn: (ruf: string, args: unknown[]) => unknown): void {
    this.antworter = fn
  }

  private async frage(ws: WebSocket, nr: number, ruf: string, args: unknown[]): Promise<void> {
    let m: { antwortAuf: number; wert?: unknown; fehler?: string }
    try {
      if (!this.antworter) throw new Error(t('fehler.methodeUnbekannt', { name: ruf }))
      m = { antwortAuf: nr, wert: await this.antworter(ruf, Array.isArray(args) ? args : []) }
    } catch (e) {
      m = { antwortAuf: nr, fehler: (e as Error)?.message ?? String(e) }
    }
    try { ws.send(kodieren(m)) } catch { /* abgerissen: der Kern verwirft die Frage selbst */ }
  }

  /** Aufruf mit Antwort. Ist der Kern gerade nicht erreichbar, wartet er eine Weile auf die Verbindung. */
  async ruf<T>(name: string, ...args: unknown[]): Promise<T> {
    if (!this.verbunden) await this.bereit()
    const nr = ++this.nr
    return new Promise<T>((ja, nein) => {
      this.offen.set(nr, { ja: ja as (v: unknown) => void, nein })
      try { this.ws!.send(kodieren({ nr, ruf: name, args })) } catch (e) { this.offen.delete(nr); nein(e as Error) }
    })
  }

  /** Ohne Antwort und ohne Warten: Tasten, Größe, Ton. Ohne Verbindung geht es verloren; der Bildschirm kommt danach neu aus tmux. */
  senden(name: string, ...args: unknown[]): void {
    if (!this.verbunden || !this.ws) return
    try { this.ws.send(kodieren({ ruf: name, args })) } catch { /* abgerissen: onclose räumt auf */ }
  }

  private melde(name: string, ...args: unknown[]): void {
    for (const h of this.hoerer) {
      try { h(name, ...args) } catch (e) { console.error(e) }
    }
  }

  private bereit(): Promise<void> {
    return new Promise((ja, nein) => {
      const f = () => { clearTimeout(z); ja() }
      const z = setTimeout(() => { this.warten = this.warten.filter((x) => x !== f); nein(new Error(t('ui.kernGetrennt'))) }, this.zeiten.warteMs)
      this.warten.push(f)
    })
  }

  private async verbinden(): Promise<void> {
    if (this.aus || this.ws) return
    let z: Zugang | null = null
    try { z = await this.zugang() } catch { z = null }
    if (this.aus) return
    if (!z) return this.spaeter()
    let ws: WebSocket
    try { ws = new this.Ws(z.adresse, [PROTOKOLL, `s.${z.schluessel}`]) } catch { return this.spaeter() }
    this.ws = ws
    // Bleibt der Aufbau hängen (Tunnel ohne Gegenstelle), gilt auch das als Abriss.
    const zeit = setTimeout(() => { if (this.ws === ws && !this.verbunden) { this.abgerissen(ws); try { ws.close() } catch { /* schon zu */ } } }, this.zeiten.stilleMs)
    ws.onopen = () => {
      clearTimeout(zeit)
      if (this.ws !== ws) return
      this.verbunden = true
      this.versuche = 0
      this.zuletzt = Date.now()
      const wieder = this.mal++ > 0
      for (const f of this.warten.splice(0)) f()
      this.melde('kern-verbunden', wieder)
    }
    ws.onmessage = (e: MessageEvent) => {
      if (this.ws !== ws) return
      this.zuletzt = Date.now()
      this.empfangen(String(e.data))
    }
    ws.onclose = () => { clearTimeout(zeit); this.abgerissen(ws) }
    ws.onerror = () => undefined
  }

  /** Räumt eine Verbindung ab, sobald sie als tot gilt; ein später eintreffendes `close` ändert nichts mehr. */
  private abgerissen(ws: WebSocket): void {
    if (this.ws !== ws) return
    this.ws = null
    const war = this.verbunden
    this.verbunden = false
    const fehler = new Error(t('ui.kernGetrennt'))
    for (const p of this.offen.values()) p.nein(fehler)
    this.offen.clear()
    if (war) this.melde('kern-getrennt')
    this.spaeter()
  }

  private spaeter(): void {
    if (this.aus || this.neu) return
    const ms = Math.min(this.zeiten.maxPauseMs, 100 * 2 ** this.versuche++)
    this.neu = setTimeout(() => { this.neu = null; void this.verbinden() }, ms)
  }

  private pulsen(): void {
    const ws = this.ws
    if (!ws || !this.verbunden) return
    if (Date.now() - this.zuletzt > this.zeiten.stilleMs) {
      this.abgerissen(ws)
      try { ws.close() } catch { /* schon zu */ }
      return
    }
    try { ws.send(kodieren({ nr: 0, ruf: 'puls', args: [] })) } catch { /* onclose folgt */ }
  }

  private empfangen(text: string): void {
    let m: Meldung
    try { m = dekodieren<Meldung>(text) } catch { return }
    if ('ereignis' in m) return this.melde(m.ereignis, ...(m.args ?? []))
    if ('frage' in m) { if (this.ws) void this.frage(this.ws, m.frage, m.ruf, m.args); return }
    const p = this.offen.get(m.nr)
    if (!p) return
    this.offen.delete(m.nr)
    if (m.fehler !== undefined) p.nein(new Error(m.fehler))
    else p.ja(m.wert)
  }
}
