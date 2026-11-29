/* Übergabe — Stand, Offenes, nächster Schritt am Sessionende (AT-11). Geschrieben wird mit `coop uebergabe`. */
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

  function eintrag(e, erster) {
    const knoepfe = e.erledigt
      ? [el('button', { class: 'knopf', text: t('typ.uebergabe.wiederOffen'), onclick: () => erledigen(e.id, false) })]
      : [el('button', { class: 'knopf', text: t('typ.uebergabe.erledigt'), title: t('typ.uebergabe.erledigtTitel'), onclick: () => erledigen(e.id, true) }),
        el('button', { class: `knopf${erster ? ' haupt' : ''}`, text: t('typ.uebergabe.weiter'), title: t('typ.uebergabe.weiterTitel'), onclick: () => aktion({ art: 'sitzung-starten', artefakt: window.coop.aid, punkt: e.id }) })]
    return el('article', { class: `ue${erster ? ' neu' : ''}${e.erledigt ? ' erledigt' : ''}`, 'data-coop-ref': `uebergabe:${e.id}`, 'data-coop-label': t('typ.uebergabe.marke', { id: e.id }), 'data-coop-datei': window.coop.datenPfad },
      el('header', {}, el('span', { class: 'id pixel', text: e.id }), el('span', { class: 'zeit', text: e.zeit ? datum(e.zeit) : '' }), e.von ? el('span', { class: 'leise', text: t('typ.uebergabe.von', { von: e.von }) }) : null,
        el('span', { class: 'knoepfe' }, knoepfe)),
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
