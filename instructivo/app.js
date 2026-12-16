(() => {
  'use strict';
  const G = window.SS_GUIDE;
  const main = document.getElementById('main');
  if (!G || !main) {
    if (main) main.innerHTML = '<p class="empty">No se pudo cargar el contenido del instructivo (content.js).</p>';
    return;
  }

  const ADMIN_NAV = ['Reclamos', 'Planes', 'Rutas', 'Rutas generadas', 'Metricas', 'Usuarios', 'Municipios', 'Auditoria'];
  const roleById = Object.fromEntries(G.roles.map((r) => [r.id, r]));
  const STORAGE_KEY = 'smartservice-instructivo-rol';

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = (v) => esc(v)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[\[([^\]]+)\]\]/g, '<span class="ui">$1</span>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const slug = (v) => String(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const tone = (roleId) => `tone-${(roleById[roleId] || {}).tone || 'admin'}`;
  const roleTags = (roles) => (roles || []).map((r) => `<span class="tag role ${tone(r)}">${esc((roleById[r] || { label: r }).label)}</span>`).join('');
  const rolesAttr = (roles) => esc((roles || []).join(' '));

  /* ---------------------------------------------------------------- mocks */
  const bar = (title) => `<div class="mock-bar"><i></i><i></i><i></i><span>${esc(title)}</span></div>`;
  const label = '<div class="mock-label">Pantalla ilustrativa · datos de ejemplo</div>';
  const field = (f) => `<div class="field">${f.label ? `<label>${esc(f.label)}</label>` : ''}<div class="input ${esc(f.kind || '')}">${esc(f.value)}</div></div>`;
  const buttons = (list) => (list && list.length ? `<div class="btn-row">${list.map((b, i) => `<span class="btn${i ? ' ghost' : ''}">${esc(b)}</span>`).join('')}</div>` : '');

  const mocks = {
    chat: (m) => `${bar(m.title)}<div class="chat">${m.messages.map((msg) => `<div class="msg ${msg.side === 'user' ? 'user' : 'bot'}">${esc(msg.text)}${msg.buttons && msg.buttons.length ? `<div class="btns">${msg.buttons.map((b) => `<span>${esc(b)}</span>`).join('')}</div>` : ''}</div>`).join('')}</div>`,
    form: (m) => `${bar(m.title)}<div class="form"><h4>${esc(m.title)}</h4>${m.subtitle ? `<p class="sub">${esc(m.subtitle)}</p>` : ''}${(m.fields || []).map(field).join('')}${m.button ? `<span class="btn">${esc(m.button)}</span>` : ''}${m.result ? `<div class="result"><strong>${esc(m.result.title)}</strong>${(m.result.lines || []).map((l) => `<div>${esc(l)}</div>`).join('')}</div>` : ''}</div>`,
    panel: (m) => `${bar(`Panel municipal · ${m.title}`)}<div class="panel"><nav>${ADMIN_NAV.map((n) => `<span class="${n === m.nav ? 'on' : ''}">${esc(n)}</span>`).join('')}</nav><div class="content"><h4>${esc(m.title)}</h4>${m.kpis ? `<div class="kpis">${m.kpis.map(([l, v]) => `<div><small>${esc(l)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>` : ''}${m.filters ? `<div class="filters">${m.filters.map((f) => `<span>${esc(f)}</span>`).join('')}</div>` : ''}${m.columns ? `<table class="mini"><thead><tr>${m.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${(m.rows || []).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}</div></div>`,
    wizard: (m) => `${bar(m.title)}<div class="wizard"><div class="wsteps">${m.steps.map((s, i) => `<span class="${i === m.active ? 'on' : ''}">${esc(s)}</span>`).join('')}</div><strong>Validacion previa</strong><ul class="checks">${(m.checks || []).map(([l, v]) => `<li><span>${esc(l)}</span>${v === true ? '<b>✓ OK</b>' : `<b class="alt">${esc(v)}</b>`}</li>`).join('')}</ul></div>`,
    card: (m) => `${bar(m.title)}<div class="card"><div class="eyebrow"><span>${esc(m.eyebrow)}</span>${m.badge ? `<span class="badge">${esc(m.badge)}</span>` : ''}</div><h4>${esc(m.title)}</h4>${(m.lines || []).map((l) => `<p>${esc(l)}</p>`).join('')}${(m.fields || []).map(field).join('')}${(m.links || []).map((l) => `<span class="link">${esc(l)} ↗</span>`).join('')}${buttons(m.buttons)}</div>`
  };
  const mockHtml = (m) => (m && mocks[m.type] ? `<aside class="mock" aria-label="Pantalla ilustrativa: ${esc(m.title)}">${mocks[m.type](m)}${label}</aside>` : '');

  const tableHtml = (t) => `<div class="tbl-wrap"><table><thead><tr>${t.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${md(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${t.note ? `<p class="tbl-note">${md(t.note)}</p>` : ''}`;

  /* -------------------------------------------------------------- sections */
  const sectionHtml = (s) => {
    const facts = [s.where && `<span><b>Dónde:</b> ${md(s.where)}</span>`, s.permission && `<span><b>Permiso:</b> ${md(s.permission)}</span>`].filter(Boolean).join('');
    const callouts = [...(s.tips || []).map((t) => `<p class="callout tip">${md(t)}</p>`), ...(s.warnings || []).map((t) => `<p class="callout warn">${md(t)}</p>`)].join('');
    const left = `<div>${s.steps ? `<ol class="steps">${s.steps.map((st) => `<li><div><strong>${md(st.title)}</strong><p>${md(st.text)}</p></div></li>`).join('')}</ol>` : ''}${s.table ? tableHtml(s.table) : ''}${callouts ? `<div class="callouts">${callouts}</div>` : ''}</div>`;
    return `<section class="guide" id="${esc(s.id)}" data-roles="${rolesAttr(s.roles)}" data-search>
      <div class="guide-head">${s.core ? `<span class="tag">${esc(s.core)}</span>` : ''}<h3>${md(s.title)}</h3>${roleTags(s.roles)}</div>
      ${s.summary ? `<p class="guide-summary">${md(s.summary)}</p>` : ''}
      ${facts ? `<div class="facts">${facts}</div>` : ''}
      <div class="guide-body${s.mock ? ' has-mock' : ''}">${left}${mockHtml(s.mock)}</div>
    </section>`;
  };

  const groups = [];
  G.sections.forEach((s) => {
    let g = groups.find((x) => x.name === s.group);
    if (!g) groups.push((g = { name: s.group, id: `grupo-${slug(s.group)}`, sections: [] }));
    g.sections.push(s);
  });
  groups.forEach((g) => {
    g.roles = [...new Set(g.sections.flatMap((s) => s.roles))];
    g.toneRole = g.roles.length === 1 ? g.roles[0] : (g.roles.includes('admin') ? 'admin' : g.roles[0]);
  });

  const hero = `<section id="inicio" class="intro">
    <div class="hero">
      <div>
        <p class="kicker">SmartService · Gestión inteligente de reclamos municipales</p>
        <h1>${esc(G.meta.title)}</h1>
        <p class="lead">${md(G.meta.subtitle)}</p>
        <p class="meta">${esc(G.meta.updated)} · ${esc(G.meta.author)}</p>
      </div>
      <div class="how"><strong>Cómo usar esta guía</strong><ul>
        <li>Elegí tu rol para ver solo lo que te corresponde.</li>
        <li>Los botones de la aplicación aparecen así: <span class="ui">Comenzar ruta</span>.</li>
        <li>Las pantallas de la derecha son ilustrativas, con datos de ejemplo.</li>
        <li>Buscá con <code>/</code> o <code>Ctrl</code>+<code>K</code>. Imprimí o guardá en PDF desde <b>Imprimir</b>.</li>
      </ul></div>
    </div>
    <div class="roles">${G.roles.map((r) => `<button type="button" class="role-card ${tone(r.id)}" data-role="${esc(r.id)}" aria-pressed="false"><small>${esc(r.access)}</small><strong>${esc(r.label)}</strong><span>${md(r.summary)}</span></button>`).join('')}</div>
    <div class="circuit" data-search>${G.circuit.map((c) => `<div data-roles="${rolesAttr(c.roles)}"><b>${esc(c.core)}</b><strong>${esc(c.title)}</strong><p>${md(c.text)}</p></div>`).join('')}</div>
  </section>`;

  const groupsHtml = groups.map((g) => `<div class="group" id="${g.id}" data-roles="${rolesAttr(g.roles)}">
    <div class="group-head ${tone(g.toneRole)}"><span class="dot"></span><h2>${esc(g.name)}</h2><span class="count">${g.sections.length} ${g.sections.length === 1 ? 'tema' : 'temas'}</span></div>
    ${g.sections.map(sectionHtml).join('')}
  </div>`).join('');

  const allRoles = (G.troubleshooting || []).concat(G.faq || []);
  const extrasRoles = rolesAttr([...new Set(allRoles.flatMap((x) => x.roles || []))]);
  const extras = `<div class="group" id="problemas" data-roles="${extrasRoles}">
      <div class="group-head"><span class="dot"></span><h2>Problemas frecuentes</h2><span class="count">${G.troubleshooting.length} casos</span></div>
      <div class="trouble">${G.troubleshooting.map((t) => `<article data-roles="${rolesAttr(t.roles)}" data-search><h4>${md(t.problem)}</h4><p><b>Causa probable:</b> ${md(t.cause)}</p><p><b>Qué hacer:</b> ${md(t.fix)}</p><div class="tags">${roleTags(t.roles)}</div></article>`).join('')}</div>
    </div>
    <div class="group" id="preguntas" data-roles="${extrasRoles}">
      <div class="group-head"><span class="dot"></span><h2>Preguntas frecuentes</h2></div>
      <div class="faq">${G.faq.map((f) => `<details data-roles="${rolesAttr(f.roles)}" data-search><summary>${md(f.q)}</summary><p>${md(f.a)}</p></details>`).join('')}</div>
    </div>
    <div class="group" id="glosario">
      <div class="group-head"><span class="dot"></span><h2>Glosario</h2></div>
      <dl class="gloss" data-search>${G.glossary.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${md(d)}</dd>`).join('')}</dl>
    </div>
    <p class="empty hidden" id="no-results">No hay resultados para la búsqueda con el rol seleccionado.</p>`;

  main.innerHTML = hero + groupsHtml + extras;

  /* ------------------------------------------------------------------- TOC */
  const toc = document.getElementById('toc');
  toc.innerHTML = `<h4>Inicio</h4><a href="#inicio" data-target="inicio">Roles y circuito</a>`
    + groups.map((g) => `<h4 data-group="${g.id}">${esc(g.name)}</h4>${g.sections.map((s) => `<a href="#${esc(s.id)}" data-target="${esc(s.id)}">${md(s.title).replace(/<[^>]+>/g, '')}</a>`).join('')}`).join('')
    + `<h4>Ayuda</h4><a href="#problemas" data-target="problemas">Problemas frecuentes</a><a href="#preguntas" data-target="preguntas">Preguntas frecuentes</a><a href="#glosario" data-target="glosario">Glosario</a>`;

  /* ----------------------------------------------------------- role filter */
  const rolebar = document.getElementById('rolebar');
  rolebar.innerHTML = '<span>Ver como:</span><button type="button" data-role="" aria-pressed="true">Todos los roles</button>'
    + G.roles.map((r) => `<button type="button" class="${tone(r.id)}" data-role="${esc(r.id)}" aria-pressed="false">${esc(r.label)}</button>`).join('');

  const searchInput = document.getElementById('search');
  const searchCount = document.getElementById('search-count');
  let currentRole = '';
  let query = '';

  const matchesRole = (el) => {
    if (!currentRole) return true;
    const roles = (el.getAttribute('data-roles') || '').split(' ').filter(Boolean);
    return !roles.length || roles.includes(currentRole);
  };

  const originals = new Map();
  document.querySelectorAll('[data-search]').forEach((el) => originals.set(el, el.innerHTML));

  const highlight = (el, q) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const needle = q.toLowerCase();
    let hits = 0;
    nodes.forEach((node) => {
      const text = node.nodeValue;
      const lower = text.toLowerCase();
      if (!lower.includes(needle)) return;
      const frag = document.createDocumentFragment();
      let i = 0;
      let at;
      while ((at = lower.indexOf(needle, i)) !== -1) {
        frag.appendChild(document.createTextNode(text.slice(i, at)));
        const mark = document.createElement('mark');
        mark.textContent = text.slice(at, at + needle.length);
        frag.appendChild(mark);
        hits += 1;
        i = at + needle.length;
      }
      frag.appendChild(document.createTextNode(text.slice(i)));
      node.parentNode.replaceChild(frag, node);
    });
    return hits;
  };

  const apply = () => {
    const q = query.trim();
    let hits = 0;
    originals.forEach((html, el) => { el.innerHTML = html; });

    document.querySelectorAll('[data-search]').forEach((el) => {
      let visible = matchesRole(el);
      if (visible && q) {
        const n = highlight(el, q);
        hits += n;
        visible = n > 0;
      }
      el.classList.toggle('hidden', !visible);
      if (el.tagName === 'DETAILS') el.open = Boolean(q) && visible;
    });
    // Inner role-tagged blocks inside a searchable element (circuit cards) follow the role filter only.
    document.querySelectorAll('.circuit [data-roles]').forEach((el) => el.classList.toggle('dim', !matchesRole(el)));
    document.querySelectorAll('.role-card').forEach((el) => el.classList.remove('hidden'));

    document.querySelectorAll('.group').forEach((g) => {
      const items = g.querySelectorAll('[data-search]');
      const anyVisible = [...items].some((el) => !el.classList.contains('hidden'));
      g.classList.toggle('hidden', !anyVisible);
    });
    const intro = document.getElementById('inicio');
    intro.querySelector('.hero').classList.toggle('hidden', Boolean(q));
    intro.querySelector('.roles').classList.toggle('hidden', Boolean(q));

    toc.querySelectorAll('a[data-target]').forEach((a) => {
      const target = document.getElementById(a.dataset.target);
      a.classList.toggle('hidden', !target || target.classList.contains('hidden'));
    });
    toc.querySelectorAll('h4[data-group]').forEach((h) => {
      const g = document.getElementById(h.dataset.group);
      h.classList.toggle('hidden', !g || g.classList.contains('hidden'));
    });

    const anyGuide = [...document.querySelectorAll('.group')].some((g) => !g.classList.contains('hidden'));
    document.getElementById('no-results').classList.toggle('hidden', anyGuide);
    searchCount.textContent = q ? `${hits} ${hits === 1 ? 'coincidencia' : 'coincidencias'}` : '';
  };

  const setRole = (role, { scroll = false } = {}) => {
    currentRole = roleById[role] ? role : '';
    rolebar.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.role === currentRole)));
    document.querySelectorAll('.role-card').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.role === currentRole)));
    try { localStorage.setItem(STORAGE_KEY, currentRole); } catch (_) { /* storage unavailable */ }
    const url = new URL(location.href);
    if (currentRole) url.searchParams.set('rol', currentRole); else url.searchParams.delete('rol');
    history.replaceState(history.state, '', url);
    apply();
    if (scroll && currentRole) {
      const first = [...document.querySelectorAll('.group')].find((g) => !g.classList.contains('hidden'));
      if (first) first.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  rolebar.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-role]');
    if (b) setRole(b.dataset.role);
  });
  main.addEventListener('click', (e) => {
    const b = e.target.closest('.role-card');
    if (b) setRole(b.dataset.role === currentRole ? '' : b.dataset.role, { scroll: true });
  });

  let timer;
  searchInput.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { query = searchInput.value; apply(); }, 120);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { searchInput.value = ''; query = ''; apply(); searchInput.blur(); }
    if (e.key === 'Enter') {
      const m = main.querySelector('mark');
      if (m) m.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
    if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  });

  /* ------------------------------------------------------ scrollspy & misc */
  const links = new Map([...toc.querySelectorAll('a[data-target]')].map((a) => [a.dataset.target, a]));
  const observed = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  const visible = new Set();
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((en) => (en.isIntersecting ? visible.add(en.target.id) : visible.delete(en.target.id)));
    const current = observed.find((el) => visible.has(el.id));
    if (!current) return;
    links.forEach((a, id) => a.classList.toggle('is-current', id === current.id));
    const a = links.get(current.id);
    if (a && toc.scrollHeight > toc.clientHeight) {
      const r = a.getBoundingClientRect();
      const tr = toc.getBoundingClientRect();
      if (r.top < tr.top + 40 || r.bottom > tr.bottom - 40) a.scrollIntoView({ block: 'nearest' });
    }
  }, { rootMargin: '-130px 0px -55% 0px' });
  observed.forEach((el) => spy.observe(el));

  const up = document.getElementById('up');
  window.addEventListener('scroll', () => { up.hidden = window.scrollY < 600; }, { passive: true });
  up.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  let openedForPrint = [];
  document.getElementById('print').addEventListener('click', () => window.print());
  window.addEventListener('beforeprint', () => {
    openedForPrint = [...document.querySelectorAll('.faq details:not([open])')];
    openedForPrint.forEach((d) => { d.open = true; });
  });
  window.addEventListener('afterprint', () => { openedForPrint.forEach((d) => { d.open = false; }); openedForPrint = []; });

  let initial = new URL(location.href).searchParams.get('rol');
  if (initial === null) { try { initial = localStorage.getItem(STORAGE_KEY) || ''; } catch (_) { initial = ''; } }
  setRole(initial);
  if (location.hash) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) {
      if (target.classList.contains('hidden')) setRole('');
      requestAnimationFrame(() => target.scrollIntoView());
    }
  }

  window.SSGuide = { setRole, search: (q) => { searchInput.value = q; query = q; apply(); return searchCount.textContent; } };
})();
