/**
 * WebSocket nach RFC 6455, nur so viel, wie der Kanal der Oberfläche braucht (R-58): Handschlag,
 * Text- und Binärrahmen, Fortsetzungen, Ping, Pong, Schließen. Keine Erweiterungen (kein
 * permessage-deflate), keine eigene Abhängigkeit.
 *
 * Eine Nachricht wird erst dekodiert, wenn sie ganz da ist: Rahmen- und Lesegrenzen fallen nicht
 * auf Zeichengrenzen, ein UTF-8-Zeichen darf über beide reichen.
 */
import crypto from 'crypto'
import { EventEmitter } from 'events'
import type http from 'http'
import type { Duplex } from 'stream'

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
/** Größte Nachricht, die angenommen wird. Eine lange Diktataufnahme braucht einige MB. */
export const MAX_NACHRICHT = 64 * 1024 * 1024
/** So oft prüft der Kern, ob die Gegenstelle noch antwortet; zweimal keine Antwort trennt. */
const PULS_MS = 15000
/** Staut sich so viel ungesendete Ausgabe, ist die Gegenstelle zu langsam: trennen, sie holt sich danach einen Schnappschuss. */
const MAX_STAU = 32 * 1024 * 1024

export const OP = { weiter: 0x0, text: 0x1, binaer: 0x2, zu: 0x8, ping: 0x9, pong: 0xa } as const

export function annahme(schluessel: string): string {
  return crypto.createHash('sha1').update(schluessel + GUID).digest('base64')
}

/** Ein ganzer Rahmen. Clients maskieren (Pflicht nach RFC 6455), der Server nicht. */
export function rahmen(op: number, nutz: Buffer, maskieren = false): Buffer {
  const n = nutz.length
  const laenge = n < 126 ? 2 : n < 65536 ? 4 : 10
  const kopf = Buffer.alloc(laenge + (maskieren ? 4 : 0))
  kopf[0] = 0x80 | op
  if (n < 126) kopf[1] = n
  else if (n < 65536) { kopf[1] = 126; kopf.writeUInt16BE(n, 2) }
  else { kopf[1] = 127; kopf.writeBigUInt64BE(BigInt(n), 2) }
  if (!maskieren) return Buffer.concat([kopf, nutz])
  kopf[1] |= 0x80
  const maske = crypto.randomBytes(4)
  maske.copy(kopf, laenge)
  const aus = Buffer.from(nutz)
  for (let i = 0; i < aus.length; i++) aus[i] ^= maske[i & 3]
  return Buffer.concat([kopf, aus])
}

export interface Rahmen { fin: boolean; op: number; nutz: Buffer }

/** Zerlegt einen Bytestrom in Rahmen. Ein Rahmen gilt erst, wenn er ganz da ist; der Rest wartet auf das nächste Stück. */
export class RahmenLeser {
  private puffer: Buffer = Buffer.alloc(0)
  /** `maskiert`: was die Gegenstelle schicken muss (vom Client maskiert, vom Server nicht). */
  constructor(private maskiert: boolean) {}

  lesen(stueck: Buffer): Rahmen[] {
    this.puffer = this.puffer.length ? Buffer.concat([this.puffer, stueck]) : stueck
    const aus: Rahmen[] = []
    for (;;) {
      const b = this.puffer
      if (b.length < 2) break
      const fin = (b[0] & 0x80) !== 0
      if (b[0] & 0x70) throw new Error('Rahmen mit Erweiterungsbits')
      const op = b[0] & 0x0f
      const maske = (b[1] & 0x80) !== 0
      if (maske !== this.maskiert) throw new Error(maske ? 'maskierter Rahmen vom Server' : 'unmaskierter Rahmen vom Client')
      let n = b[1] & 0x7f
      let pos = 2
      if (n === 126) { if (b.length < 4) break; n = b.readUInt16BE(2); pos = 4 }
      else if (n === 127) {
        if (b.length < 10) break
        const gross = b.readBigUInt64BE(2)
        if (gross > BigInt(MAX_NACHRICHT)) throw new Error('Rahmen zu groß')
        n = Number(gross); pos = 10
      }
      if (n > MAX_NACHRICHT) throw new Error('Rahmen zu groß')
      const m = maske ? b.subarray(pos, pos + 4) : null
      if (m) pos += 4
      if (b.length < pos + n) break
      const nutz = Buffer.from(b.subarray(pos, pos + n))
      if (m) for (let i = 0; i < nutz.length; i++) nutz[i] ^= m[i & 3]
      aus.push({ fin, op, nutz })
      this.puffer = b.subarray(pos + n)
    }
    return aus
  }
}

/**
 * Eine angenommene Verbindung. Ereignisse: `nachricht` (Text, ganz und dekodiert), `zu`, `frei` (Stau abgeflossen).
 * Binäre Nachrichten braucht der Kanal nicht; sie werden verworfen.
 *
 * Mit `client` spricht sie die andere Seite (R-61: der Kern zum Kern eines anderen Rechners durch einen Tunnel):
 * sie maskiert, was sie sendet, und erwartet unmaskierte Rahmen.
 */
