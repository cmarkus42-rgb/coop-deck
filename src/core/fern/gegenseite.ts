/**
 * Was das Deck über SSH auf der Gegenseite tut (R-61): ein festes Skript für `/bin/sh`, das über stdin geht.
 * Auf der Gegenseite läuft damit immer genau der Befehl `/bin/sh -s`, gleich, welche Anmeldeshell der Mensch dort
 * hat (zsh, bash, fish): sie startet nur sh, das Skript liest sie nie. Eingesetzt werden nur geprüfte Werte in
 * einfachen Anführungszeichen (siehe `eingabe.ts`) und Zahlen.
 *
 * PATH-Falle: Ohne Anmeldeshell fehlen auf macOS oft `node` und `tmux` (Homebrew trägt sie in `.zprofile` ein),
 * und CLIs wie `claude` stehen oft erst über `.zshrc` oder `.bashrc` im PATH. Das Skript holt den PATH deshalb aus
 * einer interaktiven Anmeldeshell (`$SHELL -i -l -c env`, wie ein Terminal in tmux sie bekommt), sonst aus
 * `$SHELL -l -c env`, und arbeitet damit weiter; derselbe PATH erreicht auch einen Kern, den es startet.
 *
 * Das Deck dort finden, in dieser Reihenfolge:
 * 1. der Ort aus der Einstellung des Rechners (`deck`), wenn gesetzt: ein Ordner mit `dist/kern/coop-deck-kern.js`
 *    und `dist/cli/coop.js` (die App: `…/Coop Deck.app/Contents/Resources/app`, oder ein gebauter Quelltext);
 * 2. der Befehl `coop` im Zustandsordner (`<Zustand>/bin/coop`), den jeder Kern dort beim Start anlegt;
 * 3. die App an ihrem üblichen Ort (macOS: `/Applications`, `~/Applications`).
 * Das Deck lädt nichts nach und installiert nichts: fehlt etwas, sagt das Skript, was.
 *
 * Ausgabe: Zeilen `@coop<TAB>schlüssel<TAB>wert`. Andere Zeilen (Begrüßungen aus Profilen) zählen nicht.
 */
import { spawn } from 'child_process'
import { FASSUNG_MUSTER, shWort } from './eingabe'
import { PROTOKOLL_OHNE_NUMMER } from './protokoll'
import { signaturWert } from '../signatur'

export type Modus = 'pruefen' | 'zugang' | 'starten' | 'stoppen'

export interface SkriptWerte {
  modus: Modus
  /** Zustandsordner dort; leer: Vorgabe des Systems dort. */
  zustand?: string
  /** Ort des Decks dort; leer: suchen. */
  deck?: string
  /** tmux-Server des Kerns dort; leer: seine Vorgabe. */
  socket?: string
  /** Nur `stoppen`: PID des Kerns, den dieses Deck gestartet hat. */
  pid?: number
}

export const CLIS = ['claude', 'codex', 'opencode', 'pi']

