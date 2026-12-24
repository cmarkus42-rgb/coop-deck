/*
 * Dateibrowser (R-47): Baum des Projektordners, Betrachter je Art der Datei, Bearbeiten für Text.
 *
 * Abgeschlossener Baustein. Er spricht nur mit `/api/p/<projekt>/dateien/…` (src/core/dateien.ts) und benutzt
 * aus dem Programm `/lib/coop.js` (Texte, Elemente, Sprung), `/lib/marked.js` und die Markdown-Blöcke des
 * Dokuments. Jede Zeile und jeder Block trägt `datei:<pfad>:<zeile>` als Bezug: Marken und Rückmeldungen gehen
 * den Weg, den es schon gibt, und nennen Pfad und Zeile, nicht den Inhalt.
 *
 * Inhalt aus dem Projekt ist fremd: Text wird nie als HTML eingesetzt, Markdown läuft durch `coop.saeubern`,
 * Bilder (auch SVG) stehen nur in <img>, Medien kommen abgeschottet über `roh`.
 */
(function () {
  const { el, t, pid, gebiet } = window.coop
  const API = `/api/p/${pid}/dateien`
  // Die Änderungszeit in der Adresse: eine überschriebene Datei kommt nicht aus dem Zwischenspeicher (U-57).
  const rohAdresse = (pfad, zeit) => `${API}/roh?pfad=${encodeURIComponent(pfad)}${zeit ? `&v=${Math.round(zeit)}` : ''}`
  const icon = (n) => el('span', { class: `nc-icon ic-${n}`, 'aria-hidden': 'true' })
  const ABFRAGE_MS = 2500
  const MAC = /mac/i.test(navigator.platform)
  const TABELLE_ZEILEN = 2000

  const z = {
    kinder: new Map(), // Ordnerpfad → Liste vom Server oder { fehler }
    offen: new Set(['']),
    ordnerZeit: {}, // Ordnerpfad → Änderungszeit beim letzten Laden
    ignoriertes: false,
    wahl: '', // Zeile im Baum, die den Fokus trägt
    baumZu: false,
    frage: '',
    treffer: null,
    datei: null, // was rechts steht: Antwort von `inhalt`, oder { pfad, name, fehler }
    ansicht: 'quelle', // lesen | quelle | tabelle
    umbruch: (() => { try { return localStorage.getItem('coop.dateien.umbruch') !== '0' } catch (e) { return true } })(), // lange Zeilen umbrechen
    bearbeitet: false,
    entwurf: null, // Text im Feld, solange er vom Geladenen abweicht
    konflikt: null, // { fehlt } nach einem abgelehnten Speichern
    aussen: false, // die Datei hat sich geändert, während ein Entwurf offen ist
    wartet: null, // Ziel, das auf die Antwort zu ungespeicherten Änderungen wartet
    blick: null, // { von, bis }: Zeilen, die nach dem Zeichnen aufleuchten
    eingabe: null, // Namensfeld im Baum: { art: 'datei' | 'ordner' | 'name', ordner, e, wert, frisch }
    loeschFrage: null, // Eintrag, dessen Löschen noch bestätigt werden muss
  }

  // --- Kleinkram -------------------------------------------------------------

  async function hole(teil, werte, auftrag) {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(werte || {})) for (const x of Array.isArray(v) ? v : [v]) q.append(k, x)
    try {
      const res = await fetch(`${API}/${teil}?${q}`, { cache: 'no-store', ...(auftrag || {}) })
      return { status: res.status, wert: await res.json().catch(() => ({})) }
    } catch (e) {
      return { status: 0, wert: { grund: 'netz' } }
    }
  }

  function groesse(b) {
    const zahl = (x, n) => x.toLocaleString(gebiet, { maximumFractionDigits: n })
    return b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${zahl(b / 1024, 0)} kB` : b < 1024 ** 3 ? `${zahl(b / 1024 ** 2, 1)} MB` : `${zahl(b / 1024 ** 3, 1)} GB`
  }
  const datum = (ms) => new Date(ms).toLocaleString(gebiet, { dateStyle: 'medium', timeStyle: 'short' })
  const grundText = (g) => { const k = `typ.dateien.grund.${g}`; const s = t(k); return s === k ? t('typ.dateien.grund.sonst', { grund: String(g) }) : s }
  const elternVon = (pfad) => (pfad.includes('/') ? pfad.slice(0, pfad.lastIndexOf('/')) : '')
  const endung = (name) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '')
  const geaendert = () => z.bearbeitet && z.entwurf !== null && z.datei && z.entwurf !== z.datei.text

  const melder = el('div', { class: 'db-melder', role: 'status', 'aria-live': 'polite' })
  let melderZeit = null
  function melde(text) {
    melder.textContent = text
    melder.classList.toggle('da', !!text)
    clearTimeout(melderZeit)
    if (text) melderZeit = setTimeout(() => { melder.textContent = ''; melder.classList.remove('da') }, 4000)
  }

  // --- Baum ------------------------------------------------------------------

  const baumEl = el('div', { class: 'db-liste', role: 'tree', 'aria-label': t('typ.dateien.baum') })
  const baumFuss = el('div', { class: 'db-fuss leise' })

  async function ladeOrdner(pfad) {
    const { status, wert } = await hole('liste', { pfad, ignoriertes: z.ignoriertes ? '1' : '0' })
    z.kinder.set(pfad, status === 200 ? wert : { fehler: wert.grund || 'netz', eintraege: [] })
  }

  function reihen() {
    const aus = []
    const gehe = (pfad, tiefe) => {
      const l = z.kinder.get(pfad)
      if (!l) return
      if (l.fehler) aus.push({ hinweis: grundText(l.fehler), tiefe })
      const ein = z.eingabe
      if (ein && ein.art !== 'name' && ein.ordner === pfad) aus.push({ eingabe: ein, tiefe })
      for (const e of l.eintraege) {
        if (ein && ein.art === 'name' && ein.e.pfad === e.pfad) { aus.push({ eingabe: ein, tiefe }); continue }
        aus.push({ e, tiefe })
        if (e.art === 'ordner' && z.offen.has(e.pfad)) gehe(e.pfad, tiefe + 1)
      }
      if (l.gekuerzt) aus.push({ hinweis: t('typ.dateien.gekuerzt'), tiefe })
      if (!l.fehler && !l.eintraege.length && !(ein && ein.art !== 'name' && ein.ordner === pfad)) aus.push({ hinweis: t('typ.dateien.leer'), tiefe })
    }
    gehe('', 1)
    return aus
  }

  function reiheEl(r) {
    if (r.hinweis) return el('div', { class: 'db-hinweis leise', role: 'none', style: `--tiefe:${r.tiefe}`, text: r.hinweis })
    if (r.eingabe) {
      const ein = r.eingabe
      const alsOrdner = ein.art === 'ordner' || (ein.art === 'name' && ein.e.art === 'ordner')
      const nf = el('input', {
        class: 'feld db-namensfeld', type: 'text', value: ein.wert, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
        'aria-label': t(ein.ganz ? 'typ.dateien.verschiebenNach' : ein.art === 'name' ? 'typ.dateien.umbenennen' : ein.art === 'ordner' ? 'typ.dateien.neuerOrdner' : 'typ.dateien.neueDatei'),
        oninput: () => { ein.wert = nf.value },
        onkeydown: (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); void bestaetigeEingabe() } else if (ev.key === 'Escape') { ev.preventDefault(); brichEingabeAb(ein) } },
        onblur: () => { if (!zeichnet) brichEingabeAb(ein) },
        ondragstart: (ev) => ev.preventDefault(),
      })
      return el('div', { class: 'db-reihe db-eingabe', role: 'none', style: `--tiefe:${r.tiefe}` }, el('span', { class: 'db-luecke', 'aria-hidden': 'true' }), icon(alsOrdner ? 'folder' : 'file'), nf)
    }
    const e = r.e
    const ordner = e.art === 'ordner'
    const auf = ordner && z.offen.has(e.pfad)
    const zusatz = [e.gesperrt ? grundText(e.gesperrt) : '', e.ignoriert ? t('typ.dateien.ignoriert') : ''].filter(Boolean).join(', ')
    return el('div', {
      class: `db-reihe${e.ignoriert ? ' ignoriert' : ''}${e.gesperrt ? ' gesperrt' : ''}${e.gesperrt === 'geheim' && !ordner ? ' geheim' : ''}${z.datei && z.datei.pfad === e.pfad ? ' gewaehlt' : ''}`,
      role: 'treeitem', 'aria-level': String(r.tiefe), 'aria-expanded': ordner && !e.gesperrt ? String(auf) : null,
      'aria-selected': String(!!z.datei && z.datei.pfad === e.pfad), 'aria-label': zusatz ? `${e.name} (${zusatz})` : e.name,
      tabindex: e.pfad === z.wahl ? '0' : '-1', style: `--tiefe:${r.tiefe}`, title: zusatz ? `${e.pfad} (${zusatz})` : e.pfad,
      'data-pfad': e.pfad, 'data-coop-ohne-inhalt': '', 'data-coop-ref': `datei:${e.pfad}`, 'data-coop-label': e.pfad, 'data-coop-datei': e.pfad,
      draggable: e.gesperrt ? null : 'true',
      ondragstart: (ev) => { zieht = e.pfad; ev.dataTransfer.setData(EIGEN, e.pfad); ev.dataTransfer.setData('text/plain', e.pfad); ev.dataTransfer.effectAllowed = 'move' },
      onclick: () => { z.wahl = e.pfad; void waehle(e) },
    },
      ordner ? icon(auf ? 'chevron-down' : 'chevron-right') : el('span', { class: 'db-luecke', 'aria-hidden': 'true' }),
      icon(e.gesperrt ? 'lock' : ordner ? 'folder' : 'file'),
      el('span', { class: 'db-name', text: e.name }),
      e.ignoriert ? el('span', { class: 'db-zusatz', 'aria-hidden': 'true', text: t('typ.dateien.ignoriertKurz') }) : null,
    )
  }

  function zeichneBaum() {
    const hatteFokus = baumEl.contains(document.activeElement)
    if (z.treffer) {
      baumEl.setAttribute('role', 'list')
      baumEl.replaceChildren(...(z.treffer.treffer.length
        ? z.treffer.treffer.map((f) => el('div', { role: 'listitem' }, el('button', {
          class: `db-treffer${f.gesperrt ? ' gesperrt' : ''}${f.gesperrt === 'geheim' ? ' geheim' : ''}`, type: 'button', title: f.pfad, 'data-coop-ref': `datei:${f.pfad}`, 'data-coop-label': f.pfad, 'data-coop-datei': f.pfad,
          onclick: () => void (f.gesperrt === 'geheim' ? oeffneExtern(f.pfad) : oeffne(f.pfad)),
        }, icon(f.gesperrt ? 'lock' : 'file'), el('span', { class: 'db-name', text: f.name }), el('span', { class: 'db-wo leise', text: elternVon(f.pfad) }))))
        : [el('div', { class: 'db-hinweis leise', style: '--tiefe:1', text: t('typ.dateien.keineTreffer') })]))
      baumFuss.textContent = z.treffer.mehr ? t('typ.dateien.mehrTreffer') : ''
      return
    }
    baumEl.setAttribute('role', 'tree')
    const rs = reihen()
    if (!rs.some((r) => r.e && r.e.pfad === z.wahl)) z.wahl = (rs.find((r) => r.e) || { e: { pfad: '' } }).e.pfad
    zeichnet = true
    try { baumEl.replaceChildren(...rs.map(reiheEl)) } finally { zeichnet = false }
    const nf = baumEl.querySelector('.db-namensfeld')
    if (nf) {
      nf.focus()
      if (z.eingabe.frisch) { z.eingabe.frisch = false; const punkt = nf.value.lastIndexOf('.'); nf.setSelectionRange(0, punkt > 0 ? punkt : nf.value.length) }
      nf.scrollIntoView({ block: 'nearest' })
      return
    }
    const wurzel = z.kinder.get('')
    baumFuss.textContent = wurzel && wurzel.verborgen ? t('typ.dateien.verborgen', { n: String(wurzel.verborgen) }) : ''
    if (hatteFokus) fokusAuf(z.wahl)
  }

  function fokusAuf(pfad) {
    const r = [...baumEl.querySelectorAll('.db-reihe')].find((n) => n.getAttribute('data-pfad') === pfad)
    if (r) { r.focus(); r.scrollIntoView({ block: 'nearest' }) }
  }

  async function waehle(e) {
    if (e.art === 'ordner') {
      if (e.gesperrt) return melde(grundText(e.gesperrt))
      if (z.offen.has(e.pfad)) z.offen.delete(e.pfad)
      else { z.offen.add(e.pfad); if (!z.kinder.has(e.pfad)) await ladeOrdner(e.pfad) }
      zeichneBaum()
      return fokusAuf(e.pfad)
    }
    if (e.gesperrt === 'geheim') return oeffneExtern(e.pfad)
    await oeffne(e.pfad)
  }

  /** Zugangsdaten gehen im Texteditor des Systems auf; rechts steht nur, warum. Nur auf eine Handlung des Menschen hin. */
  async function oeffneExtern(pfad) {
    if (!geaendert()) await oeffne(pfad)
    const { status, wert } = await sende('extern', pfad)
    if (status !== 200) return gehtNicht(wert)
    melde(t(wert.wo === 'editor' ? 'typ.dateien.externOffen' : 'typ.dateien.externOrdner', { name: pfad.split('/').pop() }))
  }

  /** Datei oder Ordner markiert im Finder, unter Linux im Dateimanager. Den Ordner öffnet das Fenster des Decks. */
  async function zeigeImDateimanager(pfad) {
    const { status, wert } = await sende('zeigen', pfad)
    if (status !== 200) return gehtNicht(wert)
  }

  // Wohin der Fokus auch kommt (Tabulator, Screenreader): die Tasten gelten der Zeile, die ihn hat.
  baumEl.addEventListener('focusin', (ev) => {
    const r = ev.target.closest ? ev.target.closest('.db-reihe') : null
    if (!r || r.getAttribute('data-pfad') === z.wahl) return
    for (const n of baumEl.querySelectorAll('.db-reihe[tabindex="0"]')) n.setAttribute('tabindex', '-1')
    z.wahl = r.getAttribute('data-pfad')
    r.setAttribute('tabindex', '0')
  })
  baumEl.addEventListener('keydown', (ev) => {
    if (z.treffer) return
    const rs = reihen().filter((r) => r.e)
    if (ev.target.closest && ev.target.closest('.db-namensfeld')) return
    // Es gilt die Zeile, auf der die Taste ankommt, nicht die gemerkte.
    const hier = ev.target.closest ? ev.target.closest('.db-reihe') : null
    if (hier) z.wahl = hier.getAttribute('data-pfad')
    const i = rs.findIndex((r) => r.e.pfad === z.wahl)
    if (i < 0) return
    const e = rs[i].e
    const nach = (j) => { if (rs[j]) { z.wahl = rs[j].e.pfad; zeichneBaum(); fokusAuf(z.wahl) } }
    const auf = e.art === 'ordner' && z.offen.has(e.pfad)
    if (ev.key === 'ArrowDown') nach(i + 1)
    else if (ev.key === 'ArrowUp') nach(i - 1)
    else if (ev.key === 'Home') nach(0)
    else if (ev.key === 'End') nach(rs.length - 1)
    else if (ev.key === 'ArrowRight') { if (e.art === 'ordner' && !auf) void waehle(e); else if (auf) nach(i + 1) }
    else if (ev.key === 'ArrowLeft') { if (auf) void waehle(e); else { const j = rs.findIndex((r) => r.e.pfad === elternVon(e.pfad)); if (j >= 0 && e.pfad.includes('/')) nach(j) } }
    else if (ev.key === 'Enter' || ev.key === ' ') void waehle(e)
    else if (ev.key === 'F2') beginneUmbenennen(e)
    else if (ev.key === 'Delete' || (ev.key === 'Backspace' && (ev.metaKey || ev.ctrlKey))) frageLoeschen(e)
    else if (ev.key === 'ContextMenu' || (ev.key === 'F10' && ev.shiftKey)) { const b = (hier || baumEl).getBoundingClientRect(); zeigeMenue(b.left + 24, b.bottom, punkteFuer(e), hier) }
    else return
    ev.preventDefault()
  })

  /** Klappt die Ordner bis zu `pfad` auf und setzt die Wahl darauf. */
  async function zeigeImBaum(pfad) {
    const teile = pfad.split('/')
    for (let i = 0; i < teile.length; i++) {
      const o = teile.slice(0, i).join('/')
      z.offen.add(o)
      if (!z.kinder.has(o)) await ladeOrdner(o)
    }
    z.wahl = pfad
    zeichneBaum()
    const r = [...baumEl.querySelectorAll('.db-reihe')].find((n) => n.getAttribute('data-pfad') === pfad)
    if (r) r.scrollIntoView({ block: 'nearest' })
  }

  // --- Anlegen, Umbenennen, Verschieben, Löschen, Ablegen ------------------------

  const EIGEN = 'application/x-coop-datei'
  const ABLAGE_MAX = 100 * 1024 * 1024
  const ABLAGE_ANZAHL = 500
  let zeichnet = false
  // Was gerade aus diesem Baum gezogen wird. Verschoben wird nur das: was eine andere Seite in die Übergabe schreibt, zählt nicht.
  let zieht = null
  const sende = (teil, pfad, werte) => hole(teil, { pfad }, { method: 'POST', body: JSON.stringify(werte || {}) })
  const gehtNicht = (wert) => melde(t('typ.dateien.gehtNicht', { grund: grundText((wert && wert.grund) || 'netz') }))
  const darunter = (pfad, ordner) => pfad === ordner || pfad.startsWith(`${ordner}/`)
  const ordnerName = (o) => o || t('typ.dateien.projektordner')
  const eintragVon = (pfad) => { const r = reihen().find((x) => x.e && x.e.pfad === pfad); return r ? r.e : null }
  /** Der Ordner, in dem Neues landet: der gewählte, oder der, in dem die gewählte Datei liegt. */
  const wahlOrdner = () => { const e = eintragVon(z.wahl); return e ? (e.art === 'ordner' && !e.gesperrt ? e.pfad : elternVon(e.pfad)) : '' }

  async function frischeBaum() {
    await Promise.all([...z.kinder.keys()].map(ladeOrdner))
    zeichneBaum()
  }

  /** Vergisst, was unter `pfad` geladen war; mit `neu` ziehen aufgeklappte Ordner an den neuen Ort um. */
  function vergiss(pfad, neu) {
    for (const k of [...z.kinder.keys()]) if (darunter(k, pfad)) z.kinder.delete(k)
    for (const k of Object.keys(z.ordnerZeit)) if (darunter(k, pfad)) delete z.ordnerZeit[k]
    for (const k of [...z.offen]) if (k && darunter(k, pfad)) { z.offen.delete(k); if (neu !== undefined) z.offen.add(neu + k.slice(pfad.length)) }
  }

  async function ladeOffene() {
    await Promise.all([...z.offen].filter((o) => !z.kinder.has(o)).map(ladeOrdner))
  }

  function ohneSuche() {
    if (!z.treffer) return
    suchFeld.value = ''; z.frage = ''; z.treffer = null
  }

  async function beginneNeu(ordner, art) {
    ohneSuche()
    z.offen.add(ordner)
    if (!z.kinder.has(ordner)) await ladeOrdner(ordner)
    z.eingabe = { art, ordner, wert: '', frisch: true }
    zeichneBaum()
  }

  /** Namensfeld in der Zeile. Mit `ganz` steht der ganze Pfad darin: so lässt sich auch ohne Maus verschieben. */
  function beginneUmbenennen(e, ganz) {
    if (e.gesperrt) return melde(grundText(e.gesperrt))
    z.eingabe = { art: 'name', e, ordner: elternVon(e.pfad), wert: ganz ? e.pfad : e.name, ganz: !!ganz, frisch: true }
    zeichneBaum()
  }

  function brichEingabeAb(ein) {
    if (!z.eingabe || (ein && z.eingabe !== ein)) return
    const zurueck = z.eingabe.art === 'name' ? z.eingabe.e.pfad : z.eingabe.ordner || z.wahl
    z.eingabe = null
    zeichneBaum()
    fokusAuf(zurueck)
  }

  async function bestaetigeEingabe() {
    const ein = z.eingabe
    if (!ein) return
    const name = ein.wert.trim()
    if (!name || (ein.art === 'name' && name === (ein.ganz ? ein.e.pfad : ein.e.name))) return brichEingabeAb(ein)
    z.eingabe = null
    if (ein.art === 'name' && ein.ganz) {
      const ziel = name.replace(/^\/+|\/+$/g, '')
      if (!await verschiebe(ein.e.pfad, elternVon(ziel), ziel.split('/').pop())) { z.eingabe = ein; zeichneBaum() }
      return
    }
    if (ein.art === 'name') { if (!await verschiebe(ein.e.pfad, ein.ordner, name)) { z.eingabe = ein; zeichneBaum() } return }
    const { status, wert } = await sende('neu', ein.ordner, { name, art: ein.art })
    if (status !== 200) { gehtNicht(wert); z.eingabe = ein; return zeichneBaum() }
    await ladeOrdner(ein.ordner)
    z.wahl = wert.pfad
    zeichneBaum()
    fokusAuf(wert.pfad)
    const neu = eintragVon(wert.pfad)
    if (neu && neu.gesperrt === 'geheim') return oeffneExtern(wert.pfad)
    if (ein.art === 'datei' && !geaendert()) {
      await oeffne(wert.pfad)
      if (z.datei && z.datei.pfad === wert.pfad && z.datei.art === 'text' && z.datei.schreibbar) beginneBearbeiten()
    }
  }

  /** Verschiebt `von` in den Ordner `nach`, mit `name` unter neuem Namen. Meldet, ob es geklappt hat. */
  async function verschiebe(von, nach, name) {
    if (geaendert() && z.datei && darunter(z.datei.pfad, von)) { melde(t('typ.dateien.erstSpeichern', { name: z.datei.name })); return false }
    const { status, wert } = await sende('verschieben', von, name ? { nach, name } : { nach })
    if (status !== 200) { gehtNicht(wert); return false }
    const neu = wert.pfad
    if (neu !== von) {
      vergiss(von, neu)
      z.kinder.delete(elternVon(von)); z.kinder.delete(nach)
      z.offen.add(nach)
      await ladeOffene()
      melde(elternVon(von) === nach ? t('typ.dateien.umbenannt', { name: neu.split('/').pop() }) : t('typ.dateien.verschoben', { name: neu.split('/').pop(), ziel: ordnerName(nach) }))
    }
    z.wahl = neu
    zeichneBaum()
    fokusAuf(neu)
    if (neu !== von && z.datei && darunter(z.datei.pfad, von)) await oeffne(neu + z.datei.pfad.slice(von.length), 0, 0, true)
    return true
  }

  function frageLoeschen(e) {
    if (e.gesperrt) return melde(grundText(e.gesperrt))
    z.loeschFrage = e
    zeichneBaender()
    const k = baender.querySelector('.db-loeschen button')
    if (k) k.focus()
  }

  async function loesche(e) {
    z.loeschFrage = null
    const { status, wert } = await sende('loeschen', e.pfad)
    if (status !== 200) { zeichneBaender(); return gehtNicht(wert) }
    vergiss(e.pfad)
    await ladeOrdner(elternVon(e.pfad))
    if (z.datei && darunter(z.datei.pfad, e.pfad)) {
      folge++
      z.datei = null; z.bearbeitet = false; z.entwurf = null; z.konflikt = null; z.aussen = false; z.wartet = null
      try { history.replaceState(null, '', location.pathname + location.search) } catch (f) { /* ohne Verlauf geht es auch */ }
      document.title = t('typ.dateien.titel')
      zeichneInhalt()
    } else zeichneBaender()
    z.wahl = elternVon(e.pfad)
    zeichneBaum()
    fokusAuf(z.wahl)
    melde(t('typ.dateien.geloescht', { name: e.name }))
  }

  /** Legt Dateien von außen in `ordner` ab. Nichts wird überschrieben: bei gleichem Namen entsteht „name 2“. */
  async function legeAb(posten, ordner) {
    posten = posten.filter((p) => p.file && p.file.name !== '.DS_Store')
    if (!posten.length) return
    if (posten.length > ABLAGE_ANZAHL) return melde(t('typ.dateien.zuViele', { n: String(ABLAGE_ANZAHL) }))
    let fertig = 0, erste = null, fehler = ''
    for (const p of posten) {
      if (posten.length > 1) melde(t('typ.dateien.laedt', { i: String(fertig + 1), n: String(posten.length) }))
      if (p.file.size > ABLAGE_MAX) { fehler = t('typ.dateien.zuGrossDatei', { name: p.file.name }); continue }
      const { status, wert } = await hole('ablage', { pfad: [ordner, p.unter].filter(Boolean).join('/'), name: p.file.name }, { method: 'PUT', body: p.file })
      if (status === 200) { fertig++; if (!erste) erste = wert.pfad } else fehler = `${p.file.name}: ${grundText(wert.grund || 'netz')}`
    }
    ohneSuche()
    z.offen.add(ordner)
    await frischeBaum()
    if (erste) await zeigeImBaum(erste)
    melde(fehler ? (fertig ? `${t('typ.dateien.abgelegt', { n: String(fertig), ziel: ordnerName(ordner) })} ${fehler}` : t('typ.dateien.gehtNichtText', { text: fehler })) : fertig === 1 ? t('typ.dateien.abgelegtEine', { name: erste.split('/').pop(), ziel: ordnerName(ordner) }) : t('typ.dateien.abgelegt', { n: String(fertig), ziel: ordnerName(ordner) }))
    if (fertig === 1 && posten.length === 1 && !geaendert()) await oeffne(erste)
  }

  /** Was gezogen oder eingefügt wurde, als Liste; Ordner werden mit ihrem Inhalt gelesen. */
  function ausUebergabe(dt) {
    const eintraege = [...(dt.items || [])].filter((i) => i.kind === 'file').map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null))
    const dateien = [...(dt.files || [])]
    if (!eintraege.some((e) => e && e.isDirectory)) return Promise.resolve(dateien.map((file) => ({ file, unter: '' })))
    const aus = []
    const gehe = async (e, unter) => {
      if (aus.length > ABLAGE_ANZAHL) return
      if (e.isFile) { const file = await new Promise((ok) => e.file(ok, () => ok(null))); if (file) aus.push({ file, unter }) }
      else if (e.isDirectory) {
        const leser = e.createReader()
        for (;;) {
          const teil = await new Promise((ok) => leser.readEntries(ok, () => ok([])))
          if (!teil.length) break
          for (const k of teil) await gehe(k, unter ? `${unter}/${e.name}` : e.name)
        }
      }
    }
    return (async () => { for (const e of eintraege) if (e) await gehe(e, ''); return aus })()
  }

  const dateiWahl = el('input', { type: 'file', multiple: true, hidden: true, 'aria-hidden': 'true', tabindex: '-1' })
  let dateiWahlOrdner = ''
  dateiWahl.addEventListener('change', () => { const fs = [...dateiWahl.files]; dateiWahl.value = ''; void legeAb(fs.map((file) => ({ file, unter: '' })), dateiWahlOrdner) })

  // Menü: rechte Maustaste, Menütaste oder der Knopf mit dem Plus.
  let menue = null
  function schliesseMenue() { if (menue) { menue.remove(); menue = null } }
  function zeigeMenue(x, y, punkte, zurueck) {
    schliesseMenue()
    menue = el('div', {
      class: 'db-menue', role: 'menu',
      onkeydown: (ev) => {
        const ks = [...menue.querySelectorAll('button:not(:disabled)')]
        const i = ks.indexOf(document.activeElement)
        if (ev.key === 'ArrowDown') ks[(i + 1) % ks.length].focus()
        else if (ev.key === 'ArrowUp') ks[(i - 1 + ks.length) % ks.length].focus()
        else if (ev.key === 'Escape' || ev.key === 'Tab') { schliesseMenue(); if (zurueck && zurueck.isConnected) zurueck.focus() }
        else return
        ev.preventDefault(); ev.stopPropagation()
      },
    }, ...punkte.map((p) => (p.trenner ? el('div', { class: 'db-trenner', role: 'separator' }) : el('button', { class: 'db-punkt', type: 'button', role: 'menuitem', disabled: p.aus || null, onclick: () => { schliesseMenue(); p.klick() } }, icon(p.icon), el('span', { text: p.text })))))
    wurzel.append(menue)
    const b = menue.getBoundingClientRect()
    menue.style.left = `${Math.max(4, Math.min(x, innerWidth - b.width - 4))}px`
    menue.style.top = `${Math.max(4, Math.min(y, innerHeight - b.height - 4))}px`
    const erster = menue.querySelector('button:not(:disabled)')
    if (erster) erster.focus()
  }
  document.addEventListener('pointerdown', (ev) => { if (menue && !menue.contains(ev.target)) schliesseMenue() }, true)
  window.addEventListener('blur', schliesseMenue)

  function punkteFuer(e, ordner) {
    const o = e ? (e.art === 'ordner' && !e.gesperrt ? e.pfad : elternVon(e.pfad)) : ordner || ''
    const aus = [
      { icon: 'file', text: t('typ.dateien.neueDatei'), klick: () => void beginneNeu(o, 'datei') },
      { icon: 'folder', text: t('typ.dateien.neuerOrdner'), klick: () => void beginneNeu(o, 'ordner') },
      { icon: 'upload', text: t('typ.dateien.hinzufuegen'), klick: () => { dateiWahlOrdner = o; dateiWahl.click() } },
    ]
    if (e && e.gesperrt === 'geheim' && e.art !== 'ordner') aus.push({ trenner: true }, { icon: 'external', text: t('typ.dateien.extern'), klick: () => void oeffneExtern(e.pfad) })
    if (e) aus.push({ trenner: true },
      { icon: 'edit', text: t('typ.dateien.umbenennen'), aus: !!e.gesperrt, klick: () => beginneUmbenennen(e) },
      { icon: 'arrow-right', text: t('typ.dateien.verschiebenNach'), aus: !!e.gesperrt, klick: () => beginneUmbenennen(e, true) },
      { icon: 'copy', text: t('typ.dateien.pfadKopieren'), klick: async () => { try { await navigator.clipboard.writeText(e.pfad); melde(t('typ.dateien.kopiert', { pfad: e.pfad })) } catch (f) { melde(e.pfad) } } },
      { icon: 'external', text: t(MAC ? 'typ.dateien.imFinder' : 'typ.dateien.imDateimanager'), klick: () => void zeigeImDateimanager(e.pfad) },
      { icon: 'trash', text: t('typ.dateien.loeschen'), aus: !!e.gesperrt, klick: () => frageLoeschen(e) })
    return aus
  }

  baumEl.addEventListener('contextmenu', (ev) => {
    if (z.treffer || (ev.target.closest && ev.target.closest('.db-namensfeld'))) return
    ev.preventDefault()
    const r = ev.target.closest ? ev.target.closest('.db-reihe[data-pfad]') : null
    const e = r ? eintragVon(r.getAttribute('data-pfad')) : null
    if (r && e) { z.wahl = e.pfad; r.focus() }
    zeigeMenue(ev.clientX, ev.clientY, punkteFuer(e), r)
  })

  // Ziehen: Zeilen des Baums in einen Ordner (verschieben), Dateien von außen in einen Ordner (ablegen).
  let zielKnoten = null
  const zielWeg = () => { if (zielKnoten) zielKnoten.classList.remove('ziel'); zielKnoten = null }
  function zielVon(ev) {
    const r = ev.target.closest ? ev.target.closest('.db-reihe[data-pfad]') : null
    if (!r) return { ordner: '', knoten: baumEl }
    const pfad = r.getAttribute('data-pfad')
    const ordner = r.hasAttribute('aria-expanded') ? pfad : elternVon(pfad)
    return { ordner, knoten: (ordner && [...baumEl.querySelectorAll('.db-reihe')].find((n) => n.getAttribute('data-pfad') === ordner)) || baumEl }
  }
  const gezogen = (ev) => { const arten = [...(ev.dataTransfer ? ev.dataTransfer.types : [])]; return zieht && arten.includes(EIGEN) ? 'eigen' : arten.includes('Files') ? 'dateien' : '' }
  baumEl.addEventListener('dragover', (ev) => {
    const was = gezogen(ev)
    if (!was || z.treffer) return
    ev.preventDefault()
    ev.dataTransfer.dropEffect = was === 'eigen' ? 'move' : 'copy'
    const { knoten } = zielVon(ev)
    if (knoten !== zielKnoten) { zielWeg(); zielKnoten = knoten; knoten.classList.add('ziel') }
  })
  baumEl.addEventListener('dragleave', (ev) => { if (!baumEl.contains(ev.relatedTarget)) zielWeg() })
  baumEl.addEventListener('dragend', () => { zieht = null; zielWeg() })
  baumEl.addEventListener('drop', (ev) => {
    const was = gezogen(ev)
    if (!was || z.treffer) return
    ev.preventDefault()
    zielWeg()
    const { ordner } = zielVon(ev)
    if (was === 'eigen') {
      const von = zieht
      zieht = null
      if (von && elternVon(von) !== ordner && !darunter(ordner, von)) void verschiebe(von, ordner)
      else if (von && darunter(ordner, von) && ordner !== elternVon(von)) melde(grundText('hinein'))
      return
    }
    void ausUebergabe(ev.dataTransfer).then((posten) => legeAb(posten, ordner))
  })
  // Eine Datei, die neben den Baum fällt, soll die Seite nicht ersetzen.
  for (const art of ['dragover', 'drop']) window.addEventListener(art, (ev) => { if (!ev.defaultPrevented && gezogen(ev)) { ev.preventDefault(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'none' } })

  // Einfügen: Dateien und Bilder aus der Zwischenablage landen im gewählten Ordner.
  document.addEventListener('paste', (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest('input, textarea')) return
    const dateien = [...(ev.clipboardData ? ev.clipboardData.files : [])]
    if (!dateien.length) return
    ev.preventDefault()
    const jetzt = new Date()
    const zwei = (n) => String(n).padStart(2, '0')
    const stempel = `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())} ${zwei(jetzt.getHours())}.${zwei(jetzt.getMinutes())}.${zwei(jetzt.getSeconds())}`
    // Ein Bild ohne eigenen Namen (Bildschirmfoto in der Zwischenablage) heißt sonst immer `image.png`.
    void legeAb(dateien.map((file) => ({ file: /^image\.[a-z]+$/.test(file.name) ? new File([file], `${t('typ.dateien.bildName')} ${stempel}${file.name.slice(5)}`, { type: file.type }) : file, unter: '' })), wahlOrdner())
  })

  // --- Suche nach Namen ------------------------------------------------------

  let suchZeit = null
  const suchFeld = el('input', {
    class: 'feld db-suche', type: 'search', placeholder: t('typ.dateien.suchen'), 'aria-label': t('typ.dateien.suchen'), spellcheck: 'false',
    oninput: () => {
      z.frage = suchFeld.value.trim()
      clearTimeout(suchZeit)
      suchZeit = setTimeout(async () => {
        const frage = z.frage
        if (!frage) { z.treffer = null; return zeichneBaum() }
        const { status, wert } = await hole('suche', { q: frage })
        if (frage !== z.frage) return
        z.treffer = status === 200 ? wert : { treffer: [], mehr: false }
        zeichneBaum()
      }, 160)
    },
    onkeydown: (ev) => {
      if (ev.key === 'Escape') { suchFeld.value = ''; z.frage = ''; z.treffer = null; zeichneBaum() }
      if (ev.key === 'Enter' && z.treffer && z.treffer.treffer[0]) void oeffne(z.treffer.treffer[0].pfad)
      if (ev.key === 'ArrowDown') { const erster = baumEl.querySelector('.db-treffer, .db-reihe'); if (erster) { ev.preventDefault(); erster.focus() } }
    },
  })

  // --- Öffnen ----------------------------------------------------------------

  // Öffnen, Neuladen und Speichern zählen hoch. Eine Antwort, die unterwegs überholt wurde, gilt nicht mehr:
  // sonst setzte ein Neuladen, das vor dem Speichern losging, den alten Stand über den neuen.
  let folge = 0

  /** Öffnet Datei oder Ordner; `von`/`bis` sind Zeilen, an die die Ansicht springt. */
  async function oeffne(pfad, von, bis, trotzdem) {
    pfad = String(pfad || '').replace(/^\/+|\/+$/g, '')
    if (geaendert() && !trotzdem && (!z.datei || z.datei.pfad !== pfad)) { z.wartet = { pfad, von, bis }; return zeichneInhalt() }
    z.wartet = null
    if (!pfad) return
    if (z.datei && z.datei.pfad === pfad && !z.datei.fehler && von) { z.blick = { von, bis: bis || von }; return springeZuBlick() }
    const meine = ++folge
    const { status, wert } = await hole('inhalt', { pfad })
    if (meine !== folge) return
    if (status === 400 && wert.grund === 'keineDatei') { z.offen.add(pfad); if (!z.kinder.has(pfad)) await ladeOrdner(pfad); return zeigeImBaum(pfad) }
    z.bearbeitet = false; z.entwurf = null; z.konflikt = null; z.aussen = false
    z.datei = status === 200 ? wert : { pfad, name: pfad.split('/').pop(), fehler: wert.grund || 'netz' }
    const e = endung(z.datei.name)
    const sprache = window.coopEinfaerben.sprache(z.datei.name)
    z.ansicht = z.datei.art === 'text' && z.datei.ganz && sprache === 'markdown' ? 'lesen' : z.datei.art === 'text' && z.datei.ganz && (e === 'csv' || e === 'tsv') ? 'tabelle' : 'quelle'
    z.blick = von ? { von, bis: bis || von } : null
    try { history.replaceState(null, '', `#${encodeURIComponent(`datei:${pfad}`)}`) } catch (f) { /* ohne Verlauf geht es auch */ }
    document.title = z.datei.name
    // Nur wo Baum und Datei nebeneinander nicht mehr lesbar sind; die halbe Fensterbreite des Decks reicht für beide.
    if (innerWidth < 520) { z.baumZu = true; wurzel.classList.add('baum-zu') }
    zeichneInhalt()
    flaeche.scrollTop = 0
    await springeZuBlick()
    void zeigeImBaum(pfad)
  }

  async function ladeNeu() {
    if (!z.datei) return
    const oben = flaeche.scrollTop
    const meine = ++folge
    const { status, wert } = await hole('inhalt', { pfad: z.datei.pfad })
    if (meine !== folge || !z.datei) return
    z.datei = status === 200 ? wert : { pfad: z.datei.pfad, name: z.datei.name, fehler: wert.grund || 'netz' }
    z.entwurf = null; z.konflikt = null; z.aussen = false
    if (z.datei.fehler || z.datei.art !== 'text') z.bearbeitet = false
    zeichneInhalt()
    flaeche.scrollTop = oben
  }

  // --- Ansichten -------------------------------------------------------------

  const leiste = el('header', { class: 'db-leiste' })
  const baender = el('div', { class: 'db-baender' })
  const flaeche = el('div', { class: 'db-flaeche', tabindex: '-1' })

  function knopf(text, o) {
    // Mit der Klasse `icon` steht nur das Symbol da; der Name bleibt für Screenreader und als Hinweis.
    const nurIcon = /\bicon\b/.test(o.klasse || '')
    return el('button', { class: `knopf${o.klasse ? ` ${o.klasse}` : ''}${o.an ? ' an' : ''}`, type: 'button', title: o.titel || text, 'aria-label': nurIcon ? text : null, 'aria-pressed': o.an === undefined ? null : String(o.an), disabled: o.aus || null, onclick: o.klick },
      o.icon ? icon(o.icon) : null, nurIcon ? null : el('span', { class: 'wort', text }))
  }

  /** Quelltext als Zeilen mit Nummer; jede Zeile ist ein Bezug. Fremder Text steht nur als Textknoten da. */
  function quellZeilen(text, sprache, ersteNr, pfad) {
    const name = pfad.split('/').pop()
    const teil = document.createDocumentFragment()
    // Eine Schlusszeile ergibt keine leere letzte Zeile.
    const zeilen = window.coopEinfaerben.zeilen(text.endsWith('\n') ? text.slice(0, -1) : text, sprache)
    zeilen.forEach((stuecke, i) => {
      const nr = ersteNr + i
      const inhalt = el('span', { class: 'db-t' })
      for (const [klasse, stueck] of stuecke) inhalt.append(klasse ? el('span', { class: `f-${klasse}`, text: stueck }) : stueck)
      teil.append(el('div', { class: 'db-z', 'data-coop-bereich': '', 'data-coop-ohne-inhalt': '', 'data-coop-ref': `datei:${pfad}:${nr}`, 'data-coop-label': t('typ.dateien.zeileVon', { name, zeile: String(nr) }), 'data-coop-datei': pfad, 'data-coop-zeile': String(nr) },
        el('span', { class: 'db-nr', 'aria-hidden': 'true', text: String(nr) }), inhalt))
    })
    return { teil, anzahl: zeilen.length }
  }

  function quelle(d) {
    const sprache = window.coopEinfaerben.sprache(d.name)
    const kasten = el('div', { class: `db-code${z.umbruch ? ' umbruch' : ''}`, role: 'group', 'aria-label': t('typ.dateien.quelltextVon', { name: d.name }) })
    let naechste = 1
    const haenge = (text) => { const q = quellZeilen(text, sprache, naechste, d.pfad); naechste += q.anzahl; kasten.append(q.teil) }
    haenge(d.text || '')
    const aus = [kasten]
    if (!d.ganz) {
      const stand = el('span', { class: 'leise' })
      const mehr = knopf(t('typ.dateien.weiter'), { icon: 'chevron-down', klick: () => void weiter() })
      const zeigeStand = () => { stand.textContent = t('typ.dateien.ausschnitt', { bis: groesse(d.bis), von: groesse(d.groesse) }); mehr.hidden = d.bis >= d.groesse }
      const weiter = async () => {
        if (d.bis >= d.groesse) return false
        mehr.disabled = true
        const { status, wert } = await hole('inhalt', { pfad: d.pfad, ab: String(d.bis) })
        mehr.disabled = false
        if (status !== 200 || !wert.text) return false
        d.bis = wert.bis
        haenge(wert.text)
        zeigeStand()
        return true
      }
      d.weiter = weiter
      zeigeStand()
      aus.push(el('div', { class: 'db-mehr' }, stand, mehr))
    }
    return aus
  }

  /** CSV und TSV: Felder in Anführungszeichen dürfen Trenner und Zeilenumbrüche enthalten. Jede Zeile kennt ihre Zeile in der Datei. */
  function tabellenZeilen(text, trenner) {
    const aus = []
    let feld = '', satz = [], zeile = 1, start = 1, inText = false
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (inText) {
        if (c === '"' && text[i + 1] === '"') { feld += '"'; i++ } else if (c === '"') inText = false; else { feld += c; if (c === '\n') zeile++ }
      } else if (c === '"' && !feld) inText = true
      else if (c === trenner) { satz.push(feld); feld = '' }
      else if (c === '\n') { satz.push(feld); aus.push({ zeile: start, felder: satz }); satz = []; feld = ''; zeile++; start = zeile; if (aus.length > TABELLE_ZEILEN) break }
      else feld += c
    }
    if (feld || satz.length) aus.push({ zeile: start, felder: [...satz, feld] })
    return aus
  }

  function tabelle(d) {
    const kopfzeile = (d.text || '').split('\n', 1)[0]
    const trenner = endung(d.name) === 'tsv' ? '\t' : [';', ',', '\t'].map((c) => [c, kopfzeile.split(c).length]).sort((a, b) => b[1] - a[1])[0][0]
    const saetze = tabellenZeilen(d.text || '', trenner)
    if (!saetze.length) return [el('p', { class: 'leise db-rand', text: t('typ.dateien.leereDatei') })]
    const zuViel = saetze.length > TABELLE_ZEILEN
    const [kopf, ...rest] = zuViel ? saetze.slice(0, TABELLE_ZEILEN) : saetze
    const bezug = (s) => ({ 'data-coop-ref': `datei:${d.pfad}:${s.zeile}`, 'data-coop-label': t('typ.dateien.zeileVon', { name: d.name, zeile: String(s.zeile) }), 'data-coop-datei': d.pfad, 'data-coop-zeile': String(s.zeile) })
    return [
      el('div', { class: 'db-tabelle' }, el('table', {},
        el('thead', {}, el('tr', bezug(kopf), ...kopf.felder.map((f) => el('th', { scope: 'col', text: f })))),
        el('tbody', {}, ...rest.map((s) => el('tr', bezug(s), ...s.felder.map((f) => el('td', { text: f }))))))),
      zuViel ? el('p', { class: 'leise db-rand', text: t('typ.dateien.tabelleGekuerzt', { n: String(TABELLE_ZEILEN) }) }) : null,
    ]
  }

  function lesen(d) {
    const blatt = el('div', { class: 'blatt dok db-lesen' })
    blatt.append(...window.coopBloecke.bloecke(d.text || '', d.pfad, { bild: rohAdresse, verweis: (pfad) => void oeffne(pfad) }))
    if (!blatt.children.length) blatt.append(el('p', { class: 'leise', text: t('typ.dateien.leereDatei') }))
    return [blatt]
  }

  function medium(d) {
    const bezug = { 'data-coop-ref': `datei:${d.pfad}`, 'data-coop-label': d.pfad, 'data-coop-datei': d.pfad }
    if (d.art === 'bild') {
      const masse = el('span', { class: 'leise' })
      const bild = el('img', { src: rohAdresse(d.pfad, d.zeit), alt: d.name, onload: () => { masse.textContent = t('typ.dateien.bildMasse', { b: String(bild.naturalWidth), h: String(bild.naturalHeight) }) }, onerror: () => { masse.textContent = t('typ.dateien.nichtDarstellbar') } })
      const rahmen = el('button', { class: 'db-bild', type: 'button', title: t('typ.dateien.bildGroesse'), 'aria-label': t('typ.dateien.bildGroesse'), ...bezug, onclick: () => rahmen.classList.toggle('voll') }, bild)
      return [rahmen, el('div', { class: 'db-mehr' }, masse)]
    }
    if (d.art === 'audio') return [el('div', { class: 'db-medium', ...bezug }, el('audio', { controls: true, preload: 'metadata', src: rohAdresse(d.pfad, d.zeit) }))]
    if (d.art === 'video') return [el('div', { class: 'db-medium', ...bezug }, el('video', { controls: true, preload: 'metadata', src: rohAdresse(d.pfad, d.zeit) }))]
    if (d.art === 'pdf') return [el('iframe', { class: 'db-pdf', src: rohAdresse(d.pfad, d.zeit), title: d.name, ...bezug })]
    return [el('div', { class: 'db-leerstand', ...bezug }, icon('file'), el('p', { text: t('typ.dateien.binaer') }), el('p', { class: 'leise', text: `${groesse(d.groesse)} · ${datum(d.zeit)}` }))]
  }

  // --- Bearbeiten ------------------------------------------------------------

  let feld = null

  function editor(d) {
    const nummern = el('pre', { class: 'db-nummern', 'aria-hidden': 'true' })
    const zaehle = () => {
      const n = feld.value.split('\n').length
      if (nummern.childElementCount !== n) nummern.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n')
    }
    feld = el('textarea', {
      class: 'db-feld', spellcheck: 'false', wrap: z.umbruch ? 'soft' : 'off', autocapitalize: 'off', autocomplete: 'off', 'aria-label': t('typ.dateien.bearbeitenVon', { name: d.name }),
      oninput: () => { const vorher = geaendert(); z.entwurf = feld.value; zaehle(); if (vorher !== geaendert()) zeichneLeiste() },
      onscroll: () => { nummern.scrollTop = feld.scrollTop },
      onkeydown: (ev) => { if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); void speichere(false) } },
    })
    feld.value = z.entwurf !== null ? z.entwurf : d.text || ''
    zaehle()
    return [el('div', { class: `db-editor${z.umbruch ? ' umbruch' : ''}` }, nummern, feld)]
  }

  async function speichere(trotzdem) {
    const d = z.datei
    if (!d || !z.bearbeitet || !feld) return
    const text = feld.value
    const { status, wert } = await hole('inhalt', { pfad: d.pfad }, { method: 'PUT', body: JSON.stringify({ text, summe: d.summe, zeit: d.zeit, trotzdem: !!trotzdem }) })
    if (status === 200 && wert.ok) {
      folge++
      Object.assign(d, { text, summe: wert.summe, zeit: wert.zeit, groesse: new Blob([text]).size })
      z.entwurf = null; z.konflikt = null; z.aussen = false
      melde(t('typ.dateien.gespeichert', { name: d.name }))
      zeichneLeiste(); zeichneBaender()
      return
    }
    if (status === 409) { z.konflikt = { fehlt: !!wert.fehlt }; z.entwurf = text; return zeichneBaender() }
    melde(t('typ.dateien.speichernFehl', { grund: grundText(wert.grund || 'netz') }))
  }

  function beginneBearbeiten() {
    z.bearbeitet = true
    z.entwurf = null
    zeichneInhalt()
    if (feld) feld.focus()
  }

  function beendeBearbeiten() {
    z.bearbeitet = false; z.entwurf = null; z.konflikt = null; z.aussen = false; feld = null
    zeichneInhalt()
  }

  // --- Zeichnen --------------------------------------------------------------

  /** Schaltet den Zeilenumbruch um; die Wahl bleibt gemerkt. Beim Bearbeiten ohne Neuaufbau: die Schreibmarke bleibt. */
  function schalteUmbruch() {
    z.umbruch = !z.umbruch
    try { localStorage.setItem('coop.dateien.umbruch', z.umbruch ? '1' : '0') } catch (e) { /* dann gilt es bis zum Schließen */ }
    if (z.bearbeitet && feld) { feld.setAttribute('wrap', z.umbruch ? 'soft' : 'off'); feld.parentNode.classList.toggle('umbruch', z.umbruch); return zeichneLeiste() }
    const kasten = flaeche.querySelector('.db-code')
    if (kasten) { kasten.classList.toggle('umbruch', z.umbruch); return zeichneLeiste() }
    zeichneInhalt()
  }
  const umbruchKnopf = () => knopf(t('typ.dateien.umbruch'), { icon: 'menu', an: z.umbruch, titel: t('typ.dateien.umbruchTitel'), klick: schalteUmbruch })

  function zeichneLeiste() {
    const d = z.datei
    const teile = [knopf(t('typ.dateien.baum'), { icon: 'sidebar', klasse: 'icon', an: !z.baumZu, titel: t(z.baumZu ? 'typ.dateien.baumAuf' : 'typ.dateien.baumZu'), klick: () => { z.baumZu = !z.baumZu; wurzel.classList.toggle('baum-zu', z.baumZu); zeichneLeiste() } })]
    if (d) {
      const text = d.art === 'text' && !d.fehler
      const sprache = window.coopEinfaerben.sprache(d.name)
      teile.push(el('div', { class: 'db-pfad', title: d.pfad },
        el('span', { class: 'db-ordner leise', text: elternVon(d.pfad) ? `${elternVon(d.pfad)}/` : '' }), el('span', { class: 'db-dateiname', text: d.name })))
      if (geaendert()) teile.push(el('span', { class: 'db-marke', text: t('typ.dateien.ungespeichert') }))
      if (!d.fehler) teile.push(el('span', { class: 'db-angaben leise', text: `${groesse(d.groesse)} · ${datum(d.zeit)}` }))
      const rechts = el('span', { class: 'db-knoepfe' })
      if (text && !z.bearbeitet) {
        const wahl = (id, name, ic) => knopf(name, { icon: ic, an: z.ansicht === id, klick: () => { z.ansicht = id; zeichneInhalt() } })
        if (d.ganz && sprache === 'markdown') rechts.append(wahl('lesen', t('typ.dateien.lesen'), 'eye'), wahl('quelle', t('typ.dateien.quelltext'), 'text'))
        if (d.ganz && ['csv', 'tsv'].includes(endung(d.name))) rechts.append(wahl('tabelle', t('typ.dateien.tabelle'), 'grid'), wahl('quelle', t('typ.dateien.quelltext'), 'text'))
        if (z.ansicht === 'quelle') rechts.append(umbruchKnopf())
        if (sprache === 'html' && /^html?$/.test(endung(d.name))) rechts.append(knopf(t('typ.dateien.alsSeite'), { icon: 'external', titel: t('typ.dateien.alsSeiteTitel'), klick: () => window.open(`${location.origin}/p/${pid}/f/${d.pfad.split('/').map(encodeURIComponent).join('/')}`) }))
        rechts.append(knopf(t('typ.dateien.bearbeiten'), { icon: 'edit', aus: !d.schreibbar, titel: d.schreibbar ? t('typ.dateien.bearbeiten') : t(`typ.dateien.sperre.${d.schreibSperre || 'ausschnitt'}`), klick: beginneBearbeiten }))
      }
      if (text && z.bearbeitet) {
        rechts.append(
          umbruchKnopf(),
          knopf(t('typ.dateien.speichern'), { icon: 'check', klasse: 'haupt', aus: !geaendert(), klick: () => void speichere(false) }),
          knopf(t(geaendert() ? 'typ.dateien.verwerfen' : 'typ.dateien.fertig'), { icon: 'close', klick: beendeBearbeiten }))
      }
      rechts.append(knopf(t('typ.dateien.pfadKopieren'), { icon: 'copy', klasse: 'icon', klick: async () => { try { await navigator.clipboard.writeText(d.pfad); melde(t('typ.dateien.kopiert', { pfad: d.pfad })) } catch (e) { melde(d.pfad) } } }))
      teile.push(rechts)
    }
    leiste.replaceChildren(...teile)
  }

  function band(text, ...knoepfe) {
    return el('div', { class: 'db-band', role: 'alert' }, icon('status-warning'), el('span', { class: 'db-bandtext', text }), el('span', { class: 'db-knoepfe' }, ...knoepfe))
  }

  function zeichneBaender() {
    const aus = []
    if (z.loeschFrage) {
      const e = z.loeschFrage
      const b = band(t(e.art === 'ordner' ? 'typ.dateien.loeschFrageOrdner' : 'typ.dateien.loeschFrage', { name: e.name }),
        knopf(t('typ.dateien.loeschen'), { icon: 'trash', klasse: 'gefahr', klick: () => void loesche(e) }),
        knopf(t('typ.dateien.abbrechen'), { klick: () => { z.loeschFrage = null; zeichneBaender(); fokusAuf(e.pfad) } }))
      b.classList.add('db-loeschen')
      aus.push(b)
    }
    if (z.wartet) {
      aus.push(band(t('typ.dateien.ungespeichertFrage', { name: z.datei ? z.datei.name : '' }),
        knopf(t('typ.dateien.speichern'), { klasse: 'haupt', klick: async () => { const ziel = z.wartet; await speichere(false); if (!geaendert() && ziel) void oeffne(ziel.pfad, ziel.von, ziel.bis, true) } }),
        knopf(t('typ.dateien.verwerfen'), { klick: () => { const ziel = z.wartet; void oeffne(ziel.pfad, ziel.von, ziel.bis, true) } }),
        knopf(t('typ.dateien.bleiben'), { klick: () => { z.wartet = null; zeichneBaender() } })))
    }
    if (z.konflikt) {
      aus.push(band(t(z.konflikt.fehlt ? 'typ.dateien.konfliktFehlt' : 'typ.dateien.konflikt'),
        knopf(t('typ.dateien.trotzdem'), { klasse: 'gefahr', klick: () => void speichere(true) }),
        knopf(t('typ.dateien.neuLaden'), { titel: t('typ.dateien.neuLadenTitel'), klick: () => void ladeNeu() }),
        knopf(t('typ.dateien.abbrechen'), { klick: () => { z.konflikt = null; zeichneBaender() } })))
    } else if (z.aussen) {
      aus.push(band(t('typ.dateien.aussen'),
        knopf(t('typ.dateien.neuLaden'), { titel: t('typ.dateien.neuLadenTitel'), klick: () => void ladeNeu() }),
        knopf(t('typ.dateien.weiterArbeiten'), { klick: () => { z.aussen = false; zeichneBaender() } })))
    }
    baender.replaceChildren(...aus)
  }

  function zeichneInhalt() {
    const d = z.datei
    feld = null
    zeichneLeiste()
    zeichneBaender()
    let teile
    if (!d) teile = [el('div', { class: 'db-leerstand' }, icon('folder'), el('p', { text: t('typ.dateien.willkommen') }), el('p', { class: 'leise', text: t('typ.dateien.willkommenMehr') }))]
    else if (d.fehler) teile = [el('div', { class: 'db-leerstand', 'data-coop-ref': `datei:${d.pfad}`, 'data-coop-label': d.pfad, 'data-coop-datei': d.pfad }, icon(d.fehler === 'fehlt' || d.fehler === 'netz' ? 'status-warning' : 'lock'), el('p', { text: grundText(d.fehler) }), el('p', { class: 'leise mono', text: d.pfad }), d.fehler === 'geheim' ? knopf(t('typ.dateien.extern'), { icon: 'external', klick: () => void oeffneExtern(d.pfad) }) : null)]
    else if (d.art !== 'text') teile = medium(d)
    else if (z.bearbeitet) teile = editor(d)
    else {
      teile = z.ansicht === 'lesen' ? lesen(d) : z.ansicht === 'tabelle' ? tabelle(d) : quelle(d)
      if (endung(d.name) === 'json' && d.ganz) { try { JSON.parse(d.text) } catch (e) { teile.unshift(el('div', { class: 'db-band' }, icon('status-warning'), el('span', { class: 'db-bandtext', text: t('typ.allg.keinJson', { grund: e.message }) }))) } }
    }
    // Wer neben die Zeilen zeigt, meint die Datei: so nennt auch diese Marke den Pfad und nicht, was gerade dasteht.
    for (const [k, v] of [['data-coop-ohne-inhalt', d ? '' : null], ['data-coop-ref', d ? `datei:${d.pfad}` : null], ['data-coop-label', d ? d.pfad : null], ['data-coop-datei', d ? d.pfad : null]]) { if (v !== null) flaeche.setAttribute(k, v); else flaeche.removeAttribute(k) }
    flaeche.classList.toggle('fest', !!d && !d.fehler && (z.bearbeitet || d.art === 'pdf'))
    flaeche.replaceChildren(...teile.filter(Boolean))
    for (const n of baumEl.querySelectorAll('.db-reihe')) { const an = !!d && n.getAttribute('data-pfad') === d.pfad; n.classList.toggle('gewaehlt', an); n.setAttribute('aria-selected', String(an)) }
  }

  /** Springt an die Zeilen in `z.blick`; lädt bei einem Ausschnitt nach, bis die Zeile da ist. */
  async function springeZuBlick() {
    const b = z.blick
    const d = z.datei
    if (!b || !d || d.fehler || d.art !== 'text') return
    z.blick = null
    if (z.bearbeitet && feld) {
      const zeilen = feld.value.split('\n')
      const ab = zeilen.slice(0, b.von - 1).join('\n').length + (b.von > 1 ? 1 : 0)
      feld.focus()
      feld.setSelectionRange(ab, ab + (zeilen[b.von - 1] || '').length)
      return
    }
    const finde = (n) => flaeche.querySelector(`[data-coop-zeile="${n}"]`)
    if (z.ansicht === 'quelle') for (let i = 0; i < 40 && !finde(b.von) && d.weiter && await d.weiter(); i++) { /* nachladen */ }
    let ziele = []
    for (let n = b.von; n <= Math.min(b.bis, b.von + 400); n++) { const k = finde(n); if (k) ziele.push(k) }
    if (!ziele.length) {
      // Gerenderte Ansicht: der Block, der die Zeile enthält, ist der letzte, der davor beginnt.
      const davor = [...flaeche.querySelectorAll('[data-coop-zeile]')].filter((k) => Number(k.getAttribute('data-coop-zeile')) <= b.von)
      ziele = davor.length ? [davor.reduce((a, k) => (Number(k.getAttribute('data-coop-zeile')) >= Number(a.getAttribute('data-coop-zeile')) ? k : a))] : []
    }
    if (!ziele.length) return
    ziele[0].scrollIntoView({ block: 'center' })
    for (const k of ziele) k.classList.add('coop-blick')
    setTimeout(() => { for (const k of ziele) k.classList.remove('coop-blick') }, 3200)
  }

  // --- Was sich draußen ändert -------------------------------------------------

  let fragtGerade = false
  async function frageNach() {
    if (fragtGerade || document.visibilityState !== 'visible') return
    fragtGerade = true
    try {
      const d = z.datei && !z.datei.fehler ? z.datei : null
      const ordner = [...z.offen].filter((o) => z.kinder.has(o) && !z.kinder.get(o).fehler)
      const vorher = folge
      const { status, wert } = await hole('stand', { pfad: [...(d ? [d.pfad] : []), ...ordner] })
      if (status !== 200) return
      let baumNeu = false
      for (const o of ordner) {
        const s = wert.staende[o]
        const zeit = s ? s.zeit : -1
        if (z.ordnerZeit[o] !== undefined && z.ordnerZeit[o] !== zeit) { await ladeOrdner(o); baumNeu = true }
        z.ordnerZeit[o] = zeit
      }
      if (baumNeu && !z.treffer) zeichneBaum()
      if (d && z.datei === d && vorher === folge) {
        const s = wert.staende[d.pfad]
        if (s && s.zeit === d.zeit && s.groesse === d.groesse) return
        if (geaendert()) { if (!z.aussen && !z.konflikt) { z.aussen = true; zeichneBaender() } d.zeit = s ? s.zeit : d.zeit; d.groesse = s ? s.groesse : d.groesse; return }
        await ladeNeu()
      }
    } finally { fragtGerade = false }
  }

  // --- Sprung von außen (coop zeigen --ref datei:<pfad>:<zeile>) ---------------

  const sprungVorher = window.coopSpringe
  window.coopSpringe = (ref) => {
    const m = /^datei:(.*?)(?::(\d+)(?:-(\d+))?)?$/.exec(String(ref || ''))
    if (!m) return sprungVorher ? sprungVorher(ref) : false
    void oeffne(m[1], Number(m[2]) || 0, Number(m[3]) || 0)
    return true
  }
  // Die Rückmeldung nennt, welche Datei offen war, auch wenn die Marke daneben sitzt.
  window.__coop_kontext__ = () => (z.datei ? { datei: z.datei.pfad } : undefined)

  // --- Aufbau ------------------------------------------------------------------

  const schalter = el('button', {
    class: 'knopf icon', type: 'button', 'aria-pressed': 'false', title: t('typ.dateien.ignoriertesZeigen'), 'aria-label': t('typ.dateien.ignoriertesZeigen'),
    onclick: async () => {
      z.ignoriertes = !z.ignoriertes
      schalter.setAttribute('aria-pressed', String(z.ignoriertes))
      schalter.classList.toggle('an', z.ignoriertes)
      await Promise.all([...z.kinder.keys()].map(ladeOrdner))
      zeichneBaum()
    },
  }, icon('eye'))
  const neuKnopf = el('button', { class: 'knopf icon', type: 'button', title: t('typ.dateien.neu'), 'aria-label': t('typ.dateien.neu'), 'aria-haspopup': 'menu', onclick: () => { const b = neuKnopf.getBoundingClientRect(); zeigeMenue(b.left, b.bottom + 2, punkteFuer(null, wahlOrdner()), neuKnopf) } }, icon('plus'))
  const frisch = el('button', { class: 'knopf icon', type: 'button', title: t('typ.dateien.auffrischen'), 'aria-label': t('typ.dateien.auffrischen'), onclick: async () => { await Promise.all([...z.kinder.keys()].map(ladeOrdner)); zeichneBaum(); if (!geaendert()) await ladeNeu() } }, icon('refresh'))

  const wurzel = el('div', { class: 'db' },
    el('nav', { class: 'db-baum', 'aria-label': t('typ.dateien.titel') }, el('div', { class: 'db-kopf' }, suchFeld, neuKnopf, schalter, frisch), baumEl, baumFuss, dateiWahl),
    el('main', { class: 'db-inhalt' }, leiste, baender, flaeche),
    melder)
  document.title = t('typ.dateien.titel')
  document.body.replaceChildren(wurzel)

  async function start() {
    await ladeOrdner('')
    zeichneBaum()
    zeichneInhalt()
    let anfang = ''
    try { anfang = decodeURIComponent(location.hash.slice(1)) } catch (e) { /* kein Ziel */ }
    if (anfang) window.coopSpringe(anfang)
    setInterval(() => void frageNach(), ABFRAGE_MS)
    document.addEventListener('visibilitychange', () => void frageNach())
    window.coop.beiAenderung(() => void frageNach())
  }
  void start()
})()
