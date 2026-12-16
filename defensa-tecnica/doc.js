/* SmartService · Relevamiento (document mode) built from the same content.js as the deck. */
(() => {
  'use strict';

  const R = window.SSRender;
  const trace = window.SS_TRACE;
  const main = document.getElementById('doc-main');
  const toc = document.getElementById('doc-toc');
  if (!R || !trace || !main) {
    if (main) main.innerHTML = '<p class="doc-empty">No se pudo cargar el contenido del relevamiento.</p>';
    return;
  }

  const sections = [...(trace.cores || []), ...(trace.transversal ? [trace.transversal] : [])];
  const slides = R.buildSlides();
  const slideFor = anchor => (slides.find(s => s.anchor === anchor || s.id === anchor) || {}).id;
  const deckLink = (anchor, label = 'Ver en la presentación →') => {
    const id = slideFor(anchor);
    return id ? `<a class="doc-deck-link" href="index.html#/${R.esc(id)}">${label}</a>` : '';
  };
  const stepCount = core => (core.phases || []).reduce((sum, p) => sum + (p.steps || []).length, 0);

  /* ---------- Intro ---------- */
  function introHtml() {
    const m = trace.meta;
    const cards = sections.map(core => `<a class="doc-card" href="#${R.esc(core.id)}"><b>${R.esc(core.code)}</b><strong>${R.esc(core.title)}</strong><span>${R.md(core.tagline)}</span><span class="doc-card-stats">${(core.phases || []).length} fases · ${stepCount(core)} pasos · ${(core.errors || []).length} caminos de error</span></a>`).join('');
    const callouts = (m.legendCallouts || []).map(c => `<div><strong>${R.esc(c.title)}</strong>${R.md(c.text)}</div>`).join('');
    const arch = trace.architecture ? `<section class="doc-block" id="arquitectura" data-group="inicio"><div class="doc-block-title"><span class="doc-eyebrow">Arquitectura</span><h3>${R.md(trace.architecture.title)}</h3>${deckLink('arquitectura')}</div><p>${R.md(trace.architecture.subtitle || '')}</p><div class="doc-fig">${archHtml(trace.architecture)}</div></section>` : '';
    return `<section id="inicio" data-group="inicio" class="doc-intro"><div class="doc-kicker">${R.esc(m.kicker)}</div><h1>${R.md(m.title)}</h1><p class="doc-lead">${R.md(m.docLead || m.subtitle)}</p><div class="doc-meta">${(m.tags || []).map(t => `<span class="chip svc svc-${t.tone || 'ext'}">${R.esc(t.label)}</span>`).join('')}</div><p style="color:var(--muted);font-size:14px">${R.esc(m.author)} · ${R.esc(m.career)} · ${R.esc(m.date)}</p><div class="doc-cards">${cards}</div><div class="doc-block-title" style="margin-top:28px"><span class="doc-eyebrow">Método</span><h3>Cómo leer el relevamiento</h3></div><div class="doc-callouts">${callouts}</div></section>${arch}`;
  }
  function archHtml(arch) {
    const box = item => `<div class="arch-box ${R.svcClass(item.key)}${item.main ? ' main' : ''}"><strong>${R.esc(item.title || R.service(item.key).label)}</strong><span>${R.md(item.text || '')}</span>${item.db ? `<span class="arch-db">${R.esc(item.db)}</span>` : ''}</div>`;
    return `<div class="arch"><div class="arch-row clients">${arch.clients.map(box).join('')}</div><div class="arch-row edge">${arch.edge.map(box).join('')}</div><div class="arch-bus">NATS <span>${R.esc(arch.bus)}</span></div><div class="arch-row services">${arch.services.map(box).join('')}</div></div>`;
  }

  /* ---------- One CORE ---------- */
  function coreHtml(core) {
    const total = stepCount(core);
    const facts = (core.facts || []).map(f => `<div class="core-fact"><span class="label">${R.esc(f.label)}</span>${Array.isArray(f.items) ? (f.chips ? `<span class="chips">${f.items.map(R.chip).join('')}</span>` : `<ul>${f.items.map(i => `<li>${R.esc(i)}</li>`).join('')}</ul>`) : `<p>${R.md(f.text)}</p>`}</div>`).join('');
    let html = `<section class="doc-core" id="${R.esc(core.id)}" data-group="${R.esc(core.id)}"><header class="doc-core-head"><div><span class="doc-code">${R.esc(core.code)}</span><h2>${R.md(core.title)}</h2><p>${R.md(core.tagline)}</p>${core.objective ? `<p>${R.md(core.objective)}</p>` : ''}<div class="core-stats"><div><strong>${(core.phases || []).length}</strong><span>fases</span></div><div><strong>${total}</strong><span>pasos</span></div><div><strong>${(core.errors || []).length}</strong><span>errores</span></div></div></div><div class="core-facts">${facts}</div></header>`;

    (core.sequence || []).forEach((seq, s) => {
      const list = (seq.messages || []).map(m => `<li>${R.chip(m.from)} → ${R.chip(m.to)} ${R.md(m.label)}${m.phase ? ` · <a href="#${R.esc(m.phase)}">fase</a>` : ''}</li>`).join('');
      html += `<section class="doc-block" id="${R.esc(core.id)}-secuencia-${s + 1}" data-search><div class="doc-block-title"><span class="doc-eyebrow">Secuencia</span><h3>${R.md(seq.title)}</h3>${deckLink(`${core.id}-secuencia-${s + 1}`) || deckLink(`${core.id}-secuencia-${s + 1}-1`)}</div>${seq.subtitle ? `<p>${R.md(seq.subtitle)}</p>` : ''}<div class="doc-fig">${R.sequenceHtml(seq, { resolve: id => id })}</div><ol class="doc-seq-list">${list}</ol></section>`;
    });

    let counter = 0;
    html += `<section class="doc-block" id="${R.esc(core.id)}-fases"><div class="doc-block-title"><span class="doc-eyebrow">Circuito</span><h3>Fases y pasos, en orden de ejecución</h3></div>`;
    (core.phases || []).forEach((phase, index) => {
      const from = counter + 1;
      const steps = (phase.steps || []).map(step => R.stepHtml(step, ++counter).replace('<article class="step', '<article data-search class="step')).join('');
      const notes = phase.notes || {};
      const note = notes.say || notes.q ? `<div class="doc-note" data-search>${notes.say ? `<b>Para la defensa:</b> ${R.md(notes.say)}` : ''}${notes.q ? `<p><b>Si preguntan:</b> ${R.md(notes.q)} — ${R.md(notes.a || '')}</p>` : ''}</div>` : '';
      html += `<section class="doc-phase" id="${R.esc(phase.id)}"><div class="doc-phase-head"><span class="doc-phase-n">FASE ${index + 1}</span><div style="flex:1"><h3 class="doc-h3">${R.md(phase.title)}</h3><p class="doc-phase-lead">${R.md(phase.lead || '')} <span style="color:#8a9a92;font-size:13px">· pasos ${R.pad(from)}–${R.pad(counter)}</span></p></div>${deckLink(phase.id)}</div><div class="doc-phase-grid${phase.code ? ' has-code' : ''}"><div class="steps">${steps}</div>${phase.code ? `<div data-search>${R.codeBlock(phase.code)}</div>` : ''}</div>${note}</section>`;
    });
    html += '</section>';

    (core.tables || []).forEach((table, t) => {
      const id = `${core.id}-${table.id || `tabla-${t + 1}`}`;
      html += `<section class="doc-block" id="${R.esc(id)}" data-search><div class="doc-block-title"><span class="doc-eyebrow">Contrato</span><h3>${R.md(table.title)}</h3>${deckLink(id) || deckLink(`${id}-1`)}</div>${table.subtitle ? `<p>${R.md(table.subtitle)}</p>` : ''}${R.tableHtml(table)}</section>`;
    });
    (core.stateMachines || []).forEach((sm, m) => {
      const id = `${core.id}-${sm.id || `estados-${m + 1}`}`;
      const list = sm.list ? `<div class="sm-list">${sm.list.map(item => `<div>${item.title ? `<h3>${R.esc(item.title)}</h3>` : ''}<p>${R.md(item.text)}</p>${item.ref ? R.ref(item.ref) : ''}</div>`).join('')}</div>` : '';
      html += `<section class="doc-block" id="${R.esc(id)}" data-search><div class="doc-block-title"><span class="doc-eyebrow">Estados</span><h3>${R.md(sm.title)}</h3>${deckLink(id)}</div>${sm.subtitle ? `<p>${R.md(sm.subtitle)}</p>` : ''}<div class="doc-fig sage"><div class="sm-wrap${list ? ' with-list' : ''}">${R.stateSvg(sm)}${list}</div></div>${sm.source ? `<p class="tbl-note">${R.md(sm.source)}</p>` : ''}</section>`;
    });
    if ((core.patterns || []).length) html += `<section class="doc-block" id="${R.esc(core.id)}-patrones"><div class="doc-block-title"><span class="doc-eyebrow">Diseño</span><h3>Patrones aplicados</h3>${deckLink(`${core.id}-patrones`)}</div>${core.patternsLead ? `<p>${R.md(core.patternsLead)}</p>` : ''}<div class="pattern-grid">${core.patterns.map(p => R.patternHtml(p).replace('<article class="pattern', '<article data-search class="pattern')).join('')}</div></section>`;
    if ((core.errors || []).length) html += `<section class="doc-block" id="${R.esc(core.id)}-errores"><div class="doc-block-title"><span class="doc-eyebrow">Bordes</span><h3>Caminos de error y casos borde</h3>${deckLink(`${core.id}-errores`)}</div>${core.errorsLead ? `<p>${R.md(core.errorsLead)}</p>` : ''}<div class="err-list">${core.errors.map(e => R.errorHtml(e).replace('<div class="err"', '<div data-search class="err"')).join('')}</div></section>`;
    if ((core.extra || []).length) core.extra.forEach((block, b) => {
      html += `<section class="doc-block" id="${R.esc(core.id)}-extra-${b + 1}" data-search><div class="doc-block-title"><span class="doc-eyebrow">${R.esc(block.eyebrow || 'Detalle')}</span><h3>${R.md(block.title)}</h3></div>${(block.paragraphs || []).map(p => `<p>${R.md(p)}</p>`).join('')}</section>`;
    });
    if ((core.qa || []).length) html += `<section class="doc-block" id="${R.esc(core.id)}-preguntas"><div class="doc-block-title"><span class="doc-eyebrow">Jurado</span><h3>Preguntas probables</h3>${deckLink(`${core.id}-preguntas`)}</div><div class="qa-grid">${core.qa.map(q => R.qaHtml(q).replace('<article class="qa', '<article data-search class="qa')).join('')}</div></section>`;
    return `${html}</section>`;
  }

  function appendixHtml() {
    const tables = trace.appendix || [];
    if (!tables.length) return '';
    return `<section class="doc-core" id="apendice" data-group="apendice"><header class="doc-core-head"><div><span class="doc-code">APÉNDICE</span><h2>Referencias rápidas</h2><p>Variables de entorno (solo nombres; los valores nunca se publican), glosario y tablas de consulta.</p></div><div></div></header>${tables.map(table => `<section class="doc-block" id="${R.esc(table.id)}" data-search><div class="doc-block-title"><span class="doc-eyebrow">Referencia</span><h3>${R.md(table.title)}</h3></div>${table.subtitle ? `<p>${R.md(table.subtitle)}</p>` : ''}${R.tableHtml(table)}</section>`).join('')}</section>`;
  }

  main.innerHTML = introHtml() + sections.map(coreHtml).join('') + appendixHtml() + '<p id="doc-empty" class="doc-empty doc-hidden">Sin coincidencias. Probá con un archivo, una clase, un subject NATS o un estado.</p>';
  const clampSeq = () => R.clampSeqLabels && R.clampSeqLabels(main);
  requestAnimationFrame(clampSeq);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(clampSeq);
  let clampTimer;
  window.addEventListener('resize', () => { clearTimeout(clampTimer); clampTimer = setTimeout(clampSeq, 150); });

  /* ---------- TOC ---------- */
  toc.innerHTML = `<a href="#inicio">Inicio</a>${trace.architecture ? '<a href="#arquitectura">Arquitectura</a>' : ''}${sections.map(core => {
    let counter = 0;
    const phases = (core.phases || []).map((p, i) => { const from = counter + 1; counter += (p.steps || []).length; return `<a class="toc-phase" href="#${R.esc(p.id)}"><small>${i + 1}</small>${R.esc(p.title)} <small>(${R.pad(from)}–${R.pad(counter)})</small></a>`; }).join('');
    const subs = [
      ...(core.sequence || []).map((s, i) => [`${core.id}-secuencia-${i + 1}`, 'Secuencia']),
      ...(core.tables || []).map((t, i) => [`${core.id}-${t.id || `tabla-${i + 1}`}`, t.title]),
      ...(core.stateMachines || []).map((m, i) => [`${core.id}-${m.id || `estados-${i + 1}`}`, m.title]),
      ...((core.patterns || []).length ? [[`${core.id}-patrones`, 'Patrones']] : []),
      ...((core.errors || []).length ? [[`${core.id}-errores`, 'Errores y bordes']] : []),
      ...((core.qa || []).length ? [[`${core.id}-preguntas`, 'Preguntas probables']] : [])
    ];
    const [seq, ...rest] = subs;
    return `<a class="toc-core" href="#${R.esc(core.id)}">${R.esc(core.code)} · ${R.esc(core.shortTitle || core.title)}</a>${seq && seq[1] === 'Secuencia' ? `<a class="toc-sub" href="#${R.esc(seq[0])}">Secuencia</a>` : ''}${phases}${(seq && seq[1] !== 'Secuencia' ? [seq, ...rest] : rest).map(([id, label]) => `<a class="toc-sub" href="#${R.esc(id)}">${R.md(label)}</a>`).join('')}`;
  }).join('')}${(trace.appendix || []).length ? '<a class="toc-core" href="#apendice">Apéndice</a>' : ''}`;

  /* ---------- Filters ---------- */
  const filters = document.getElementById('doc-filters');
  let group = 'all';
  const groups = [{ id: 'all', label: 'Todo' }, ...sections.map(c => ({ id: c.id, label: c.transversal ? 'Transversal' : c.code })), ...((trace.appendix || []).length ? [{ id: 'apendice', label: 'Apéndice' }] : [])];
  function paintFilters() {
    filters.innerHTML = groups.map(g => `<button type="button" data-group="${g.id}" aria-pressed="${g.id === group}">${R.esc(g.label)}</button>`).join('');
  }
  filters.addEventListener('click', event => {
    const button = event.target.closest('[data-group]');
    if (!button) return;
    group = button.dataset.group;
    paintFilters();
    apply();
    window.scrollTo({ top: 0 });
  });
  paintFilters();

  /* ---------- Search with highlight ---------- */
  const normalize = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const input = document.getElementById('doc-search');
  const count = document.getElementById('doc-search-count');
  const items = [...main.querySelectorAll('[data-search]')];
  items.forEach(el => { el.dataset.text = normalize(el.textContent); });

  function clearMarks() {
    main.querySelectorAll('mark').forEach(mark => mark.replaceWith(document.createTextNode(mark.textContent)));
    main.normalize();
  }
  function mark(el, terms) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: node => node.parentElement.closest('svg, script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const targets = [];
    while (walker.nextNode()) targets.push(walker.currentNode);
    targets.forEach(node => {
      const text = node.nodeValue;
      const norm = normalize(text);
      const ranges = [];
      terms.forEach(term => { let i = norm.indexOf(term); while (i !== -1) { ranges.push([i, i + term.length]); i = norm.indexOf(term, i + term.length); } });
      if (!ranges.length) return;
      ranges.sort((a, b) => a[0] - b[0]);
      const frag = document.createDocumentFragment();
      let last = 0;
      ranges.forEach(([a, b]) => {
        if (a < last) return;
        frag.appendChild(document.createTextNode(text.slice(last, a)));
        const m = document.createElement('mark');
        m.textContent = text.slice(a, b);
        frag.appendChild(m);
        last = b;
      });
      frag.appendChild(document.createTextNode(text.slice(last)));
      node.replaceWith(frag);
    });
  }

  function apply() {
    clearMarks();
    const terms = normalize(input.value.trim()).split(/\s+/).filter(t => t.length > 1);
    main.querySelectorAll('.doc-hidden').forEach(el => el.classList.remove('doc-hidden'));
    if (group !== 'all') main.querySelectorAll(':scope > [data-group]').forEach(sec => sec.classList.toggle('doc-hidden', sec.dataset.group !== group));
    let hits = 0;
    if (terms.length) {
      items.forEach(el => {
        const scope = el.closest('[data-group]');
        if (scope && scope.classList.contains('doc-hidden')) return;
        if (terms.every(t => el.dataset.text.includes(t))) { hits++; mark(el, terms); } else el.classList.add('doc-hidden');
      });
      main.querySelectorAll('.doc-phase, .doc-block').forEach(b => { if (!b.matches('[data-search]') && !b.querySelector('[data-search]:not(.doc-hidden)')) b.classList.add('doc-hidden'); });
      main.querySelectorAll('.doc-core-head, .doc-intro').forEach(h => h.classList.add('doc-hidden'));
      main.querySelectorAll('.doc-core').forEach(c => { if (!c.querySelector('[data-search]:not(.doc-hidden)')) c.classList.add('doc-hidden'); });
    }
    const blocks = [...main.querySelectorAll('.doc-core')].filter(c => !c.classList.contains('doc-hidden')).length;
    document.getElementById('doc-empty').classList.toggle('doc-hidden', !terms.length || hits > 0);
    count.textContent = terms.length ? `${hits} ${hits === 1 ? 'coincidencia' : 'coincidencias'}${hits ? ` en ${blocks} ${blocks === 1 ? 'bloque' : 'bloques'}` : ''}` : '';
    clampSeq();
  }
  let debounce = 0;
  input.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(apply, 140); });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') { input.value = ''; apply(); }
    if (event.key === 'Enter') { const first = main.querySelector('mark'); if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  });
  document.addEventListener('keydown', event => {
    if (event.target.closest('input, textarea')) return;
    if (event.key === '/' || (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey))) { event.preventDefault(); input.focus(); input.select(); }
  });

  /* ---------- Sequence arrows jump to their phase ---------- */
  main.addEventListener('click', event => {
    const target = event.target.closest('[data-goto]');
    if (!target) return;
    const el = document.getElementById(target.dataset.goto);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); history.replaceState(null, '', `#${target.dataset.goto}`); }
  });

  /* ---------- Scrollspy, deck link, up button ---------- */
  const links = new Map([...toc.querySelectorAll('a')].map(a => [a.getAttribute('href').slice(1), a]));
  const deckButton = document.getElementById('doc-to-deck');
  const up = document.getElementById('doc-up');
  const watched = [...main.querySelectorAll('section[id]')].filter(s => links.has(s.id));
  let currentId = '';
  function spy() {
    let found = watched[0];
    for (const section of watched) {
      if (section.classList.contains('doc-hidden') || section.closest('.doc-hidden')) continue;
      if (section.getBoundingClientRect().top < 160) found = section; else break;
    }
    up.hidden = window.scrollY < 600;
    if (!found || found.id === currentId) return;
    currentId = found.id;
    links.forEach(a => a.classList.remove('is-current'));
    const link = links.get(currentId);
    if (link) {
      link.classList.add('is-current');
      const box = toc.getBoundingClientRect();
      const r = link.getBoundingClientRect();
      if (r.top < box.top || r.bottom > box.bottom) link.scrollIntoView({ block: 'nearest' });
    }
    const slide = slideFor(currentId);
    deckButton.href = slide ? `index.html#/${slide}` : 'index.html';
  }
  window.addEventListener('scroll', () => requestAnimationFrame(spy), { passive: true });
  up.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  document.getElementById('doc-print').addEventListener('click', () => window.print());

  if (location.hash) {
    const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
  }
  spy();
})();
