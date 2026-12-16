/* SmartService · Defensa técnica — deck controller. */
(() => {
  'use strict';

  const R = window.SSRender;
  const trace = window.SS_TRACE;
  const $ = id => document.getElementById(id);
  const stage = $('slides');
  const frame = $('stage-frame');
  if (!R || !trace || !stage) {
    if (stage) stage.innerHTML = '<p style="padding:40px">No se pudo cargar el contenido de la presentación.</p>';
    return;
  }

  const CHANNEL = 'smartservice-defensa-tecnica-v1';
  const SYNC_KEY = `${CHANNEL}:slide`;
  const TIMER_KEY = `${CHANNEL}:timer`;
  const params = new URLSearchParams(location.search);
  const isPresenter = params.get('presenter') === '1';
  const source = Math.random().toString(36).slice(2);

  const slides = R.buildSlides();
  const total = slides.length;
  stage.innerHTML = slides.map((slide, index) => R.slideHtml(slide, index, total)).join('');
  const nodes = [...stage.querySelectorAll('.slide')];
  const byId = new Map(slides.map((slide, index) => [slide.id, index]));
  const fitted = new Set();
  let current = -1;

  const GROUPS = [
    { id: 'apertura', label: 'Apertura' },
    ...(trace.cores || []).map(core => ({ id: core.id, label: core.code })),
    ...(trace.transversal ? [{ id: trace.transversal.id, label: 'Transversal' }] : []),
    { id: 'cierre', label: 'Cierre' },
    { id: 'apendice', label: 'Apéndice' }
  ];

  /* ---------- Scaling ---------- */
  function scale() {
    const w = frame.clientWidth;
    const h = frame.clientHeight;
    if (!w || !h) return;
    const factor = Math.min(w / 1600, h / 900);
    stage.style.transform = `translate(-50%,-50%) scale(${factor})`;
  }
  new ResizeObserver(scale).observe(frame);
  window.addEventListener('resize', scale);

  /* ---------- Auto-fit ---------- */
  const overflowing = slide => {
    const body = slide.querySelector('.slide-body');
    if (body && body.scrollHeight > body.clientHeight + 2) return true;
    return [...slide.querySelectorAll('.fit-check')].some(el => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2);
  };
  function fit(index) {
    const node = nodes[index];
    if (!node || fitted.has(index)) return;
    const wasActive = node.classList.contains('is-active');
    if (!wasActive) node.style.display = 'flex';
    node.classList.remove('fit-1', 'fit-2', 'fit-3');
    const clamp = () => window.SSRender && window.SSRender.clampSeqLabels(node);
    clamp();
    for (let level = 1; level <= 3 && overflowing(node); level++) {
      node.classList.remove('fit-1', 'fit-2', 'fit-3');
      node.classList.add(`fit-${level}`);
      clamp();
    }
    if (!wasActive) node.style.display = '';
    fitted.add(index);
  }
  window.addEventListener('beforeprint', () => nodes.forEach((_, i) => fit(i)));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitted.clear(); fit(current); });

  /* ---------- Navigation ---------- */
  function go(index, options = {}) {
    const next = Math.max(0, Math.min(total - 1, index));
    if (next === current && !options.force) return;
    if (current >= 0) nodes[current].classList.remove('is-active');
    current = next;
    const node = nodes[current];
    node.classList.add('is-active');
    fit(current);
    const slide = slides[current];
    const hash = `#/${slide.id}`;
    if (location.hash !== hash) history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
    updateChrome(slide);
    renderNotes();
    if (!options.silent) broadcast();
    if (!options.quiet) $('slide-announcement').textContent = `Diapositiva ${current + 1} de ${total}: ${plain(slide.title)}`;
  }
  const plain = text => String(text || '').replace(/[`*]/g, '');
  const next = () => go(current + 1);
  const previous = () => go(current - 1);
  const goId = id => { if (byId.has(id)) go(byId.get(id)); };

  function updateChrome(slide) {
    $('counter').textContent = `${R.pad(current + 1)} / ${R.pad(total)}`;
    $('current-section').textContent = slide.section;
    const percent = total > 1 ? Math.round((current / (total - 1)) * 100) : 100;
    $('progress-fill').style.width = `${percent}%`;
    document.querySelector('.progress-track').setAttribute('aria-valuenow', String(percent));
    $('previous').disabled = current === 0;
    $('next').disabled = current === total - 1;
    $('next').querySelector('[data-label]').textContent = current === total - 1 ? 'Fin' : 'Siguiente';
    const upcoming = slides[current + 1];
    $('presenter-next-title').textContent = upcoming ? `${upcoming.section} · ${plain(upcoming.title)}` : 'Fin de la presentación';
    document.title = `${plain(slide.title)} · SmartService — Defensa técnica`;
  }

  function fromHash() {
    const id = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    return byId.has(id) ? byId.get(id) : 0;
  }
  window.addEventListener('hashchange', () => go(fromHash()));

  stage.addEventListener('click', event => {
    const target = event.target.closest('[data-goto]');
    if (target && target.dataset.goto) goId(target.dataset.goto);
  });
  stage.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-goto][role=link]')) {
      event.preventDefault();
      goId(event.target.dataset.goto);
    }
  });

  /* ---------- Notes ---------- */
  function notesHtml(slide) {
    const n = slide.notes || {};
    const parts = [`<p class="notes-slide-label">${R.esc(slide.section)} · ${R.pad(current + 1)}/${R.pad(total)}</p><h3 class="notes-title">${R.md(slide.title)}</h3>`];
    if (n.say) parts.push(`<h3>Qué decir</h3><p class="note-say">${R.md(n.say)}</p>`);
    if ((n.points || []).length) parts.push(`<h3>Puntos a recorrer</h3><ul>${n.points.map(p => `<li>${R.md(p)}</li>`).join('')}</ul>`);
    if (n.q) parts.push(`<div class="note-qa"><strong>Si preguntan: ${R.md(n.q)}</strong><p>${R.md(n.a || '')}</p></div>`);
    if (n.transition) parts.push(`<p class="note-transition">${R.md(n.transition)}</p>`);
    if ((n.refs || []).length) parts.push(`<div class="note-refs">Archivos citados:<br>${n.refs.map(r => `<code>${R.esc(r)}</code>`).join('<br>')}</div>`);
    if (parts.length === 1) parts.push('<p>Diapositiva de apoyo: dejá que el diagrama hable y respondé sobre lo que el jurado señale.</p>');
    return parts.join('');
  }
  function renderNotes() {
    const panel = $('speaker-notes');
    if (panel.hidden || !slides[current]) return;
    $('notes-content').innerHTML = notesHtml(slides[current]);
    $('notes-content').scrollTop = 0;
    renderTiming();
  }
  function setNotes(open) {
    $('speaker-notes').hidden = !open;
    $('notes-toggle').setAttribute('aria-expanded', String(open));
    renderNotes();
    requestAnimationFrame(scale);
  }

  /* ---------- Presenter sync ---------- */
  let channel = null;
  try { channel = new BroadcastChannel(CHANNEL); } catch (error) { channel = null; }
  function broadcast() {
    const message = { type: 'slide', id: slides[current].id, source, at: Date.now() };
    if (channel) channel.postMessage(message);
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(message)); } catch (error) { /* storage unavailable */ }
  }
  function receive(message) {
    if (!message || message.source === source) return;
    if (message.type === 'slide' && byId.has(message.id)) go(byId.get(message.id), { silent: true });
    if (message.type === 'timer') { timer = { ...timer, ...message.timer }; paintTimer(); }
    if (message.type === 'blackout') setBlackout(message.on, true);
  }
  if (channel) channel.onmessage = event => receive(event.data);
  window.addEventListener('storage', event => {
    if (event.key === SYNC_KEY && event.newValue) { try { receive(JSON.parse(event.newValue)); } catch (error) { /* ignore */ } }
    if (event.key === TIMER_KEY && event.newValue) { try { timer = JSON.parse(event.newValue); paintTimer(); } catch (error) { /* ignore */ } }
  });
  function openPresenter() {
    const url = `${location.pathname}?presenter=1#/${slides[current].id}`;
    const win = window.open(url, 'smartservice-defensa-tecnica-expositor', 'width=1400,height=860');
    toast(win ? 'Vista del expositor abierta. Ambas ventanas avanzan juntas.' : 'El navegador bloqueó la ventana emergente. Permití pop-ups para este sitio.');
  }

  /* ---------- Timer ---------- */
  const budget = (trace.meta.durationMinutes || 30) * 60000;
  let timer = { running: false, startedAt: 0, elapsed: 0 };
  try { timer = { ...timer, ...JSON.parse(localStorage.getItem(TIMER_KEY) || '{}') }; } catch (error) { /* ignore */ }
  const elapsed = () => timer.elapsed + (timer.running ? Date.now() - timer.startedAt : 0);
  function saveTimer() {
    try { localStorage.setItem(TIMER_KEY, JSON.stringify(timer)); } catch (error) { /* ignore */ }
    if (channel) channel.postMessage({ type: 'timer', timer, source });
  }
  function toggleTimer() {
    timer = timer.running ? { running: false, startedAt: 0, elapsed: elapsed() } : { running: true, startedAt: Date.now(), elapsed: timer.elapsed };
    saveTimer();
    paintTimer();
  }
  function resetTimer() {
    timer = { running: false, startedAt: 0, elapsed: 0 };
    saveTimer();
    paintTimer();
  }
  const clock = ms => { const s = Math.floor(ms / 1000); return `${R.pad(Math.floor(s / 60))}:${R.pad(s % 60)}`; };
  function paintTimer() {
    const ms = elapsed();
    $('timer-readout').textContent = clock(ms);
    const button = $('timer-toggle');
    button.setAttribute('aria-pressed', String(timer.running));
    button.setAttribute('aria-label', timer.running ? 'Pausar cronómetro' : 'Iniciar cronómetro');
    document.body.classList.toggle('over-time', ms > budget);
    renderTiming();
  }
  function renderTiming() {
    const box = $('presenter-timing');
    if (!box || $('speaker-notes').hidden) return;
    const main = slides.filter(s => !s.appendix).length;
    const position = Math.min(current + 1, main);
    const expected = budget * (position / main);
    const delta = elapsed() - expected;
    const state = !timer.running && !timer.elapsed ? 'Cronómetro detenido' : delta > 60000 ? `Atrasado ${clock(delta)}` : delta < -60000 ? `Adelantado ${clock(-delta)}` : 'En tiempo';
    box.textContent = slides[current].appendix ? `Apéndice · fuera del tiempo de exposición · ${clock(elapsed())}` : `${clock(elapsed())} de ${clock(budget)} · ${state}`;
  }
  setInterval(() => { if (timer.running) paintTimer(); }, 1000);

  /* ---------- Overview & search ---------- */
  const searchIndex = slides.map((slide, index) => {
    const notes = slide.notes || {};
    const text = [slide.title, slide.subtitle, slide.section, slide.source, notes.say, (notes.points || []).join(' '), notes.q, notes.a, (notes.refs || []).join(' ')].join(' ');
    const body = nodes[index].querySelector('.slide-body').textContent;
    return { index, haystack: normalize(`${text} ${body}`), refs: [...nodes[index].querySelectorAll('.ref, .step-sig, code')].map(el => el.textContent.trim()).filter(Boolean) };
  });
  function normalize(value) { return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  let activeGroup = 'all';
  function renderFilters() {
    const buttons = [{ id: 'all', label: 'Todo' }, ...GROUPS].filter(g => g.id === 'all' || slides.some(s => s.group === g.id));
    $('overview-filters').innerHTML = buttons.map(g => `<button type="button" data-group="${g.id}" aria-pressed="${g.id === activeGroup}">${R.esc(g.label)}</button>`).join('');
  }
  function renderOverview() {
    const query = normalize($('overview-search').value.trim());
    const terms = query.split(/\s+/).filter(Boolean);
    let html = '';
    let count = 0;
    GROUPS.forEach(group => {
      if (activeGroup !== 'all' && activeGroup !== group.id) return;
      const items = slides.map((slide, index) => ({ slide, index })).filter(({ slide, index }) => slide.group === group.id && terms.every(t => searchIndex[index].haystack.includes(t)));
      if (!items.length) return;
      html += `<h3 class="overview-group-title">${R.esc(group.label)}</h3>`;
      items.forEach(({ slide, index }) => {
        count++;
        const match = terms.length ? searchIndex[index].refs.find(r => terms.some(t => normalize(r).includes(t))) : '';
        html += `<button type="button" class="overview-item" data-index="${index}" aria-current="${index === current}"><small>${R.pad(index + 1)} · ${R.esc(slide.section)}</small><strong>${R.md(slide.title)}</strong>${match ? `<span class="overview-match">${R.esc(match.slice(0, 120))}</span>` : ''}</button>`;
      });
    });
    $('overview-list').innerHTML = count ? html : '<p class="overview-empty">Sin resultados. Probá con un archivo (<code>reclamos.service</code>), un subject (<code>routing.</code>) o un concepto (<code>idempotencia</code>).</p>';
  }
  function openOverview() {
    const dialog = $('overview-dialog');
    renderFilters();
    renderOverview();
    if (!dialog.open) dialog.showModal();
    $('overview-search').focus();
    $('overview-search').select();
    const active = $('overview-list').querySelector('[aria-current=true]');
    if (active && !$('overview-search').value) active.scrollIntoView({ block: 'center' });
  }
  $('overview-search').addEventListener('input', renderOverview);
  $('overview-search').addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      const first = $('overview-list').querySelector('.overview-item');
      if (first) { go(Number(first.dataset.index)); $('overview-dialog').close(); }
    }
  });
  $('overview-filters').addEventListener('click', event => {
    const button = event.target.closest('[data-group]');
    if (!button) return;
    activeGroup = button.dataset.group;
    renderFilters();
    renderOverview();
  });
  $('overview-list').addEventListener('click', event => {
    const item = event.target.closest('[data-index]');
    if (!item) return;
    go(Number(item.dataset.index));
    $('overview-dialog').close();
  });

  /* ---------- Misc UI ---------- */
  let toastTimer = 0;
  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
  }
  function setBlackout(on, remote) {
    $('blackout').hidden = !on;
    if (!remote && channel) channel.postMessage({ type: 'blackout', on, source });
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => toast('El navegador no permitió pantalla completa.'));
  }
  const openDocument = () => { location.href = `relevamiento.html#${slides[current].anchor || ''}`; };

  $('next').addEventListener('click', next);
  $('previous').addEventListener('click', previous);
  $('notes-toggle').addEventListener('click', () => setNotes($('speaker-notes').hidden));
  $('notes-close').addEventListener('click', () => setNotes(false));
  $('presenter-toggle').addEventListener('click', openPresenter);
  $('overview-toggle').addEventListener('click', openOverview);
  $('overview-close').addEventListener('click', () => $('overview-dialog').close());
  $('help-toggle').addEventListener('click', () => $('help-dialog').showModal());
  $('help-close').addEventListener('click', () => $('help-dialog').close());
  $('fullscreen-toggle').addEventListener('click', toggleFullscreen);
  $('timer-toggle').addEventListener('click', toggleTimer);
  $('timer-reset').addEventListener('click', resetTimer);
  $('blackout').addEventListener('click', () => setBlackout(false));
  document.querySelector('.app-brand').addEventListener('click', event => { event.preventDefault(); go(0); });
  ['overview-dialog', 'help-dialog'].forEach(id => {
    $(id).addEventListener('click', event => { if (event.target === $(id)) $(id).close(); });
    $(id).addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); $(id).close(); } });
  });

  const coreKeys = (trace.cores || []).map(core => core.id);
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const typing = event.target.closest('input, textarea, select, [contenteditable=true]');
    if (typing || document.querySelector('dialog[open]')) return;
    const key = event.key;
    if (!$('blackout').hidden) {
      if (['b', 'B', 'Escape', '.'].includes(key)) { event.preventDefault(); setBlackout(false); }
      return;
    }
    const actions = {
      ArrowRight: next, ArrowDown: next, PageDown: next, ' ': next, Enter: next,
      ArrowLeft: previous, ArrowUp: previous, PageUp: previous, Backspace: previous,
      Home: () => go(0), End: () => go(slides.filter(s => !s.appendix).length - 1),
      f: toggleFullscreen, n: () => setNotes($('speaker-notes').hidden), p: openPresenter, o: openOverview,
      d: openDocument, b: () => setBlackout(true), '.': () => setBlackout(true), '?': () => $('help-dialog').showModal(),
      t: () => trace.transversal && goId(trace.transversal.id),
      Escape: () => { if (!$('speaker-notes').hidden && !isPresenter) setNotes(false); }
    };
    if (/^[1-9]$/.test(key) && coreKeys[Number(key) - 1]) { event.preventDefault(); goId(coreKeys[Number(key) - 1]); return; }
    if (key === 'Enter' && event.target.closest('button, a, [role=link]')) return;
    if (key === ' ' && event.target.closest('button, a')) return;
    const action = actions[key] || actions[key.toLowerCase()];
    if (action) { event.preventDefault(); action(); }
  });

  let touchX = 0;
  let touchY = 0;
  frame.addEventListener('touchstart', event => { touchX = event.touches[0].clientX; touchY = event.touches[0].clientY; }, { passive: true });
  frame.addEventListener('touchend', event => {
    const dx = event.changedTouches[0].clientX - touchX;
    const dy = event.changedTouches[0].clientY - touchY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) (dx < 0 ? next : previous)();
  }, { passive: true });

  /* ---------- Start ---------- */
  if (isPresenter) {
    document.body.classList.add('presenter-mode');
    setNotes(true);
  }
  scale();
  go(fromHash(), { force: true, silent: true, quiet: true });
  paintTimer();
  window.SSDeck = { go, goId, slides, nodes, fit, get current() { return current; } };
})();
