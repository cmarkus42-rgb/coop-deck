/* Variantenwahl — Entwürfe nebeneinander, wählen und begründen. */
(function () {
  const { el, laden, aendern, geschickt, fehlerZeigen, t } = window.coop

  async function zeichne() {
    const stand = await laden()
    fehlerZeigen(stand.fehler)
    let d
    try { d = JSON.parse(stand.daten || '{}') } catch (e) { return fehlerZeigen([t('typ.allg.keinJson', { grund: e.message })]) }
    d.varianten = d.varianten || []
    const regler = Array.isArray(d.regler) ? d.regler.filter((r) => r && r.id) : []
    document.title = d.titel || t('typ.variantenwahl.titel')
    const nurRegler = Array.isArray(d.regler) && d.regler.some((r) => r && r.id) && d.varianten.length <= 1
    const grund = el('textarea', { class: 'feld', rows: 2, placeholder: t(nurRegler ? 'typ.variantenwahl.grundRegler' : 'typ.variantenwahl.grund'), value: d.begruendung || '', onchange: (e) => aendern((x) => { x.begruendung = e.target.value }) })
    // Abgeschickt gilt für genau diese Wahl samt Begründung und Reglerwerten.
    const g = geschickt(JSON.stringify([d.wahl || '', d.begruendung || '', regler.map((r) => r.wert)]))
    // Mit Reglern und höchstens einer Variante gibt es nichts zu wählen: gesendet werden die Werte.
    const rahmen = []
    const werte = () => Object.fromEntries(regler.map((r) => [r.id, r.wert]))
    // Die Varianten bekommen die Werte als Nachricht. Sie laufen abgeschottet (V10) und schicken nichts zurück.
    const verteilen = () => { for (const f of rahmen) f.contentWindow && f.contentWindow.postMessage({ coop: 'regler', werte: werte() }, '*') }
    const reglerTeil = regler.length ? el('section', { class: 'regler' }, regler.map((r) => {
      const anzeige = el('output', { text: `${r.wert ?? ''}${r.einheit ? ' ' + r.einheit : ''}` })
      return el('label', { class: 'regel', 'data-coop-ref': `regler:${r.id}`, 'data-coop-label': r.titel || r.id, 'data-coop-datei': stand.datenPfad },
        el('span', { class: 'name', text: r.titel || r.id }),
        el('input', { type: 'range', min: r.min ?? 0, max: r.max ?? 100, step: r.schritt ?? 1, value: r.wert ?? r.min ?? 0,
          oninput: (e) => { r.wert = Number(e.target.value); anzeige.textContent = `${r.wert}${r.einheit ? ' ' + r.einheit : ''}`; verteilen() },
          onchange: (e) => { const w = Number(e.target.value); aendern((x) => { const y = (x.regler || []).find((q) => q && q.id === r.id); if (y) y.wert = w }) } }),
        anzeige,
        r.beschreibung ? el('small', { class: 'leise', text: r.beschreibung }) : null)
    })) : null
    const wurzel = el('main', { class: 'blatt weit' }, el('h1', { text: d.titel || t('typ.variantenwahl.titel') }), d.frage ? el('p', { class: 'leise', text: d.frage }) : null, reglerTeil,
      el('div', { class: 'varianten', style: `grid-template-columns: repeat(${Math.min(Math.max(d.varianten.length, 1), 3)}, 1fr)` }, d.varianten.map((v) =>
        el('section', { class: `variante${d.wahl === v.id ? ' gewaehlt' : ''}`, 'data-coop-ref': `variante:${v.id}`, 'data-coop-label': t('typ.variantenwahl.marke', { id: v.id, titel: v.titel }), 'data-coop-datei': stand.datenPfad },
          el('h2', {}, el('span', { class: 'id', text: v.id + ' ' }), v.titel),
          // Bilder und HTML der Varianten sind Inhalt des Projekts: abgeschottet laden, nie mit Zugang zum Deck.
          v.bild ? el('img', { src: stand.fremdBasis + encodeURI(String(v.bild)), alt: v.titel }) : null,
          v.html ? (() => { const f = el('iframe', { src: stand.fremdBasis + encodeURI(String(v.html)), title: v.titel, loading: 'lazy', sandbox: 'allow-scripts' }); rahmen.push(f); f.addEventListener('load', verteilen); return f })() : null,
          v.beschreibung ? el('p', { text: v.beschreibung }) : null,
          nurRegler ? null : el('button', { class: `knopf${d.wahl === v.id ? ' an' : ''}`, text: d.wahl === v.id ? t('typ.variantenwahl.gewaehlt') : t('typ.variantenwahl.waehlen'), onclick: () => aendern((x) => { x.wahl = x.wahl === v.id ? null : v.id }).then(zeichne) })))),
      d.varianten.length ? null : el('p', { class: 'leise', text: t('typ.variantenwahl.leer') }),
      el('footer', { class: 'senden' }, grund, el('button', { class: 'knopf haupt', text: t(nurRegler ? (g.geaendert ? 'typ.variantenwahl.nochmalRegler' : 'typ.variantenwahl.sendenRegler') : (g.geaendert ? 'typ.variantenwahl.nochmal' : 'typ.variantenwahl.senden')), disabled: (!d.wahl && !nurRegler) || !!g.zeit, onclick: (e) => g.senden(e.currentTarget, { art: 'wahl', artefakt: window.coop.aid }).then(zeichne) })),
      g.zeit ? el('p', { class: 'leise geschickt', role: 'status', text: t('typ.variantenwahl.geschickt', { zeit: g.zeit }) }) : null)
    const y = scrollY
    document.body.replaceChildren(wurzel)
    scrollTo(0, y)
  }

  let timer = null
  window.coop.beiAenderung(() => {
    // Beim Schreiben und Ziehen nicht neu zeichnen: sonst lädt jede Variante neu und der Regler springt.
    const a = document.activeElement
    if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type === 'range'))) return
    clearTimeout(timer); timer = setTimeout(zeichne, 200)
  })
  zeichne()
})()
