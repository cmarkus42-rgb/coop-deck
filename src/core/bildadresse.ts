/**
 * Zeigt eine Adresse auf das Deck selbst (R-96)? Für `coop bild` und das Bild nach „erledigt“: Eine Adresse, die eine
 * Session nennt, darf nicht auf den Server des Decks zeigen. Das Fenster rendert sonst womöglich mit den Rechten der
 * Seiten (Cookie `coop_t`), und die Session sähe im Bild, was ihr Token nicht öffnet: Dateibrowser, Daten und
 * Rückmeldungen jedes Projekts im Deck.
 *
 * Geprüft wird nach dem Zerlegen mit `URL`, wie Chromium es tut: `127.1`, `2130706433`, `0x7f000001`, `127.0.0.1.`,
 * `0`, `0.0.0.0`, `[::1]`, `[::ffff:127.0.0.1]`, `localhost` und jeder Name unter `.localhost` (auch die Seiten anderer
 * Rechner, `<name>.fern.localhost`) zählen als dieser Rechner; der Port muss der des Decks sein, ausdrücklich oder als
 * Vorgabe des Schemas. Andere Schemata (`file:`, `data:`, `javascript:`, `chrome:`, `about:`) zeigen nie aufs Deck; ob
 * sie überhaupt laden, entscheiden Befehl und Hülle. Namen, die erst über DNS auf 127.0.0.1 führen, sieht diese Prüfung
 * nicht: die Hülle lädt sie gar nicht (nur `127.0.0.1` und `localhost`) und ohne Cookie (`bild` in `src/shell/main.ts`).
 */
import net from 'net'

const SCHLEIFE = new net.BlockList()
SCHLEIFE.addSubnet('127.0.0.0', 8, 'ipv4')
SCHLEIFE.addSubnet('0.0.0.0', 8, 'ipv4')
SCHLEIFE.addAddress('::1', 'ipv6')
SCHLEIFE.addAddress('::', 'ipv6')
SCHLEIFE.addSubnet('::ffff:127.0.0.0', 104, 'ipv6')
SCHLEIFE.addSubnet('::ffff:0.0.0.0', 104, 'ipv6')

const VORGABE: Record<string, string> = { 'http:': '80', 'ws:': '80', 'https:': '443', 'wss:': '443' }

export function zeigtAufsDeck(adr: string, port: number | null): boolean {
  // Ohne bekannten Port lässt sich nichts ausschließen: dann gilt jede Adresse auf diesen Rechner als das Deck.
  let u: URL
  try { u = new URL(adr) } catch { return false }
  const vorgabe = VORGABE[u.protocol]
  if (!vorgabe) return false
  const host = u.hostname.toLowerCase().replace(/\.+$/, '')
  const ip = host.startsWith('[') ? host.slice(1, -1) : host
  const art = net.isIP(ip)
  const hier = host === 'localhost' || host.endsWith('.localhost') || (!!art && SCHLEIFE.check(ip, art === 6 ? 'ipv6' : 'ipv4'))
  if (!hier) return false
  return !port || (u.port || vorgabe) === String(port)
}
