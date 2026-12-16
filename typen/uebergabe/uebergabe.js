/* Übergabe — Stand, Offenes, nächster Schritt am Sessionende (AT-11). Geschrieben wird mit `coop uebergabe`, an ein anderes Projekt mit `--an` (V16). */
(function () {
  const { el, laden, aendern, aktion, fehlerZeigen, t, gebiet } = window.coop
  const datum = (z) => new Date(z).toLocaleString(gebiet, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

  /** Erledigt setzen oder zurücknehmen; liest vorher neu, damit keine Übergabe des Agenten verloren geht. */
  async function erledigen(id, an) {
    fehlerZeigen(await aendern((d) => {
      const e = (d.eintraege || []).find((x) => x && x.id === id)
      if (!e) return
      if (an) e.erledigt = new Date().toISOString()
      else delete e.erledigt
    }))
    zeichne()
  }

  /** Laufende Sessions dieses Projekts, denen das Deck einen Auftrag tippen darf; kommt mit jedem Laden. */
  let offene = []
  /** Eintrag, dessen Auswahl der Sessions gerade aufgeklappt ist. */
  let wahlFuer = null
  /** Wem ein Eintrag in diesem Reiter zuletzt gegeben wurde: Eintrag → Name der Session. Ohne Anzeige drückt man noch einmal. */
  const gegeben = {}

  /** Gibt die Übergabe an eine offene Session. Die Seite nennt nur Kennungen, den Auftrag bildet das Deck (V10). */
  async function geben(knopf, e, s) {
    knopf.disabled = true
    let ok = false
    try { ok = (await aktion({ art: 'sitzung-geben', artefakt: window.coop.aid, punkt: e.id, sitzung: s.id })).ok } catch (x) { ok = false }
    if (!ok) { knopf.disabled = false; fehlerZeigen([t('typ.uebergabe.gebenFehl', { titel: s.titel })]); return }
    fehlerZeigen([])
    wahlFuer = null
    gegeben[e.id] = s.titel
    zeichne()
  }

  function gebenKnopf(e) {
    if (!offene.length) return el('button', { class: 'knopf', text: t('typ.uebergabe.geben'), title: t('typ.uebergabe.gebenKeine'), disabled: true })
    if (offene.length === 1) {
      const s = offene[0]
      const k = el('button', { class: 'knopf', text: t('typ.uebergabe.geben'), title: t('typ.uebergabe.gebenEine', { titel: s.titel }), onclick: () => geben(k, e, s) })
      return k
    }
    return el('button', { class: `knopf${wahlFuer === e.id ? ' an' : ''}`, text: t('typ.uebergabe.geben') + ' ▾', title: t('typ.uebergabe.gebenWahl', { n: offene.length }), 'aria-expanded': wahlFuer === e.id ? 'true' : 'false', onclick: () => { wahlFuer = wahlFuer === e.id ? null : e.id; zeichne() } })
  }

  /** Aufgeklappte Auswahl unter dem Kopf des Eintrags: eine Zeile je offener Session. */
  function wahl(e) {
    if (wahlFuer !== e.id || offene.length < 2) return null
    return el('div', { class: 'wahl', role: 'list' },
      el('span', { class: 'leise', text: t('typ.uebergabe.gebenAn') }),
      offene.map((s) => {
        const k = el('button', { class: 'knopf', role: 'listitem', title: s.freigabe ? t('typ.uebergabe.gebenFreigabe') : '', onclick: () => geben(k, e, s) },
          el('span', { class: `led ${s.zustand}` }), ` ${s.titel}`)
        return k
      }))
  }

  function eintrag(e, erster) {
    const knoepfe = e.erledigt
      ? [el('button', { class: 'knopf', text: t('typ.uebergabe.wiederOffen'), onclick: () => erledigen(e.id, false) })]
      : [el('button', { class: 'knopf', text: t('typ.uebergabe.erledigt'), title: t('typ.uebergabe.erledigtTitel'), onclick: () => erledigen(e.id, true) }),
        el('button', { class: `knopf${erster ? ' haupt' : ''}`, text: t('typ.uebergabe.weiter'), title: t('typ.uebergabe.weiterTitel'), onclick: () => aktion({ art: 'sitzung-starten', artefakt: window.coop.aid, punkt: e.id }) }),
        gebenKnopf(e)]
    const von = e.von ? (e.aus && e.aus.projekt ? t('typ.uebergabe.vonAus', { von: e.von, projekt: e.aus.projekt }) : t('typ.uebergabe.von', { von: e.von })) : null
    return el('article', { class: `ue${erster ? ' neu' : ''}${e.erledigt ? ' erledigt' : ''}${e.aus ? ' fremd' : ''}`, 'data-coop-ref': `uebergabe:${e.id}`, 'data-coop-label': t('typ.uebergabe.marke', { id: e.id }), 'data-coop-datei': window.coop.datenPfad },
      el('header', {}, el('span', { class: 'id pixel', text: e.id }), el('span', { class: 'zeit', text: e.zeit ? datum(e.zeit) : '' }), von ? el('span', { class: 'herkunft', text: von, title: e.aus && e.aus.pfad ? e.aus.pfad : '' }) : null,
        el('span', { class: 'knoepfe' }, knoepfe)),
      !e.erledigt && gegeben[e.id] ? el('p', { class: 'gegeben', title: t('typ.uebergabe.gegebenTitel'), text: t('typ.uebergabe.gegeben', { titel: gegeben[e.id] }) }) : null,
      e.erledigt ? null : wahl(e),
      el('h3', { text: t('typ.uebergabe.stand') }), el('p', { text: e.stand || '' }),
      (e.offen || []).length ? [el('h3', { text: t('typ.uebergabe.offen') }), el('ul', {}, e.offen.map((o) => el('li', { text: o })))] : null,
      e.naechster ? el('div', { class: 'naechster' }, el('b', { text: t('typ.uebergabe.naechster') }), e.naechster) : null)
  }

  async function zeichne() {
    const stand = await laden()
    fehlerZeigen(stand.fehler)
    let d
    try { d = JSON.parse(stand.daten || '{}') } catch (e) { return fehlerZeigen([t('typ.allg.keinJson', { grund: e.message })]) }
    window.coop.datenPfad = stand.datenPfad
    offene = Array.isArray(stand.offen) ? stand.offen.filter((s) => s && s.id) : []
    const eintraege = (d.eintraege || []).filter((e) => e && e.id)
    const offen = eintraege.filter((e) => !e.erledigt)
    const erledigt = eintraege.filter((e) => e.erledigt)
    // Aufgeklappt bleiben, wenn man darin gerade etwas wieder geöffnet hat.
    const warOffen = !!document.querySelector('details.erledigte[open]')
    document.title = d.titel || t('typ.uebergabe.titel')
    const wurzel = el('main', { class: 'blatt' }, el('h1', { text: d.titel || t('typ.uebergabe.titel') }),
      el('p', { class: 'leise', text: t('typ.uebergabe.hinweis') }),
      offen.map((e, i) => eintrag(e, i === 0)),
      erledigt.length ? el('details', { class: 'erledigte', ...(warOffen ? { open: '' } : {}) }, el('summary', { text: t('typ.uebergabe.erledigte', { n: erledigt.length }) }), erledigt.map((e) => eintrag(e, false))) : null,
      eintraege.length ? null : el('p', { class: 'leise', text: t('typ.uebergabe.leer') }))
    const y = scrollY
    document.body.replaceChildren(wurzel)
    scrollTo(0, y)
  }

  let timer = null
  window.coop.beiAenderung(() => { clearTimeout(timer); timer = setTimeout(zeichne, 200) })
  zeichne()
})()