export function skript(w: SkriptWerte): string {
  const pid = Number.isInteger(w.pid) && w.pid! > 0 ? String(w.pid) : '0'
  return `{
M=${shWort(w.modus)}
Z=${shWort(w.zustand ?? '')}
D=${shWort(w.deck ?? '')}
S=${shWort(w.socket ?? '')}
P=${pid}
aus() { printf '@coop\\t%s\\t%s\\n' "$1" "$2"; }
eine() { tr '\\n\\t\\r' '   '; }
aus system "$(uname -s 2>/dev/null)"
aus shell "\${SHELL:-}"
umgebung() { "\${SHELL:-/bin/sh}" "$@" -c 'echo __COOP_ENV__; env' 2>/dev/null | sed -n '/^__COOP_ENV__$/,$p'; }
E=$(umgebung -i -l)
case "$E" in *PATH=*) ;; *) E=$(umgebung -l) ;; esac
LP=$(printf '%s\\n' "$E" | sed -n 's/^PATH=//p' | head -n 1)
XD=$(printf '%s\\n' "$E" | sed -n 's/^XDG_DATA_HOME=//p' | head -n 1)
if [ -n "$LP" ]; then PATH=$LP; export PATH; aus pfad anmeldeshell; else aus pfad ohne; fi
if [ -z "$Z" ]; then
  case "$(uname -s 2>/dev/null)" in
    Darwin) Z="$HOME/Library/Application Support/coop-deck" ;;
    *) case "$XD" in /*) ;; *) XD="$HOME/.local/share" ;; esac; Z="$XD/coop-deck" ;;
  esac
fi
case "$Z" in "~/"*) Z="$HOME/\${Z#"~/"}" ;; esac
case "$D" in "~/"*) D="$HOME/\${D#"~/"}" ;; esac
COOP_DECK_HOME=$Z; export COOP_DECK_HOME
if [ -n "$S" ]; then COOP_DECK_SOCKET=$S; export COOP_DECK_SOCKET; fi
aus zustand "$Z"
for p in tmux node ${CLIS.join(' ')}; do aus programm "$p	$(command -v "$p" 2>/dev/null)"; done
if [ -r "$Z/rechner.json" ]; then aus rechner "$(eine < "$Z/rechner.json")"; fi
istdeck() { [ -n "$1" ] && [ -f "$1/dist/cli/coop.js" ] && [ -f "$1/dist/kern/coop-deck-kern.js" ]; }
DK=""; ART=""
if [ -n "$D" ]; then
  if istdeck "$D"; then DK=$D; ART=einstellung; else aus deckfehlt "$D"; fi
elif [ -x "$Z/bin/coop" ]; then ART=zustand
else
  for d in "/Applications/Coop Deck.app/Contents/Resources/app" "$HOME/Applications/Coop Deck.app/Contents/Resources/app"; do
    if istdeck "$d"; then DK=$d; ART=app; break; fi
  done
fi
coop() {
  if [ -n "$DK" ]; then
    if [ -x "$DK/../../MacOS/Coop Deck" ]; then ELECTRON_RUN_AS_NODE=1 "$DK/../../MacOS/Coop Deck" "$DK/dist/cli/coop.js" "$@"
    elif command -v node >/dev/null 2>&1; then node "$DK/dist/cli/coop.js" "$@"
    else return 126; fi
  elif [ -n "$ART" ]; then "$Z/bin/coop" "$@"
  else return 127; fi
}
if [ -n "$ART" ]; then aus deck "$ART	\${DK:-$Z/bin/coop}"; fi
# Der Befehl im Zustandsordner zeigt auf das Deck, das dort zuletzt einen Kern gestartet hat: welches, sagt seine Zeile.
if [ "$ART" = zustand ]; then aus deckziel "$(sed -n 's/.*"\\([^"]*\\)\\/dist\\/cli\\/coop\\.js".*/\\1/p' "$Z/bin/coop" 2>/dev/null | head -n 1)"; fi
lebt() {
  [ -n "$1" ] && [ "$1" -gt 0 ] 2>/dev/null && kill -0 "$1" 2>/dev/null || return 1
  { ps -p "$1" -o command= 2>/dev/null || tr '\\000' ' ' < "/proc/$1/cmdline" 2>/dev/null; } | grep -q coop-deck-kern
}
zpid() { [ -r "$Z/oberflaeche-zugang.json" ] && eine < "$Z/oberflaeche-zugang.json" | sed -n 's/.*"pid":\\([0-9][0-9]*\\).*/\\1/p'; }
ZP=$(zpid)
if lebt "$ZP"; then
  aus kern "laeuft	$ZP"
  aus kernfassung "$(eine < "$Z/oberflaeche-zugang.json" | sed -n 's/.*"fassung":"\\([^"]*\\)".*/\\1/p')"
  aus kernort "$(eine < "$Z/oberflaeche-zugang.json" | sed -n 's/.*"ort":"\\([^"]*\\)".*/\\1/p')"
  aus kernprotokoll "$(eine < "$Z/oberflaeche-zugang.json" | sed -n 's/.*"protokoll":\\([0-9][0-9]*\\).*/\\1/p')"
  # Art der Signatur (R-95); ein Kern davor schreibt sie nicht, die Zeile bleibt dann leer.
  aus kernsignatur "$(eine < "$Z/oberflaeche-zugang.json" | sed -n 's/.*"signatur":"\\([a-z]*\\)".*/\\1/p')"
else
  aus kern steht
fi
if [ -n "$ART" ]; then
  # Ein Deck älter als R-61 kennt \`kern fassung\` nicht und reicht es an seinen Kern weiter; der legte das
  # Arbeitsverzeichnis als Projekt an. Ein Projektpfad, den es nicht gibt, lässt ihn ablehnen, ohne etwas anzulegen.
  # Zweite Zeile ab R-75: die Nummer des Fernprotokolls. Ein älteres Deck schreibt nur die Fassung, und ein älteres Deck
  # hier liest nur die erste Zeile.
  F=$(COOP_PROJEKT=/nonexistent/coop-deck-fassung; export COOP_PROJEKT; unset COOP_SITZUNG COOP_PROJEKT_ID; cd / && coop kern fassung 2>/dev/null | head -n 2)
  aus fassung "$(printf '%s\\n' "$F" | sed -n 1p)"
  aus protokoll "$(printf '%s\\n' "$F" | sed -n 2p)"
fi
case "$M" in
  starten)
    if ! lebt "$ZP"; then
      if [ -z "$ART" ]; then aus startfehler ohnedeck
      elif coop kern start >/dev/null 2>&1; then ZP=$(zpid); aus gestartet "$ZP"
      else aus startfehler "$?"; fi
    fi ;;
  stoppen)
    if [ "$P" -gt 0 ] && [ "$ZP" = "$P" ] && lebt "$P"; then
      kill -TERM "$P" 2>/dev/null
      i=0; while [ $i -lt 150 ] && lebt "$P"; do sleep 0.1 2>/dev/null || sleep 1; i=$((i + 1)); done
      if lebt "$P"; then aus gestoppt nein; else aus gestoppt ja; fi
    else aus gestoppt fremd; fi ;;
esac
if [ "$M" = zugang ] || [ "$M" = starten ]; then
  ZP=$(zpid)
  if lebt "$ZP"; then
    if [ -r "$Z/rechner.json" ]; then aus rechner "$(eine < "$Z/rechner.json")"; fi
    # Nur der Zugang für andere Rechner, mit dem Fernschlüssel; der Schlüssel der Oberfläche bleibt dort (R-62).
    if [ -r "$Z/fern-zugang.json" ]; then aus zugang "$(eine < "$Z/fern-zugang.json")"; fi
  fi
fi
aus ende ja
} </dev/null
`
}

