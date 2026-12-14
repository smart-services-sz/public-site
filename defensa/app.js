/* SmartService — controls for a self-contained, dependency-free presentation. */
(() => {
  'use strict';

  function initialize() {
    const deck = window.SMARTSERVICE_DECK;
    if (!deck || !Array.isArray(deck.slides) || !deck.slides.length) return;
    const slides = [...deck.slides].sort((a, b) => a.order - b.order);
    const main = slides.filter(slide => !slide.appendix);
    const appendix = slides.filter(slide => slide.appendix);
    const byId = new Map(slides.map(slide => [slide.id, slide]));
    const $ = id => document.getElementById(id);
    const elements = new Map([...document.querySelectorAll('#slides .slide')]
      .map(element => [element.dataset.slideId, element]));
    const presenter = new URLSearchParams(location.search).get('presenter') === '1';
    const scope = `smartservice-defensa:${location.pathname}`;
    const sender = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const storageKey = `${scope}:state`;
    const protocol = 'smartservice-deck-v1';
    const seen = new Map();
    let active = main[0] || slides[0];
    let notesOpen = presenter;
    let blackout = false;
    let timer = { accumulatedMs: 0, startedAt: null };
    let sequence = 0;
    let lastStateStamp = 0;
    let overviewFilter = 'all';
    let presenterWindow = null;
    let channel = null;
    let toastTimeout;
    let touchStart;
    let previousFocus = null;

    const normalize = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const formatTime = ms => {
      const seconds = Math.max(0, Math.floor(ms / 1000));
      return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    };
    const elapsed = () => timer.accumulatedMs + (timer.startedAt === null ? 0 : Math.max(0, Date.now() - timer.startedAt));
    const groupFor = slide => slide.appendix ? appendix : main;
    const groupIndex = () => groupFor(active).findIndex(slide => slide.id === active.id);
    const readHash = () => {
      try { return decodeURIComponent(location.hash.replace(/^#\/?/, '')); }
      catch (_) { return ''; }
    };
    const setText = (id, text) => { const node = $(id); if (node) node.textContent = text; };
    const labelButton = (id, text) => {
      const button = $(id);
      if (button) (button.querySelector('[data-label]') || button).textContent = text;
    };
    const toast = message => {
      const node = $('toast');
      if (!node) return;
      clearTimeout(toastTimeout);
      node.textContent = message;
      node.hidden = false;
      node.classList.add('is-visible');
      toastTimeout = setTimeout(() => { node.hidden = true; node.classList.remove('is-visible'); }, 4500);
    };

    function fit() {
      const frame = $('stage-frame');
      const canvas = $('slides');
      if (!frame || !canvas) return;
      const scale = Math.min(frame.clientWidth / 1600, frame.clientHeight / 900);
      if (scale > 0) {
        canvas.style.transform = `translate(-50%, -50%) scale(${scale})`;
        document.documentElement.style.setProperty('--deck-scale', scale);
      }
    }

    function appendText(parent, tag, className, text) {
      if (!text) return null;
      const node = document.createElement(tag);
      node.className = className;
      node.textContent = text;
      parent.appendChild(node);
      return node;
    }

    function renderNotes() {
      const container = $('notes-content');
      if (!container) return;
      container.replaceChildren();
      const notes = active.notes || {};
      appendText(container, 'p', 'notes-slide-label', `${active.appendix ? 'Apoyo' : 'Exposición'} ${String(groupIndex() + 1).padStart(2, '0')}`);
      appendText(container, 'h2', 'notes-title', active.title);
      appendText(container, 'p', 'note-opening', notes.opening);
      if (Array.isArray(notes.cues) && notes.cues.length) {
        appendText(container, 'h3', 'note-label', 'Para desarrollar');
        const list = document.createElement('ul');
        list.className = 'note-cues';
        notes.cues.forEach(cue => appendText(list, 'li', '', cue));
        container.appendChild(list);
      }
      if (notes.transition) {
        appendText(container, 'h3', 'note-label', 'Puente a la siguiente idea');
        appendText(container, 'p', 'note-transition', notes.transition);
      }
      if (notes.question || notes.answer) {
        const details = document.createElement('details');
        details.className = 'note-defense';
        appendText(details, 'summary', '', 'Si el jurado pregunta');
        appendText(details, 'p', 'note-question', notes.question);
        appendText(details, 'p', 'note-answer', notes.answer);
        container.appendChild(details);
      }
      appendText(container, 'p', 'note-caution', notes.caution);
      const source = active.source || {};
      const pages = Array.isArray(source.guidePages) ? source.guidePages.join(', ') : source.guidePages;
      const citation = [pages ? `Guía de estudio, páginas ${pages}.` : '', source.thesisPages ? `Referencias de la tesis citadas por la guía: ${source.thesisPages}.` : '', source.note || ''].filter(Boolean).join(' ');
      appendText(container, 'p', 'note-source', citation);
      container.scrollTop = 0;
      if ($('speaker-notes')) $('speaker-notes').scrollTop = 0;
    }

    function updateTimer() {
      const value = elapsed();
      setText('timer-readout', formatTime(value));
      const button = $('timer-toggle');
      if (button) {
        button.setAttribute('aria-label', timer.startedAt === null ? 'Iniciar o continuar cronómetro' : 'Pausar cronómetro');
        button.title = timer.startedAt === null ? 'Iniciar o continuar cronómetro' : 'Pausar cronómetro';
        button.classList.toggle('is-running', timer.startedAt !== null);
        button.setAttribute('aria-pressed', String(timer.startedAt !== null));
        button.dataset.running = String(timer.startedAt !== null);
        const label = button.querySelector('[data-timer-label]');
        if (label) label.textContent = timer.startedAt === null ? 'Iniciar' : 'Pausar';
      }
      document.body.classList.toggle('over-time', value >= (deck.durationMinutes || 23) * 60000);
      setText('presenter-timing', `Tiempo sugerido para esta idea: ${formatTime((active.duration || 60) * 1000)}. Objetivo total: ${deck.durationMinutes || 23} minutos.`);
    }

    function renderState() {
      elements.forEach((element, id) => {
        const current = id === active.id;
        element.classList.toggle('is-active', current);
        element.setAttribute('aria-hidden', String(!current));
        element.inert = !current;
      });
      const group = groupFor(active);
      const index = groupIndex();
      setText('counter', active.appendix ? `Apoyo ${String(index + 1).padStart(2, '0')} / ${String(appendix.length).padStart(2, '0')}` : `${String(index + 1).padStart(2, '0')} / ${String(main.length).padStart(2, '0')}`);
      setText('current-section', presenter && blackout ? 'Proyección en negro' : active.section || (active.appendix ? 'Preguntas' : 'SmartService'));
      const progress = ((index + 1) / group.length) * 100;
      if ($('progress-fill')) {
        $('progress-fill').style.width = `${progress}%`;
        $('progress-fill').closest('[role="progressbar"]')?.setAttribute('aria-valuenow', String(Math.round(progress)));
      }
      if ($('previous')) $('previous').disabled = !active.appendix && index === 0;
      labelButton('previous', active.appendix && index === 0 ? 'Volver al cierre' : 'Anterior');
      labelButton('next', index < group.length - 1 ? 'Siguiente' : active.appendix ? 'Volver al cierre' : 'Preguntas');
      setText('presenter-next-title', index < group.length - 1 ? group[index + 1].title : active.appendix ? (main[main.length - 1] || active).title : 'Preguntas del jurado');
      const blank = $('blackout');
      // Keep the speaker's cues readable while the projected window is black.
      if (blank) { blank.hidden = !blackout || presenter; blank.setAttribute('aria-hidden', String(!blackout || presenter)); }
      document.body.classList.toggle('blackout-active', blackout);
      document.body.dataset.currentSlide = active.id;
      renderNotes();
      updateTimer();
      document.title = `${presenter ? 'Expositor · ' : ''}${deck.title || 'SmartService'} — ${active.title}`;
      setText('slide-announcement', `${active.appendix ? 'Apoyo' : 'Diapositiva'} ${index + 1} de ${group.length}. ${active.title}`);
      document.dispatchEvent(new CustomEvent('presentationchange', { detail: { id: active.id, appendix: !!active.appendix } }));
    }

    function packet(type) {
      return { protocol, scope, sender, sequence: ++sequence, sentAt: Date.now(), type,
        state: { slideId: active.id, timer: { ...timer }, blackout } };
    }

    function transmit(type = 'state') {
      const message = packet(type);
      if (type === 'state') lastStateStamp = message.sentAt;
      try { if (channel) channel.postMessage(message); } catch (_) { /* Storage and opener remain available. */ }
      if (type === 'state') {
        try { localStorage.setItem(storageKey, JSON.stringify(message)); } catch (_) { /* file:// or privacy mode can forbid storage. */ }
      }
      const origin = location.protocol === 'file:' ? '*' : location.origin;
      try { if (presenter && window.opener && !window.opener.closed) window.opener.postMessage(message, origin); } catch (_) { /* Detached window. */ }
      try { if (presenterWindow && !presenterWindow.closed) presenterWindow.postMessage(message, origin); } catch (_) { /* Closed window. */ }
    }

    function receive(message) {
      if (!message || message.protocol !== protocol || message.scope !== scope || message.sender === sender) return;
      if (!Number.isFinite(message.sequence) || message.sequence <= (seen.get(message.sender) || 0)) return;
      seen.set(message.sender, message.sequence);
      if (message.type === 'hello') { if (!presenter) transmit(); return; }
      if (message.type !== 'state' || !message.state || !byId.has(message.state.slideId)) return;
      if (!Number.isFinite(message.sentAt) || message.sentAt < lastStateStamp) return;
      const remoteTimer = message.state.timer;
      if (!remoteTimer || !Number.isFinite(remoteTimer.accumulatedMs) || remoteTimer.accumulatedMs < 0 || (remoteTimer.startedAt !== null && !Number.isFinite(remoteTimer.startedAt))) return;
      lastStateStamp = message.sentAt;
      timer = { accumulatedMs: remoteTimer.accumulatedMs, startedAt: remoteTimer.startedAt };
      blackout = !!message.state.blackout;
      goTo(message.state.slideId, { broadcast: false });
    }

    function writeHash(id) {
      const hash = `#/${encodeURIComponent(id)}`;
      if (location.hash === hash) return;
      try { history.replaceState(null, '', `${location.pathname}${location.search}${hash}`); }
      catch (_) { location.hash = hash; }
    }

    function goTo(id, options = {}) {
      if (!byId.has(id)) return false;
      active = byId.get(id);
      renderState();
      if (options.updateHash !== false) writeHash(id);
      if (options.broadcast !== false) transmit();
      return true;
    }

    function next() {
      const group = groupFor(active);
      const index = groupIndex();
      if (index < group.length - 1) goTo(group[index + 1].id);
      else if (active.appendix && main.length) goTo(main[main.length - 1].id);
      else openOverview('appendix');
    }

    function previous() {
      const group = groupFor(active);
      const index = groupIndex();
      if (index > 0) goTo(group[index - 1].id);
      else if (active.appendix && main.length) goTo(main[main.length - 1].id);
    }

    function toggleNotes(force) {
      notesOpen = presenter || (typeof force === 'boolean' ? force : !notesOpen);
      document.body.classList.toggle('notes-open', notesOpen);
      const panel = $('speaker-notes');
      if (panel) { panel.hidden = !notesOpen; panel.setAttribute('aria-hidden', String(!notesOpen)); }
      if ($('notes-toggle')) $('notes-toggle').setAttribute('aria-expanded', String(notesOpen));
      requestAnimationFrame(fit);
    }

    function closeDialog(id) {
      const dialog = $(id);
      if (!dialog || !dialog.open) return;
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    }

    function openDialog(id) {
      const dialog = $(id);
      if (!dialog || dialog.open) return;
      previousFocus = document.activeElement;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else { dialog.setAttribute('open', ''); dialog.setAttribute('aria-modal', 'true'); }
    }

    function renderOverview() {
      const list = $('overview-list');
      if (!list) return;
      list.replaceChildren();
      const query = normalize($('overview-search')?.value || '');
      const filtered = slides.filter(slide => (overviewFilter === 'all' || !!slide.appendix === (overviewFilter === 'appendix')) && normalize([slide.title, slide.section, ...(slide.keywords || []), slide.notes?.question || ''].join(' ')).includes(query));
      let group = null;
      filtered.forEach(slide => {
        if (group !== !!slide.appendix) {
          group = !!slide.appendix;
          appendText(list, 'h3', 'overview-group-title', group ? 'Para las preguntas' : 'Exposición principal');
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `overview-item${slide.id === active.id ? ' is-current' : ''}`;
        button.dataset.slideId = slide.id;
        button.dataset.appendix = String(!!slide.appendix);
        if (slide.id === active.id) button.setAttribute('aria-current', 'true');
        const index = groupFor(slide).findIndex(item => item.id === slide.id);
        appendText(button, 'span', 'overview-number', `${slide.appendix ? 'A' : ''}${String(index + 1).padStart(2, '0')}`);
        appendText(button, 'strong', 'overview-title', slide.title);
        appendText(button, 'span', 'overview-section', slide.section || 'SmartService');
        appendText(button, 'span', 'overview-keywords', (slide.keywords || []).join(' / '));
        button.addEventListener('click', () => { closeDialog('overview-dialog'); goTo(slide.id); });
        list.appendChild(button);
      });
      if (!filtered.length) appendText(list, 'p', 'overview-empty', 'No hay diapositivas con esos términos. Probá otra palabra.');
      document.querySelectorAll('[data-overview-filter]').forEach(button => {
        const selected = button.dataset.overviewFilter === overviewFilter;
        button.classList.toggle('is-active', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
    }

    function openOverview(filter = 'all') {
      overviewFilter = ['all', 'main', 'appendix'].includes(filter) ? filter : 'all';
      if ($('overview-search')) $('overview-search').value = '';
      renderOverview();
      openDialog('overview-dialog');
      $('overview-search')?.focus({ preventScroll: true });
    }

    async function toggleFullscreen() {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
        else toast('Este navegador no ofrece pantalla completa. Podés usar F11.');
      } catch (_) { toast('No se pudo activar pantalla completa. Probá el botón o la tecla F11 del navegador.'); }
    }

    function openPresenter() {
      const url = new URL(location.href);
      url.searchParams.set('presenter', '1');
      url.hash = `/${active.id}`;
      // Both windows are our own document. Opener is a file:// fallback when channels are unavailable.
      presenterWindow = window.open(url.href, `smartservice-presenter-${location.pathname.replace(/[^a-z0-9]/gi, '-')}`, 'popup=yes,width=1450,height=950');
      if (!presenterWindow) { toast('El navegador bloqueó la ventana del expositor. Habilitá ventanas emergentes para esta presentación.'); return; }
      transmit();
      try { presenterWindow.focus(); } catch (_) { /* The browser may manage focus. */ }
    }

    function toggleTimer() {
      if (timer.startedAt === null) timer.startedAt = Date.now();
      else { timer.accumulatedMs = elapsed(); timer.startedAt = null; }
      updateTimer();
      transmit();
    }

    function resetTimer() {
      timer = { accumulatedMs: 0, startedAt: null };
      updateTimer();
      transmit();
      toast('Cronómetro reiniciado.');
    }

    function toggleBlackout(force) {
      blackout = typeof force === 'boolean' ? force : !blackout;
      renderState();
      transmit();
    }

    const onClick = (id, callback) => $(id)?.addEventListener('click', callback);
    onClick('previous', previous);
    onClick('next', next);
    onClick('notes-toggle', () => toggleNotes());
    onClick('notes-close', () => toggleNotes(false));
    onClick('overview-toggle', () => openOverview());
    onClick('overview-close', () => closeDialog('overview-dialog'));
    onClick('help-toggle', () => openDialog('help-dialog'));
    onClick('help-close', () => closeDialog('help-dialog'));
    onClick('presenter-toggle', openPresenter);
    onClick('fullscreen-toggle', toggleFullscreen);
    onClick('timer-toggle', toggleTimer);
    onClick('timer-reset', resetTimer);
    onClick('blackout', () => toggleBlackout(false));
    onClick('print-button', () => window.print());
    document.querySelector('.app-brand')?.addEventListener('click', event => {
      event.preventDefault();
      goTo((main[0] || slides[0]).id);
    });
    $('overview-search')?.addEventListener('input', renderOverview);

    if ($('overview-list')) {
      let filters = $('overview-filters');
      if (!filters) { filters = document.createElement('div'); filters.id = 'overview-filters'; $('overview-list').before(filters); }
      filters.classList.add('overview-filters');
      if (!filters.querySelector('[data-overview-filter]')) {
        [['all', 'Todo'], ['main', 'Exposición'], ['appendix', 'Preguntas']].forEach(([value, label]) => {
          const button = appendText(filters, 'button', '', label);
          button.type = 'button';
          button.dataset.overviewFilter = value;
        });
      }
      filters.querySelectorAll('[data-overview-filter]').forEach(button => button.addEventListener('click', () => { overviewFilter = button.dataset.overviewFilter; renderOverview(); }));
    }

    document.addEventListener('keydown', event => {
      if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
      const dialog = [$('overview-dialog'), $('help-dialog')].find(item => item?.open);
      if (event.key === 'Escape') {
        if (dialog) { event.preventDefault(); closeDialog(dialog.id); }
        else if (blackout) { event.preventDefault(); toggleBlackout(false); }
        else if (notesOpen && !presenter) { event.preventDefault(); toggleNotes(false); }
        return;
      }
      if (dialog || event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (event.target.closest?.('button, a') && [' ', 'Enter'].includes(event.key)) return;
      const key = event.key.toLowerCase();
      const actions = {
        arrowright: next, arrowdown: next, pagedown: next, ' ': next,
        arrowleft: previous, arrowup: previous, pageup: previous,
        home: () => goTo((main[0] || slides[0]).id),
        end: () => goTo((main[main.length - 1] || slides[slides.length - 1]).id),
        n: () => toggleNotes(), o: () => openOverview(), p: openPresenter,
        f: toggleFullscreen, b: () => toggleBlackout(), '?': () => openDialog('help-dialog')
      };
      if (actions[key]) {
        event.preventDefault();
        if (!event.repeat || key.startsWith('arrow') || key.startsWith('page')) actions[key]();
      }
    });

    const frame = $('stage-frame');
    frame?.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch' || event.target.closest?.('button, a, input, select, textarea')) return;
      touchStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
    });
    frame?.addEventListener('pointerup', event => {
      if (!touchStart || event.pointerId !== touchStart.id) return;
      const dx = event.clientX - touchStart.x;
      const dy = event.clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(dy) * 1.5) dx < 0 ? next() : previous();
    });
    frame?.addEventListener('pointercancel', () => { touchStart = null; });
    window.addEventListener('resize', fit);
    window.addEventListener('hashchange', () => { if (readHash() !== active.id) goTo(readHash(), { updateHash: false }); });
    if (window.ResizeObserver && frame) new ResizeObserver(fit).observe(frame);
    document.addEventListener('fullscreenchange', () => {
      $('fullscreen-toggle')?.setAttribute('aria-pressed', String(!!document.fullscreenElement));
      fit();
    });

    try { channel = new BroadcastChannel(scope); channel.addEventListener('message', event => receive(event.data)); } catch (_) { /* Offline and older browser fallback below. */ }
    window.addEventListener('storage', event => {
      if (event.key === storageKey && event.newValue) { try { receive(JSON.parse(event.newValue)); } catch (_) { /* Ignore invalid data. */ } }
    });
    window.addEventListener('message', event => {
      const trustedWindow = event.source === window.opener || event.source === presenterWindow;
      if (trustedWindow && (event.origin === location.origin || location.protocol === 'file:')) receive(event.data);
    });

    document.body.classList.toggle('presenter-mode', presenter);
    if (presenter) {
      if ($('notes-close')) $('notes-close').hidden = true;
      if ($('notes-toggle')) $('notes-toggle').disabled = true;
      if ($('presenter-toggle')) $('presenter-toggle').hidden = true;
    }
    toggleNotes(presenter);
    goTo(byId.has(readHash()) ? readHash() : active.id, { broadcast: false });
    fit();
    setInterval(updateTimer, 250);
    if (presenter) {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
        if (saved && Date.now() - saved.sentAt < 120000) receive(saved);
      } catch (_) { /* Stored state is optional. */ }
      transmit('hello');
    } else transmit();

    window.Presentation = Object.freeze({
      goTo, next, previous, openOverview, toggleNotes, openPresenter, toggleTimer, resetTimer, toggleBlackout, toggleFullscreen,
      getState: () => ({ id: active.id, index: groupIndex(), appendix: !!active.appendix, mainCount: main.length, appendixCount: appendix.length, presenter, notesOpen, blackout, elapsedMs: elapsed(), timerRunning: timer.startedAt !== null }),
      fit
    });
    document.body.classList.add('presentation-ready');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})();
