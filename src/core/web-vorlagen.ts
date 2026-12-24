/**
 * Web-Sessions (R-100, V13): die Web-App eines Agenten steht links statt eines Terminals. Der Agent läuft beim Anbieter;
 * an die Projekte kommt er über einen MCP-Server, den der Mensch dort als Connector einträgt (etwa den
 * Mammouth-Connector). Das Deck tippt nichts in die Seite (V10): Briefing und Aufträge holt sich der Agent über den
 * Connector (`coop _web`, `coop _abholen`).
 *
 * Nur Belegtes (V8): eine Vorlage je App, die im Deck ausprobiert ist.
 */
export interface WebVorlage {
  id: string
  name: string
  /** Startadresse der App. */
  adresse: string
  /**
   * Anbieter der Anmeldung: ein Popup zu diesen Rechnern öffnet ein echtes Fenster in derselben Partition, weil die
   * Anmeldung über `window.opener` zur App zurückkehrt. Jedes andere Popup wird ein Reiter rechts, wie sonst.
   */
  anmeldung: string[]
}

export const WEB_VORLAGEN: Record<string, WebVorlage> = {
  // Gemessen am 20.12.2026: Google und Apple öffnen ein Popup (`popup=1`), das zu mammouth.ai/login?popup=1 zurückkehrt;
  // die Anmeldung mit E-Mail bleibt in der Seite.
  mammouth: { id: 'mammouth', name: 'Mammouth', adresse: 'https://mammouth.ai/app', anmeldung: ['accounts.google.com', 'appleid.apple.com', 'mammouth.ai'] },
}

/** Partition einer Vorlage: eigene Cookies, getrennt von den Web-Reitern rechts; bleibt über Neustarts. */
export const webPartition = (vorlage: string) => `persist:sitzung-${vorlage}`
export const WEB_PARTITION = /^persist:sitzung-([a-z0-9-]+)$/

/** Gilt die Adresse als Anmeldung der Vorlage (der Rechner selbst oder einer darunter)? */
export function istAnmeldung(v: WebVorlage, url: string): boolean {
  let host: string
  try { const u = new URL(url); if (u.protocol !== 'https:') return false; host = u.hostname } catch { return false }
  return v.anmeldung.some((h) => host === h || host.endsWith(`.${h}`))
}

/** Ohne „Ruhig“-Meldung des Agenten: so lange nach dem letzten Aufruf des Connectors gilt die Session als arbeitend. */
export const WEB_RUHE_MS = 20000