export interface Antwort {
  /** Exit-Code von ssh; 255 heißt: ssh selbst ist gescheitert. */
  code: number
  /** Schlüssel und Werte aus den Zeilen `@coop`; ein Schlüssel kann mehrfach vorkommen. */
  werte: [string, string][]
  /** Die letzte Zeile von stderr, für die Einordnung des Fehlers. Nie stdout: dort kann der Schlüssel stehen. */
  fehler: string
}

/** Der Befehl für ssh. `COOP_DECK_SSH` ersetzt ihn (Tests stellen damit eine Gegenseite nach). */
export function sshBefehl(): string {
  return process.env.COOP_DECK_SSH || 'ssh'
}

/**
 * Schalter für jeden Aufruf: keine Passwortfrage, kein eigener Hintergrundprozess (ControlMaster), der das Deck
 * überlebte, kein Terminal. Die Gegenstelle prüft ssh selbst über `known_hosts`.
 */
export const SSH_GRUND = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'ServerAliveInterval=10', '-o', 'ServerAliveCountMax=3', '-T']

export function abfrageArgumente(ziel: string): string[] {
  // Weiterleitungen aus der eigenen ssh-Konfiguration stören eine kurze Abfrage nur.
  return [...SSH_GRUND, '-o', 'ClearAllForwardings=yes', '--', ziel, '/bin/sh -s']
}

