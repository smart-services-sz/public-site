/* SmartService · Defensa técnica — renderer shared by the deck (index.html) and the document (relevamiento.html). */
(() => {
  'use strict';

  const data = () => window.SS_TRACE;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = value => esc(value)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const pad = n => String(n).padStart(2, '0');
  const chunk = (list, size) => {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out.length ? out : [[]];
  };

  function service(key) {
    const services = data().services || {};
    return services[key] || { label: key, tone: 'ext' };
  }
  const svcClass = key => `svc svc-${service(key).tone || key}`;
  const chip = key => `<span class="chip ${svcClass(key)}">${esc(service(key).label)}</span>`;

  function ref(value) {
    if (!value) return '';
    const list = Array.isArray(value) ? value : [value];
    return list.map(item => {
      const match = String(item).match(/^(.*?)([^\\/]+?)(:\d+(?:[-–]\d+)?)?$/);
      if (!match) return `<span class="ref">${esc(item)}</span>`;
      return `<span class="ref">${esc(match[1])}<b>${esc(match[2])}</b>${esc(match[3] || '')}</span>`;
    }).join(' <span class="ref">·</span> ');
  }

  /* ---------- Minimal TypeScript highlighter (line based) ---------- */
  const KEYWORDS = new Set(('import export from const let var function return if else for while do switch case break continue new class extends implements interface type enum async await try catch finally throw this super public private protected readonly static get set of in instanceof typeof void null undefined true false as default yield keyof declare abstract').split(' '));
  const TOKEN = /(\/\/.*$|\/\*.*?\*\/)|(`(?:\\.|[^`\\])*`?|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|(@[A-Za-z_]\w*)|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;
  function highlightLine(line) {
    const trimmed = line.trim();
    if (trimmed.startsWith('*') || trimmed.startsWith('/*')) return `<span class="tok-c">${esc(line)}</span>`;
    let out = '';
    let last = 0;
    let match;
    TOKEN.lastIndex = 0;
    while ((match = TOKEN.exec(line))) {
      out += esc(line.slice(last, match.index));
      const text = match[0];
      if (match[1]) out += `<span class="tok-c">${esc(text)}</span>`;
      else if (match[2]) out += `<span class="tok-s">${esc(text)}</span>`;
      else if (match[3]) out += `<span class="tok-d">${esc(text)}</span>`;
      else if (match[4]) out += `<span class="tok-n">${esc(text)}</span>`;
      else if (KEYWORDS.has(text)) out += `<span class="tok-k">${text}</span>`;
      else if (/^[A-Z]/.test(text)) out += `<span class="tok-t">${text}</span>`;
      else out += text;
      last = TOKEN.lastIndex;
      if (!text.length) TOKEN.lastIndex++;
    }
    return out + esc(line.slice(last));
  }

  function codeBlock(code, options = {}) {
    if (!code) return '';
    const start = Number(code.start) || 1;
    const highlights = new Set((code.hl || []).map(Number));
    const lines = String(code.text || '').replace(/\s+$/, '').split('\n');
    let next = start;
    const body = lines.map(line => {
      // A line "⋮N" marks omitted source lines; numbering resumes at real line N.
      const gap = /^\s*⋮(\d+)\s*$/.exec(line);
      if (gap) {
        next = Number(gap[1]);
        return '<div class="code-line gap"><span class="ln">⋮</span><span></span></div>';
      }
      const number = next++;
      return `<div class="code-line${highlights.has(number) ? ' hl' : ''}"><span class="ln">${number}</span><span>${highlightLine(line) || ' '}</span></div>`;
    }).join('');
    const caption = code.caption ? `<div class="code-caption">${md(code.caption)}</div>` : '';
    return `<figure class="code-panel ${options.className || ''}" style="margin:0"><div class="code-head"><span class="dots"><i></i><i></i><i></i></span><span class="code-file">${esc(code.ref || '')}</span></div><div class="code-body fit-check">${body}</div>${caption}</figure>`;
  }

  /* ---------- Sequence diagram ---------- */
  function sequenceHtml(seq, options = {}) {
    const parts = seq.participants || [];
    const count = Math.max(parts.length, 1);
    const col = 100 / count;
    const index = key => Math.max(0, parts.indexOf(key));
    const head = `<div class="seq-head" style="grid-template-columns:repeat(${count},1fr)">${parts.map(key => `<div class="seq-part">${chip(key)}</div>`).join('')}</div>`;
    const lifelines = parts.map((key, i) => `<span class="seq-life ${svcClass(key)}" style="left:${(i + 0.5) * col}%"></span>`).join('');
    const offset = options.offset || 0;
    const rows = (options.messages || seq.messages || []).map((message, i) => {
      const a = index(message.from);
      const b = index(message.to);
      const type = message.type || 'sync';
      const number = offset + i + 1;
      const target = message.phase && options.resolve ? options.resolve(message.phase) : '';
      const targetAttr = target ? ` data-goto="${esc(target)}" data-target="1" role="link" tabindex="0" title="Ir a la fase que detalla este mensaje"` : '';
      if (a === b) {
        return `<div class="seq-row"><span class="seq-msg self ${type}"${targetAttr} style="left:${(a + 0.5) * col}%;width:48px"><span class="seq-loop"></span><span class="seq-num">${number}</span><span class="seq-label">${md(message.label)}</span></span></div>`;
      }
      const left = (Math.min(a, b) + 0.5) * col;
      const width = Math.abs(b - a) * col;
      const dir = b > a ? 'right' : 'left';
      return `<div class="seq-row"><span class="seq-msg ${type} ${dir}"${targetAttr} style="left:${left}%;width:${width}%"><span class="seq-label">${md(message.label)}</span><span class="seq-line"></span><span class="seq-head-arrow"></span><span class="seq-num">${number}</span></span></div>`;
    }).join('');
    const legend = options.legend === false ? '' : `<div class="seq-note"><i>send · request/response</i><i class="async">emit · evento asíncrono</i><i class="reply">respuesta</i>${seq.note ? `<span>${md(seq.note)}</span>` : ''}</div>`;
    return `<div class="seq">${head}<div class="seq-body fit-check">${lifelines}<div class="seq-rows">${rows}</div></div>${legend}</div>`;
  }

  /* ---------- State machine (SVG) ---------- */
  function stateSvg(sm) {
    const width = sm.width || 1000;
    const height = sm.height || 520;
    const nodes = new Map((sm.nodes || []).map(node => {
      const w = node.w || Math.max(150, String(node.label).length * 11.5 + 44);
      const h = node.h || (node.sub ? 70 : 58);
      return [node.id, { ...node, w, h }];
    }));
    const clip = (node, tx, ty) => {
      const dx = tx - node.x;
      const dy = ty - node.y;
      if (!dx && !dy) return [node.x, node.y];
      const sx = Math.abs(dx) / (node.w / 2 + 4);
      const sy = Math.abs(dy) / (node.h / 2 + 4);
      const scale = 1 / Math.max(sx, sy);
      return [node.x + dx * scale, node.y + dy * scale];
    };
    const id = `arrow-${Math.random().toString(36).slice(2, 8)}`;
    const edges = (sm.edges || []).map(edge => {
      const a = nodes.get(edge.from);
      const b = nodes.get(edge.to);
      if (!a || !b) return '';
      const cls = `sm-edge${edge.dashed ? ' dashed' : ''}`;
      if (a === b) {
        const top = a.y - a.h / 2;
        const path = `M${a.x - 26},${top} C${a.x - 70},${top - 86} ${a.x + 70},${top - 86} ${a.x + 26},${top}`;
        return `<path class="${cls}" d="${path}" marker-end="url(#${id})"/><text class="sm-label" x="${a.x + (edge.lx || 0)}" y="${top - 72 + (edge.ly || 0)}" text-anchor="middle">${esc(edge.label || '')}</text>`;
      }
      const curve = edge.curve || 0;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const cx = mx + (-(b.y - a.y) / len) * curve;
      const cy = my + ((b.x - a.x) / len) * curve;
      const [x1, y1] = clip(a, curve ? cx : b.x, curve ? cy : b.y);
      const [x2, y2] = clip(b, curve ? cx : a.x, curve ? cy : a.y);
      const path = curve ? `M${x1},${y1} Q${cx},${cy} ${x2},${y2}` : `M${x1},${y1} L${x2},${y2}`;
      const lx = (curve ? 0.25 * x1 + 0.5 * cx + 0.25 * x2 : (x1 + x2) / 2) + (edge.lx || 0);
      const ly = (curve ? 0.25 * y1 + 0.5 * cy + 0.25 * y2 : (y1 + y2) / 2) + (edge.ly || 0);
      const label = String(edge.label || '').split('\n').map((line, i) => `<tspan x="${lx}" dy="${i ? 17 : 0}">${esc(line)}</tspan>`).join('');
      return `<path class="${cls}" d="${path}" marker-end="url(#${id})"/><text class="sm-label" x="${lx}" y="${ly - 6}" text-anchor="middle">${label}</text>`;
    }).join('');
    const boxes = [...nodes.values()].map(node => {
      const textY = node.sub ? node.y - 4 : node.y + 7;
      const sub = node.sub ? `<text class="sub" x="${node.x}" y="${node.y + 20}" text-anchor="middle">${esc(node.sub)}</text>` : '';
      return `<g class="sm-node ${node.tone || ''}"><rect x="${node.x - node.w / 2}" y="${node.y - node.h / 2}" width="${node.w}" height="${node.h}" rx="14"/><text x="${node.x}" y="${textY}" text-anchor="middle">${esc(node.label)}</text>${sub}</g>`;
    }).join('');
    return `<svg class="sm-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(sm.title || 'Máquina de estados')}"><defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#4d6c60"/></marker></defs>${edges}${boxes}</svg>`;
  }

  function tableHtml(table, rows) {
    const columns = table.columns || [];
    const monoCols = new Set(table.mono || []);
    const chipCols = new Set(table.chips || []);
    const head = `<tr>${columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr>`;
    const body = (rows || table.rows || []).map(row => `<tr>${row.map((cell, i) => {
      if (chipCols.has(i)) return `<td>${String(cell).split(/\s*,\s*/).filter(Boolean).map(chip).join(' ')}</td>`;
      return `<td class="${monoCols.has(i) ? 'mono' : ''}">${monoCols.has(i) ? esc(cell) : md(cell)}</td>`;
    }).join('')}</tr>`).join('');
    return `<div class="tbl-wrap fit-check"><table class="tbl"><thead>${head}</thead><tbody>${body}</tbody></table></div>${table.note ? `<p class="tbl-note">${md(table.note)}</p>` : ''}`;
  }

  function stepHtml(step, number) {
    const does = (step.does || []).map(item => `<li>${md(item)}</li>`).join('');
    return `<article class="step ${svcClass(step.service)}"><span class="step-n">${pad(number)}</span><div><div class="step-top"><h3 class="step-title">${md(step.title)}</h3>${chip(step.service)}</div><div class="step-ref">${ref(step.ref)}</div>${step.sig ? `<code class="step-sig">${esc(step.sig)}</code>` : ''}${does ? `<ul>${does}</ul>` : ''}</div></article>`;
  }

  /* ---------- Slide assembly ---------- */
  function buildSlides() {
    const trace = data();
    const slides = [];
    const phaseTarget = new Map();
    const sections = [...(trace.cores || []), ...(trace.transversal ? [trace.transversal] : [])];

    const add = slide => { slides.push(slide); return slide; };

    add({ id: 'portada', kind: 'cover', theme: 'dark', bare: true, group: 'apertura', section: 'Defensa técnica', title: trace.meta.title, html: coverHtml(trace), notes: trace.meta.notes });
    add({ id: 'agenda', kind: 'agenda', group: 'apertura', section: 'Recorrido', title: 'Qué vamos a recorrer', subtitle: 'Cuatro requerimientos CORE y los mecanismos transversales en los que se apoyan. Cada paso está numerado y cita archivo y línea.', html: agendaHtml(sections), notes: trace.meta.agendaNotes });
    if (trace.architecture) add({ id: 'arquitectura', kind: 'architecture', group: 'apertura', section: 'Arquitectura', title: trace.architecture.title, subtitle: trace.architecture.subtitle, html: architectureHtml(trace.architecture), notes: trace.architecture.notes, source: trace.architecture.source });
    add({ id: 'como-leer', kind: 'legend', group: 'apertura', section: 'Método', title: 'Cómo leer cada circuito', subtitle: 'Mismo formato en los cuatro CORE: secuencia → fases con pasos numerados → contratos → estados → patrones → errores.', html: legendHtml(trace), notes: trace.meta.legendNotes });

    sections.forEach(core => {
      const total = (core.phases || []).reduce((sum, phase) => sum + (phase.steps || []).length, 0);
      core._totalSteps = total;
      add({ id: core.id, kind: 'core-cover', theme: 'dark', bare: true, group: core.id, section: core.code, title: core.title, html: coreCoverHtml(core, total), notes: core.notes });

      (core.sequence || []).forEach((seq, s) => {
        const pieces = chunk(seq.messages || [], seq.perSlide || 15);
        let offset = 0;
        pieces.forEach((messages, p) => {
          const id = `${core.id}-secuencia-${s + 1}${pieces.length > 1 ? `-${p + 1}` : ''}`;
          add({ id, kind: 'sequence', theme: 'sage', group: core.id, section: `${core.code} · Secuencia`, title: seq.title + (pieces.length > 1 ? ` (${p + 1}/${pieces.length})` : ''), subtitle: seq.subtitle, seq, messages, offset, notes: seq.notes, source: seq.source });
          offset += messages.length;
        });
      });

      let counter = 0;
      (core.phases || []).forEach((phase, index) => {
        const steps = phase.steps || [];
        const withCode = Boolean(phase.code);
        const firstSize = phase.perSlide || (withCode ? 4 : 6);
        const groups = [steps.slice(0, firstSize), ...chunk(steps.slice(firstSize), phase.perSlideRest || 6)].filter(g => g.length);
        groups.forEach((group, g) => {
          const id = `${phase.id}${g ? `-${g + 1}` : ''}`;
          if (!g) phaseTarget.set(phase.id, id);
          const from = counter + 1;
          counter += group.length;
          const range = from === counter ? pad(from) : `${pad(from)}–${pad(counter)}`;
          add({
            id, kind: 'phase', group: core.id, theme: phase.theme || '', anchor: phase.id,
            section: `${core.code} · Fase ${index + 1}${groups.length > 1 ? ` · ${g + 1}/${groups.length}` : ''}`,
            title: phase.title + (g ? ' (cont.)' : ''), subtitle: g ? '' : phase.lead,
            html: phaseHtml(group, from, g ? null : phase.code),
            source: `${core.code} · pasos ${range} de ${pad(total)}${phase.source ? ` · ${phase.source}` : ''}`,
            notes: phaseNotes(phase, group, g)
          });
        });
      });

      (core.tables || []).forEach((table, t) => {
        const pieces = chunk(table.rows || [], table.perSlide || 9);
        pieces.forEach((rows, p) => add({
          id: `${core.id}-${table.id || `tabla-${t + 1}`}${pieces.length > 1 ? `-${p + 1}` : ''}`,
          kind: 'table', group: core.id, section: `${core.code} · Contratos`,
          title: table.title + (pieces.length > 1 ? ` (${p + 1}/${pieces.length})` : ''), subtitle: p ? '' : table.subtitle,
          html: tableHtml(table, rows), notes: table.notes, source: table.source
        }));
      });

      (core.stateMachines || []).forEach((sm, m) => add({
        id: `${core.id}-${sm.id || `estados-${m + 1}`}`, kind: 'state', theme: 'sage', group: core.id, section: `${core.code} · Estados`,
        title: sm.title, subtitle: sm.subtitle, html: stateHtml(sm), notes: sm.notes, source: sm.source
      }));

      if ((core.patterns || []).length) chunk(core.patterns, 6).forEach((list, p, all) => add({
        id: `${core.id}-patrones${p ? `-${p + 1}` : ''}`, kind: 'patterns', group: core.id, section: `${core.code} · Diseño`,
        title: `Patrones aplicados${all.length > 1 ? ` (${p + 1}/${all.length})` : ''}`, subtitle: p ? '' : core.patternsLead,
        html: `<div class="pattern-grid fit-check">${list.map(patternHtml).join('')}</div>`, notes: { say: core.patternsLead, points: list.map(x => `${x.name}: ${x.why}`) }
      }));

      if ((core.errors || []).length) chunk(core.errors, 7).forEach((list, p, all) => add({
        id: `${core.id}-errores${p ? `-${p + 1}` : ''}`, kind: 'errors', group: core.id, section: `${core.code} · Bordes`,
        title: `Caminos de error y bordes${all.length > 1 ? ` (${p + 1}/${all.length})` : ''}`, subtitle: p ? '' : core.errorsLead,
        html: `<div class="err-list fit-check">${list.map(errorHtml).join('')}</div>`, notes: { say: core.errorsLead, points: list.map(x => `${x.when} → ${x.then}`) }
      }));
    });

    if (trace.closing) add({ id: 'cierre', kind: 'closing', theme: 'dark', group: 'cierre', section: 'Cierre', title: trace.closing.title, html: closingHtml(trace.closing), notes: trace.closing.notes, bare: true });

    sections.forEach(core => {
      if (!(core.qa || []).length) return;
      chunk(core.qa, core.qaPerSlide || 6).forEach((list, p, all) => add({
        id: `${core.id}-preguntas${p ? `-${p + 1}` : ''}`, kind: 'qa', appendix: true, group: 'apendice', section: `Apéndice · ${core.code}`,
        title: `Preguntas probables · ${core.title}${all.length > 1 ? ` (${p + 1}/${all.length})` : ''}`,
        html: `<div class="qa-grid fit-check">${list.map(qaHtml).join('')}</div>`,
        notes: { say: 'Respuestas cortas y verificables. Si piden más detalle, abrir el índice (O) y saltar a la fase citada.', points: list.map(x => x.q) }
      }));
    });
    (trace.appendix || []).forEach(table => {
      const pieces = chunk(table.rows || [], table.perSlide || 10);
      pieces.forEach((rows, p) => add({
        id: `${table.id}${pieces.length > 1 ? `-${p + 1}` : ''}`, kind: 'table', appendix: true, group: 'apendice', section: 'Apéndice',
        title: table.title + (pieces.length > 1 ? ` (${p + 1}/${pieces.length})` : ''), subtitle: p ? '' : table.subtitle,
        html: tableHtml(table, rows), notes: table.notes, source: table.source
      }));
    });

    slides.forEach(slide => {
      if (!slide.anchor) slide.anchor = slide.group === 'apertura' || slide.group === 'cierre' ? 'inicio' : slide.group === 'apendice' ? 'apendice' : slide.group;
      if (slide.kind === 'sequence') {
        slide.html = sequenceHtml(slide.seq, { messages: slide.messages, offset: slide.offset, resolve: id => phaseTarget.get(id) || '' });
      }
    });
    return slides;
  }

  function phaseNotes(phase, group, part) {
    const base = phase.notes || {};
    const points = group.map(step => `${step.title} — ${step.ref || ''}`);
    return {
      say: part ? (base.cont || 'Continúa la misma fase; mantené la numeración para mostrar que no hay saltos.') : (base.say || phase.lead),
      points: base.points || points,
      q: part ? '' : base.q,
      a: part ? '' : base.a,
      transition: base.transition,
      refs: group.map(step => step.ref).filter(Boolean)
    };
  }

  function coverHtml(trace) {
    const m = trace.meta;
    const art = `<svg viewBox="0 0 620 640" aria-hidden="true">
      <path class="bus" d="M70 320 H560"/>
      <path class="flow" d="M110 110 C110 220 200 320 310 320 S520 420 520 540"/>
      <path class="flow" d="M520 110 C520 220 430 320 310 320 S100 420 100 540" style="animation-duration:3.4s"/>
      <g class="node hot"><rect x="210" y="60" width="200" height="56" rx="14"/><text x="310" y="95" text-anchor="middle">Gateway</text></g>
      <g class="node"><rect x="20" y="70" width="150" height="48" rx="12"/><text x="95" y="100" text-anchor="middle">WhatsApp</text></g>
      <g class="node"><rect x="450" y="70" width="150" height="48" rx="12"/><text x="525" y="100" text-anchor="middle">Panel</text></g>
      <g class="node"><rect x="245" y="296" width="130" height="48" rx="24"/><text x="310" y="326" text-anchor="middle">NATS</text></g>
      <g class="node"><rect x="20" y="520" width="150" height="48" rx="12"/><text x="95" y="550" text-anchor="middle">ms-ai</text></g>
      <g class="node"><rect x="235" y="520" width="150" height="48" rx="12"/><text x="310" y="550" text-anchor="middle">ms-reclamos</text></g>
      <g class="node"><rect x="450" y="520" width="150" height="48" rx="12"/><text x="525" y="550" text-anchor="middle">ms-routing</text></g>
      <text class="tag" x="310" y="400" text-anchor="middle">send · emit · @MessagePattern</text>
      <text class="tag" x="310" y="610" text-anchor="middle">CORE 1 · CORE 2 · CORE 3 · CORE 4</text>
    </svg>`;
    return `<div class="cover-layout"><div class="cover-copy"><div class="cover-kicker">${esc(m.kicker)}</div><h1>${md(m.title)}</h1><p class="cover-subtitle">${md(m.subtitle)}</p><div class="cover-meta">${(m.tags || []).map(t => `<span class="chip svc svc-${t.tone || 'ext'}">${esc(t.label)}</span>`).join('')}</div><p class="cover-author">${esc(m.author)}<small>${esc(m.career)} · ${esc(m.date)}</small></p></div><div class="cover-art">${art}</div></div>`;
  }

  function agendaHtml(sections) {
    return `<div class="agenda-grid">${sections.map(core => {
      const steps = (core.phases || []).reduce((s, p) => s + (p.steps || []).length, 0);
      const services = [...new Set((core.phases || []).flatMap(p => (p.steps || []).map(s => s.service)))].filter(k => !['ciudadano', 'actor'].includes(k));
      return `<button type="button" class="agenda-card${core.transversal ? ' transversal' : ''}" data-goto="${esc(core.id)}"><span class="agenda-code">${esc(core.code)}</span><h3>${esc(core.title)}</h3><p>${md(core.tagline)}</p><span class="chips">${services.slice(0, 7).map(chip).join('')}</span><span class="agenda-stats"><div><strong>${(core.phases || []).length}</strong><span>fases</span></div><div><strong>${steps}</strong><span>pasos</span></div></span></button>`;
    }).join('')}</div>`;
  }

  function architectureHtml(arch) {
    const box = item => `<div class="arch-box ${svcClass(item.key)}${item.main ? ' main' : ''}"><strong>${esc(item.title || service(item.key).label)}</strong><span>${md(item.text || '')}</span>${item.tags ? `<span class="arch-tags">${item.tags.map(t => `<em>${esc(t)}</em>`).join('')}</span>` : ''}${item.ext ? `<span class="arch-ext">${md(item.ext)}</span>` : ''}${item.db ? `<span class="arch-db">${esc(item.db)}</span>` : ''}</div>`;
    return `<div class="arch"><div class="arch-row clients">${arch.clients.map(box).join('')}</div><div class="arch-row edge">${arch.edge.map(box).join('')}</div><div class="arch-bus">NATS <span>${esc(arch.bus)}</span></div><div class="arch-row services">${arch.services.map(box).join('')}</div></div>`;
  }

  function legendHtml(trace) {
    const sample = trace.meta.legendStep;
    const services = Object.keys(trace.services).filter(k => trace.services[k].legend);
    return `<div class="legend-layout"><div><div class="legend-step"><div class="steps">${stepHtml(sample, 7)}</div></div><div class="legend-arrows"><div class="legend-arrow"><svg viewBox="0 0 140 18"><path d="M2 9H128" stroke="#12312e" stroke-width="2"/><path d="M126 3l11 6-11 6z" fill="#12312e"/></svg><span><b>send</b>: request/response por NATS (<code>ClientProxy.send</code> + <code>firstValueFrom</code>)</span></div><div class="legend-arrow"><svg viewBox="0 0 140 18"><path d="M2 9H128" stroke="#2f8f86" stroke-width="2" stroke-dasharray="7 5"/><path d="M126 3l11 6-11 6z" fill="#2f8f86"/></svg><span><b>emit</b>: evento asíncrono (<code>ClientProxy.emit</code> → <code>@EventPattern</code>)</span></div><div class="legend-arrow"><svg viewBox="0 0 140 18"><path d="M138 9H12" stroke="#7d8f87" stroke-width="2" stroke-dasharray="2 4"/><path d="M14 3L3 9l11 6z" fill="#7d8f87"/></svg><span>respuesta al llamador</span></div></div><div class="legend-chips">${services.map(chip).join('')}</div></div><div class="legend-callouts">${(trace.meta.legendCallouts || []).map((c, i) => `<div class="legend-callout"><b>${i + 1}</b><div><strong>${esc(c.title)}</strong><span>${md(c.text)}</span></div></div>`).join('')}</div></div>`;
  }

  function coreCoverHtml(core, total) {
    return `<div class="core-cover"><div><div class="core-number"><small>${esc(core.transversal ? 'Soporte de todos los CORE' : 'Requerimiento')}</small>${esc(core.transversal ? 'T' : String(core.number))}</div><h1>${md(core.title)}</h1><p class="core-tagline">${md(core.tagline)}</p><div class="core-stats"><div><strong>${(core.phases || []).length}</strong><span>fases</span></div><div><strong>${total}</strong><span>pasos trazados</span></div><div><strong>${(core.errors || []).length}</strong><span>caminos de error</span></div></div></div><div class="core-facts">${(core.facts || []).map(f => `<div class="core-fact"><span class="label">${esc(f.label)}</span>${Array.isArray(f.items) ? (f.chips ? `<span class="chips">${f.items.map(chip).join('')}</span>` : `<ul>${f.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`) : `<p>${md(f.text)}</p>`}</div>`).join('')}</div></div>`;
  }

  function phaseHtml(steps, from, code) {
    return `<div class="phase${code ? ' has-code' : ''}"><div class="steps fit-check">${steps.map((s, i) => stepHtml(s, from + i)).join('')}</div>${code ? codeBlock(code) : ''}</div>`;
  }

  function stateHtml(sm) {
    const list = sm.list ? `<div class="sm-list fit-check">${sm.list.map(item => `<div>${item.title ? `<h3>${esc(item.title)}</h3>` : ''}<p>${md(item.text)}</p>${item.ref ? ref(item.ref) : ''}</div>`).join('')}</div>` : '';
    return `<div class="sm-wrap${list ? ' with-list' : ''}">${stateSvg(sm)}${list}</div>`;
  }

  const patternHtml = p => `<article class="pattern"><h3>${esc(p.name)}<small>${esc(p.kind || '')}</small></h3><div class="pattern-classes">${esc(p.classes)}</div><p class="pattern-why">${md(p.why)}</p>${ref(p.ref)}</article>`;
  const errorHtml = e => `<div class="err"><div class="err-when">${md(e.when)}</div><div class="err-then">${md(e.then)}${e.ref ? ref(e.ref) : ''}</div></div>`;
  const qaHtml = q => `<article class="qa"><p class="qa-q">${md(q.q)}</p><p class="qa-a">${md(q.a)}${q.ref ? `<span class="ref-line">${ref(q.ref)}</span>` : ''}</p></article>`;

  function closingHtml(closing) {
    return `<div style="display:flex;flex-direction:column;justify-content:center;height:100%;gap:46px"><p class="closing-claim">${md(closing.claim)}</p><div class="bullets-grid">${(closing.points || []).map(p => `<div class="bullet-card"><h3>${esc(p.title)}</h3><p>${md(p.text)}</p>${p.ref ? ref(p.ref) : ''}</div>`).join('')}</div></div>`;
  }

  function slideHtml(slide, index, total) {
    const theme = slide.theme ? ` ${slide.theme}` : '';
    const header = slide.bare ? '' : `<h2>${md(slide.title)}</h2>${slide.subtitle ? `<p class="slide-subtitle">${md(slide.subtitle)}</p>` : ''}`;
    const source = slide.source ? `<span class="source-note">${md(slide.source)}</span>` : '<span class="source-note"></span>';
    return `<section class="slide kind-${slide.kind}${theme}" data-slide-id="${esc(slide.id)}" aria-roledescription="diapositiva" aria-label="${esc(`${index + 1} de ${total}: ${String(slide.title).replace(/[`*]/g, '')}`)}"><div class="slide-inner"><div class="slide-topline"><span class="slide-section">${esc(slide.section)}</span><span class="topline-right"><span class="slide-wordmark">SmartService</span></span></div>${header}<div class="slide-body">${slide.html}</div></div><footer class="slide-footer">${source}<span class="slide-number">${pad(index + 1)} / ${pad(total)}</span></footer></section>`;
  }

  function clampSeqLabels(root) {
    (root || document).querySelectorAll('.seq-body').forEach(body => {
      const box = body.getBoundingClientRect();
      if (!box.width) return;
      const scale = box.width / (body.offsetWidth || box.width);
      body.querySelectorAll('.seq-msg .seq-label').forEach(label => {
        const self = label.parentElement.classList.contains('self');
        label.style.removeProperty('--shift');
        label.classList.remove('flip');
        let r = label.getBoundingClientRect();
        if (self) {
          if (r.right > box.right) label.classList.add('flip');
          return;
        }
        let shift = 0;
        if (r.right > box.right) shift = box.right - r.right;
        if (r.left + shift < box.left) shift = box.left - r.left;
        if (shift) label.style.setProperty('--shift', `${shift / scale}px`);
      });
    });
  }

  window.SSRender = { esc, md, pad, chip, ref, svcClass, service, codeBlock, sequenceHtml, clampSeqLabels, stateSvg, tableHtml, stepHtml, patternHtml, errorHtml, qaHtml, buildSlides, slideHtml };
})();
