/* Designsystem — Farben, Schrift, Maße und Bausteine eines Systems aus dem Sammelordner (R-36, AT-08). */
(function () {
  const { el, laden, aktion, fehlerZeigen, t, saeubern } = window.coop

  /** Markdown aus dem Ordner des Systems ist fremd: gesäubert, Bilder und Verweise ins System nicht aufgelöst. */
  function markdown(text) {
    const d = el('div', { class: 'md' })
    d.innerHTML = saeubern(window.marked.parse(String(text || '')))
    return d
  }

  /** `{name}` verweist auf ein anderes Farbtoken, je Thema. */
  function farbeAufloesen(tokens, wert, thema, tiefe) {
    if (typeof wert === 'object' && wert) wert = wert[thema]
    const m = /^\{([\w-]+)\}$/.exec(String(wert || ''))
    if (!m || tiefe > 8) return String(wert || '')
    const ziel = tokens.find((x) => x && x.name === m[1])
    return ziel ? farbeAufloesen(tokens, ziel.value, thema, tiefe + 1) : String(wert)
  }

  /** Nur Farbwerte zeigen, die CSS als Farbe versteht; alles andere bleibt Text. */
  function istFarbe(wert) {
    return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i.test(String(wert).trim())
  }

  /** Schriften des Systems unter eigenem Namen laden, damit sie die Schriften des Decks nicht überdecken. */
  const geladen = new Set()
  function schriften(d) {
    const fonts = (d.tokens && d.tokens.type && Array.isArray(d.tokens.type.fonts)) ? d.tokens.type.fonts : []
    for (const f of fonts) {
      if (!f || !f.family || !/^[\w./-]+\.(ttf|otf|woff2?)$/i.test(String(f.file || ''))) continue
      const schluessel = `${f.family}|${f.file}`
      if (geladen.has(schluessel)) continue
      geladen.add(schluessel)
      try {
        const face = new FontFace(`ds ${f.family}`, `url(${d.basis}${String(f.file).split('/').map(encodeURIComponent).join('/')})`, { weight: String(f.weight || '400'), style: String(f.style || 'normal') })
        document.fonts.add(face)
        face.load().catch(() => undefined)
      } catch (e) { /* ohne die Schrift bleibt die Probe in der Ersatzschrift */ }
    }
    return (familie) => String(familie || '').replace(/"([^"]+)"/g, (ganz, name) => (fonts.some((f) => f && f.family === name) ? `"ds ${name}", "${name}"` : ganz))
  }

  function farben(d) {
    const c = d.tokens.color || {}
    const themen = (Array.isArray(c.themes) && c.themes.length ? c.themes : [{ id: '', name: '' }]).filter((x) => x)
    const tokens = (Array.isArray(c.tokens) ? c.tokens : []).filter((x) => x && x.name)
    if (!tokens.length) return null
    return el('section', { id: 'farben' }, el('h2', { text: t('typ.design.farben') }),
      el('table', { class: 'farben' },
        el('thead', {}, el('tr', {}, themen.map((th) => el('th', { text: th.name || th.id || t('typ.design.wert') })), el('th', { text: t('typ.design.token') }), el('th', { text: t('typ.design.verwendung') }))),
        el('tbody', {}, tokens.map((tk) => el('tr', { 'data-coop-ref': `design:farbe:${tk.name}`, 'data-coop-label': t('typ.design.markeFarbe', { name: tk.name }) },
          themen.map((th) => {
            const wert = farbeAufloesen(tokens, tk.value, th.id, 0)
            const probe = el('span', { class: 'probe' })
            if (istFarbe(wert)) probe.style.background = wert
            return el('td', { class: 'wert' }, probe, el('code', { text: wert }))
          }),
          el('td', {}, el('code', { text: tk.name })),
          el('td', { class: 'leise', text: tk.usage || '' }))))))
  }

  function schrift(d, familie) {
    const ty = d.tokens.type || {}
    const familien = ty.families || {}
    const gruppen = (Array.isArray(ty.groups) ? ty.groups : []).filter((g) => g && Array.isArray(g.styles))
    if (!gruppen.length) return null
    return el('section', { id: 'schrift' }, el('h2', { text: t('typ.design.schrift') }),
      gruppen.map((g) => el('div', { class: 'gruppe' }, el('h3', { text: g.name || g.family || '' }),
        el('p', { class: 'leise mono', text: familien[g.family] || '' }),
        g.styles.filter((st) => st && st.name).map((st) => {
          const probe = el('div', { class: 'probetext', text: st.sample || d.name })
          Object.assign(probe.style, { fontFamily: familie(familien[g.family] || ''), fontSize: st.fontSize || '', lineHeight: st.lineHeight || '', fontWeight: String(st.fontWeight || ''), letterSpacing: st.letterSpacing || '', textTransform: st.textTransform || '' })
          return el('div', { class: 'stil', 'data-coop-ref': `design:schrift:${st.name}`, 'data-coop-label': t('typ.design.markeSchrift', { name: st.name }) },
            el('div', { class: 'kopf' }, el('code', { text: st.name }), el('span', { class: 'leise mono', text: [st.fontSize, st.lineHeight, st.fontWeight].filter(Boolean).join(' / ') })),
            probe, st.usage ? el('p', { class: 'leise', text: st.usage }) : null)
        }))))
  }

  function masse(d) {
    const gruppen = Object.entries(d.tokens).filter(([k, v]) => !['name', 'version', 'color', 'type'].includes(k) && v && Array.isArray(v.tokens) && v.tokens.length)
    if (!gruppen.length) return null
    const text = (v) => (typeof v === 'object' && v ? Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('\n') : String(v ?? ''))
    return el('section', { id: 'masse' }, el('h2', { text: t('typ.design.masse') }),
      gruppen.map(([k, g]) => el('div', { class: 'gruppe' }, el('h3', { text: k }), g.note ? el('p', { class: 'leise', text: g.note }) : null,
        el('table', {}, el('tbody', {}, g.tokens.filter((x) => x && x.name).map((x) => {
          const balken = k === 'spacing' && /^\d+px$/.test(String(x.value)) ? el('span', { class: 'balken' }) : null
          if (balken) balken.style.width = String(x.value)
          return el('tr', {}, el('td', {}, el('code', { text: x.name })), el('td', { class: 'mono wert-text' }, balken, text(x.value)), el('td', { class: 'leise', text: x.usage || '' }))
        }))))))
  }

  function bausteine(d) {
    if (!d.bausteine.length) return null
    const gruppen = new Map()
    for (const b of d.bausteine) {
      const g = b.gruppe || t('typ.design.ohneGruppe')
      if (!gruppen.has(g)) gruppen.set(g, [])
      gruppen.get(g).push(b)
    }
    return el('section', { id: 'bausteine' }, el('h2', { text: t('typ.design.bausteine') }),
      el('p', { class: 'leise', text: t('typ.design.bausteineHinweis') }),
      [...gruppen.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([g, liste]) => el('div', { class: 'gruppe' }, el('h3', { text: g }),
        liste.map((b) => el('article', { class: 'baustein', 'data-coop-ref': `design:baustein:${b.name}`, 'data-coop-label': t('typ.design.markeBaustein', { name: b.name }) },
          el('header', {}, el('b', { class: 'pixel', text: b.name }), el('span', { class: 'leise mono', text: `components/${b.name}/` })),
          // Die Vorschau ist Inhalt des Systems: eigene leere Herkunft, kein Zugang zum Deck (V10).
          b.vorschau ? el('iframe', { class: 'vorschau', src: b.vorschau, sandbox: 'allow-scripts', loading: 'lazy', title: b.name, style: `height:${b.hoehe || 240}px` }) : null,
          b.text ? el('details', {}, el('summary', { text: t('typ.design.readme') }), markdown(b.text)) : null)))))
  }

  let loesenBereit = false
  async function zeichne() {
    const stand = await laden()
    fehlerZeigen(stand.fehler)
    const d = stand.design
    if (!d) {
      document.body.replaceChildren(el('main', { class: 'blatt' }, el('h1', { text: (stand.artefakt && stand.artefakt.titel) || t('typ.design.titel') }), el('p', { class: 'leise', text: t('typ.design.fehlt') })))
      return
    }
    document.title = d.name
    if (!d.tokens || typeof d.tokens !== 'object') d.tokens = {}
    const familie = schriften(d)
    const loesen = el('button', { class: 'knopf', title: t('typ.design.loesenTitel'), text: t('typ.design.loesen'), onclick: () => {
      if (!loesenBereit) { loesenBereit = true; loesen.textContent = t('typ.design.loesenSicher'); loesen.classList.add('haupt'); return }
      void aktion({ art: 'design-loesen', artefakt: window.coop.aid })
    } })
    const teile = [farben(d), schrift(d, familie), masse(d), bausteine(d),
      d.readme ? el('section', { id: 'markenbuch' }, el('h2', { text: t('typ.design.markenbuch') }), markdown(d.readme)) : null].filter(Boolean)
    const anderswo = (d.projekte || []).filter((x) => x.id !== window.coop.pid)
    const wurzel = el('main', { class: 'blatt weit ds' },
      el('header', { class: 'kopf-ds' },
        el('div', {}, el('h1', { text: d.name + (d.version ? ` ${d.version}` : '') }), el('p', { class: 'leise mono', text: d.pfad }),
          el('p', { class: 'leise', text: anderswo.length ? t('typ.design.auch', { liste: anderswo.map((x) => x.name).join(', ') }) : t('typ.design.nurHier') })),
        loesen),
      el('nav', { class: 'sprung' }, teile.map((s) => el('a', { href: `#${s.id}`, text: s.querySelector('h2').textContent }))),
      teile)
    const y = scrollY
    document.body.replaceChildren(wurzel)
    scrollTo(0, y)
  }

  let timer = null
  window.coop.beiAenderung(() => { clearTimeout(timer); timer = setTimeout(zeichne, 200) })
  zeichne()
})()