export class WsVerbindung extends EventEmitter {
  private leser: RahmenLeser
  private teile: Buffer[] = []
  private teilGroesse = 0
  private teilOp = -1
  private geschlossen = false
  private antwortet = true
  private puls: ReturnType<typeof setInterval>

  constructor(private socket: Duplex, kopf: Buffer = Buffer.alloc(0), private client = false) {
    super()
    this.leser = new RahmenLeser(!client)
    ;(socket as { setNoDelay?: (an: boolean) => void }).setNoDelay?.(true)
    socket.on('data', (d: Buffer) => this.lesen(d))
    socket.on('close', () => this.ende())
    // Die Gegenseite hat ihre Richtung geschlossen (Prozess beendet, Tunnel zu): ganz trennen, statt auf den Puls zu warten.
    socket.on('end', () => this.trennen())
    socket.on('error', () => this.ende())
    // Abgeflossen, was sich gestaut hatte (R-62: der Kanal schickt danach verworfene Bildschirme neu).
    socket.on('drain', () => this.emit('frei'))
    this.puls = setInterval(() => {
      if (!this.antwortet) return this.trennen()
      this.antwortet = false
      this.roh(OP.ping, Buffer.alloc(0))
    }, PULS_MS)
    this.puls.unref?.()
    if (kopf.length) this.lesen(kopf)
  }

  get offen(): boolean {
    return !this.geschlossen
  }

  /** Bytes, die noch nicht hinaus sind. */
  get stau(): number {
    return this.socket.writableLength
  }

  senden(text: string): void {
    if (this.geschlossen) return
    if (this.socket.writableLength > MAX_STAU) return this.trennen()
    this.roh(OP.text, Buffer.from(text, 'utf-8'))
  }

  /** Ordentlich schließen: Schließrahmen, dann Ende. */
  schliessen(code = 1000): void {
    if (this.geschlossen) return
    const b = Buffer.alloc(2)
    b.writeUInt16BE(code)
    this.roh(OP.zu, b)
    this.socket.end()
    this.ende()
  }

  /** Sofort trennen, ohne Abschied (etwa wenn die Gegenstelle nicht mehr antwortet). */
  trennen(): void {
    this.socket.destroy()
    this.ende()
  }

  private roh(op: number, nutz: Buffer): void {
    if (!this.socket.writable) return
    this.socket.write(rahmen(op, nutz, this.client))
  }

  private ende(): void {
    if (this.geschlossen) return
    this.geschlossen = true
    clearInterval(this.puls)
    this.emit('zu')
  }

  private lesen(d: Buffer): void {
    if (this.geschlossen) return
    this.antwortet = true
    let rahmen: Rahmen[]
    try { rahmen = this.leser.lesen(d) } catch { return this.schliessen(1002) }
    for (const r of rahmen) {
      if (this.geschlossen) return
      if (r.op === OP.ping) { this.roh(OP.pong, r.nutz); continue }
      if (r.op === OP.pong) continue
      if (r.op === OP.zu) { this.schliessen(); return }
      if (r.op === OP.text || r.op === OP.binaer) {
        if (this.teilOp !== -1) return this.schliessen(1002)
        this.teilOp = r.op
        this.teile = []
        this.teilGroesse = 0
      } else if (r.op !== OP.weiter || this.teilOp === -1) return this.schliessen(1002)
      this.teile.push(r.nutz)
      this.teilGroesse += r.nutz.length
      if (this.teilGroesse > MAX_NACHRICHT) return this.schliessen(1009)
      if (!r.fin) continue
      const op = this.teilOp
      const ganz = Buffer.concat(this.teile)
      this.teilOp = -1
      this.teile = []
      this.teilGroesse = 0
      if (op === OP.text) this.emit('nachricht', ganz.toString('utf-8'))
    }
  }
}

/** Lehnt ein Upgrade ab, bevor es eine Verbindung wird. */
export function ablehnen(socket: Duplex, code: 400 | 403 | 404): void {
  const text = code === 403 ? 'Forbidden' : code === 404 ? 'Not Found' : 'Bad Request'
  socket.end(`HTTP/1.1 ${code} ${text}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`)
  socket.destroy()
}

/** Nimmt ein geprüftes Upgrade an. `protokoll` ist das Unterprotokoll, das der Server bestätigt. */
export function annehmen(req: http.IncomingMessage, socket: Duplex, kopf: Buffer, protokoll: string): WsVerbindung | null {
  const key = String(req.headers['sec-websocket-key'] ?? '')
  if (req.method !== 'GET' || String(req.headers.upgrade ?? '').toLowerCase() !== 'websocket' || req.headers['sec-websocket-version'] !== '13' || !/^[A-Za-z0-9+/]{22}==$/.test(key)) {
    ablehnen(socket, 400)
    return null
  }
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${annahme(key)}\r\nsec-websocket-protocol: ${protokoll}\r\n\r\n`)
  return new WsVerbindung(socket, kopf)
}