export function abfragen(ziel: string, w: SkriptWerte, ms = 45000): Promise<Antwort> {
  return new Promise((fertig) => {
    let aus = ''
    let err = ''
    let kind: ReturnType<typeof spawn>
    try {
      kind = spawn(sshBefehl(), abfrageArgumente(ziel), { stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (e) {
      return fertig({ code: 255, werte: [], fehler: (e as Error).message })
    }
    const uhr = setTimeout(() => { err += '\ncoop: timeout'; kind.kill('SIGKILL') }, ms)
    kind.stdout!.on('data', (d: Buffer) => { aus += d.toString('utf-8'); if (aus.length > 1e6) kind.kill('SIGKILL') })
    kind.stderr!.on('data', (d: Buffer) => { err = (err + d.toString('utf-8')).slice(-4000) })
    kind.on('error', (e) => { err += `\n${e.message}` })
    kind.on('close', (code) => {
      clearTimeout(uhr)
      const werte: [string, string][] = []
      for (const z of aus.split('\n')) {
        const m = /^@coop\t([a-z]+)\t(.*)$/.exec(z.replace(/\r$/, ''))
        if (m) werte.push([m[1], m[2]])
      }
      const letzte = err.split('\n').map((s) => s.trim()).filter(Boolean)
      fertig({ code: code ?? 255, werte, fehler: letzte.slice(-3).join(' · ') })
    })
    kind.stdin!.on('error', () => undefined)
    kind.stdin!.end(skript(w))
  })
}

export type SshFehler = 'anmeldung' | 'hostschluessel' | 'nichtErreichbar' | 'programm'

/** Ordnet ein Scheitern von ssh ein. */
export function sshFehler(a: Antwort): SshFehler | null {
  if (a.werte.some(([k]) => k === 'ende')) return null
  if (/ENOENT|spawn .* not found/i.test(a.fehler)) return 'programm'
  if (/Permission denied|Too many authentication failures|password|passphrase/i.test(a.fehler)) return 'anmeldung'
  if (/Host key verification failed|IDENTIFICATION HAS CHANGED|host key .* (unknown|not known)|No .* host key is known/i.test(a.fehler)) return 'hostschluessel'
  return 'nichtErreichbar'
}

/** Liest die Antwort des Skripts. Unlesbares fällt weg, statt zu raten. */
export function lesen(a: Antwort) {
  const eins = (k: string) => a.werte.find(([x]) => x === k)?.[1]
  const json = (k: string): Record<string, unknown> | null => {
    const roh = [...a.werte].reverse().find(([x]) => x === k)?.[1]
    if (!roh) return null
    try { const o = JSON.parse(roh); return o && typeof o === 'object' ? o as Record<string, unknown> : null } catch { return null }
  }
  const programme: Record<string, string> = {}
  for (const [k, v] of a.werte) {
    if (k !== 'programm') continue
    const [name, ort] = v.split('\t')
    if (name && ort) programme[name] = ort
  }
  const kern = eins('kern')?.split('\t') ?? []
  const deck = eins('deck')?.split('\t')
  const rechner = json('rechner')
  const z = json('zugang')
  // Was nicht wie eine Fassung aussieht (Fehlertext eines älteren Decks), gilt als keine.
  const fassung = (v: string | undefined) => { const f = (v ?? '').trim(); return FASSUNG_MUSTER.test(f) ? f : '' }
  const zahl = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : undefined)
  const protokoll = (v: unknown, f: string | undefined): number | undefined => {
    const n = typeof v === 'number' ? v : /^[0-9]{1,6}$/.test(String(v ?? '').trim()) ? Number(String(v).trim()) : undefined
    return zahl(n) ?? (fassung(f) ? PROTOKOLL_OHNE_NUMMER : undefined)
  }
  return {
    vollstaendig: a.werte.some(([k]) => k === 'ende'),
    system: eins('system') ?? '',
    shell: eins('shell') ?? '',
    pfadAusAnmeldeshell: eins('pfad') === 'anmeldeshell',
    zustand: eins('zustand') ?? '',
    programme,
    deck: deck ? { art: deck[0], ort: deck[1] ?? '' } : null,
    deckFehlt: eins('deckfehlt'),
    /** Bei `zustand`: das Deck, auf das der Befehl dort zeigt. */
    deckZiel: eins('deckziel') || undefined,
    /** Ordner des Decks, aus dem der laufende Kern dort stammt (ab R-62 in seinem Zugang). */
    kernOrt: eins('kernort') || undefined,
    fassung: fassung(eins('fassung')),
    kernLaeuft: kern[0] === 'laeuft',
    kernPid: zahl(Number(kern[1])),
    kernFassung: fassung(eins('kernfassung')),
    /** Nummer des Fernprotokolls (R-75) des Decks dort und des laufenden Kerns; ohne Nummer mit Fassung: der Stand davor. */
    protokoll: protokoll(eins('protokoll'), eins('fassung')),
    kernProtokoll: protokoll(eins('kernprotokoll'), eins('kernfassung')),
    /** Wie die App des laufenden Kerns dort signiert ist (R-95). Fremder Inhalt: nur bekannte Werte, sonst `unbekannt`. */
    kernSignatur: signaturWert(eins('kernsignatur')),
    kennung: typeof rechner?.kennung === 'string' ? rechner.kennung : undefined,
    rechnerName: typeof rechner?.name === 'string' ? rechner.name : undefined,
    gestartet: zahl(Number(eins('gestartet'))),
    startfehler: eins('startfehler'),
    gestoppt: eins('gestoppt') as 'ja' | 'nein' | 'fremd' | undefined,
    // Was dort steht, geht in Kopfzeilen und Befehlszeilen hier: nur ein Port und ein Schlüssel aus Hex-Zeichen.
    zugang: z && zahl(z.pid) && zahl(z.port) && (z.port as number) < 65536 && typeof z.schluessel === 'string' && /^[a-f0-9]{32,128}$/.test(z.schluessel)
      ? { pid: z.pid as number, port: z.port as number, schluessel: z.schluessel as string, fassung: fassung(String(z.fassung ?? '')), protokoll: protokoll(z.protokoll, String(z.fassung ?? '')) }
      : null,
  }
}

export type Gelesen = ReturnType<typeof lesen>
