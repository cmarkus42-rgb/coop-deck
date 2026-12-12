/** Sammelt den Ton des Mikrofons zu Stücken von 96 ms (1536 Werte bei 16 kHz) für die Spracherkennung (src/core/zuhoeren.ts). */
class Stuecke extends AudioWorkletProcessor {
  constructor() {
    super()
    this.stueck = new Float32Array(1536)
    this.voll = 0
  }

  process(eingaenge) {
    const ton = eingaenge[0]?.[0]
    if (!ton) return true
    for (let i = 0; i < ton.length; i++) {
      this.stueck[this.voll++] = ton[i]
      if (this.voll < this.stueck.length) continue
      this.port.postMessage(this.stueck, [this.stueck.buffer])
      this.stueck = new Float32Array(1536)
      this.voll = 0
    }
    return true
  }
}
registerProcessor('stuecke', Stuecke)
