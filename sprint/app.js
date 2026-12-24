/* The Intentional Sprint: the course page. No framework.
   The lessons, the answers and the pages to print are not in this file. They come from the course function after sign-in.
   The parts of a lesson are drawn the way Jaci approved them on December 23, 2026 (build_preview.py). A test compares the 2. */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const BASE = $('meta[name="api-base"]').content.replace(/\/$/, ''), app = $('#app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bold = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const PRACTICE = 'https://practice.intentionaleducation.us/';

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* this browser keeps nothing */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* this browser keeps nothing */ } },
  };
  const SESSION = 'sprint.session';
  let C = null, session = store.get(SESSION), me = null, note = '';

  // ---------------------------------------------------------------- signing in, and talking to the course

  function keep(s) {
    session = s ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600) } : null;
    if (session) store.set(SESSION, session); else store.del(SESSION);
  }
  const lasts = s => s ? s.expires_at - Date.now() / 1000 : 0;
  let renewing = null;
  /** A new hour of access. Only 1 request at a time, and another tab may already have a newer one. */
  function renew() {
    renewing = renewing || (async () => {
      const other = store.get(SESSION);
      if (other && other.access_token !== session?.access_token && lasts(other) > 90) { session = other; return true; }
      if (!session?.refresh_token) return false;
      const r = await fetch(`${C.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: C.anonKey, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }) });
      if (!r.ok) { if (r.status < 500) keep(null); return false; }
      keep(await r.json()); return true;
    })().finally(() => { renewing = null; });
    return renewing;
  }
  const fault = (message, status, data) => Object.assign(new Error(message), { status, data });
  async function api(path, { body, as = 'json', leaving } = {}) {
    if (!session || (lasts(session) < 90 && !(await renew()))) throw fault('sign_in_required', 401);
    const go = () => fetch(`${BASE}/api/${path}`, { method: body ? 'POST' : 'GET', keepalive: !!leaving, headers: { authorization: `Bearer ${session.access_token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let r = await go();
    if (r.status === 401 && await renew()) r = await go();
    if (r.ok && as === 'blob') return r.blob();
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw fault(d.error || `answer ${r.status}`, r.status, d);
    return d;
  }
  async function open(path, body) {      // what anyone may ask without signing in
    const r = await fetch(`${BASE}/${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
  }
  async function whoami(again) { if (!session) { me = null; } else if (!me || again) me = await api('me'); return me; }
  async function signOut() {
    await saver.flush();
    try { await fetch(`${C.supabaseUrl}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: C.anonKey, authorization: `Bearer ${session.access_token}` } }); } catch { /* signed out here all the same */ }
    keep(null); me = null; pictures.clear(); go('#/');
  }

  // ---------------------------------------------------------------- saving, while they type

  const clock = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const saver = {
    waiting: new Map(), timer: 0, now: null, stuck: false,
    put(item, field, value) {
      if (!this.waiting.has(item)) this.waiting.set(item, {});
      this.waiting.get(item)[field] = value;
      this.say(item, field, '', 'Saving…'); clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 800);
    },
    say(item, field, cls, text) {
      const at = $(`[data-saved="${CSS.escape(`${item}|${field.split('.')[0]}`)}"]`);
      if (at) { at.className = `status ${cls}`; at.innerHTML = `<span class="dot" aria-hidden="true"></span><span>${esc(text)}</span>`; }
    },
    async flush(leaving) {
      while (this.now) await this.now;      // 1 save at a time, in the order they typed
      if (!this.waiting.size) return;
      clearTimeout(this.timer); this.now = this.send(leaving); await this.now; this.now = null;
      $('#unsaved').hidden = !this.stuck;
      if (this.stuck) this.timer = setTimeout(() => this.flush(), 15000);
    },
    async send(leaving) {
      const batch = this.waiting; this.waiting = new Map(); this.stuck = false;
      for (const [item, fields] of batch) {
        try {
          const r = await api('responses', { body: { item, fields }, leaving });
          Object.keys(fields).forEach(f => { if (!(f in (this.waiting.get(item) || {}))) this.say(item, f, 'ok', `Saved ${clock()}`); });
          if (lesson && lesson.key === item) { Object.assign(lesson.responses, fields); needs(r.requirements); }
        } catch (e) {                          // it stays here and goes again, unless they have typed something newer
          this.stuck = true; this.waiting.set(item, { ...fields, ...(this.waiting.get(item) || {}) });
          Object.keys(fields).forEach(f => this.say(item, f, 'err', 'Not saved yet'));
        }
      }
    },
  };
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saver.flush(true); });
  addEventListener('online', () => saver.flush());
  addEventListener('beforeunload', e => { if (saver.waiting.size) saver.flush(true); if (saver.stuck) e.preventDefault(); });

  // ---------------------------------------------------------------- the parts of a lesson

  const paras = (a, draw = esc) => (a || []).map(p => `<p>${draw(p)}</p>`).join('');
  const bullets = (a, draw = esc, cls = 'bullets') => `<ul class="${cls}">${a.map(x => `<li>${draw(x)}</li>`).join('')}</ul>`;
  const frame = b => b.frame ? `<p class="frame">${esc(b.frame)}</p>` : '';
  const wonder = b => b.wonder ? `<div class="wonder"><p class="wonder-k">Think about it</p><ul>${b.wonder.map(q => `<li>${esc(q)}</li>`).join('')}</ul></div>` : '';
  const FICT = '<p class="fict">Fictional story.</p>', LETTERS = 'ABCD';
  const COLORS = ['read', 'sort', 'decide', 'write', 'keep', 'check'];

  /** A column of 1 or 2 words, such as a day or a scholar's initials, gets less room than a column of sentences. */
  function widths(columns, rows) {
    const cells = columns.map((_, i) => rows.map(r => String(r[i]))), short = cells.map(c => Math.max(...c.map(x => x.length)) <= 12);
    if (!short.some(Boolean) || short.every(Boolean)) return '';
    const sum = a => a.reduce((x, y) => x + y, 0);
    const small = columns.map((c, i) => short[i] ? Math.max(12, Math.round(1.35 * Math.max(...c.split(/\s+/).map(w => w.length)))) : 0);
    const share = cells.map((c, i) => short[i] ? 0 : Math.sqrt(sum(c.map(x => x.length)) / c.length));
    return `<colgroup>${columns.map((_, i) => `<col style="width:${small[i] || Math.round((100 - sum(small)) * share[i] / sum(share))}%">`).join('')}</colgroup>`;
  }
  function rowTable(columns, rows) {
    const fit = widths(columns, rows);
    return `<div class="tscroll"><table class="ctable rtable${fit ? ' fit' : ''}">${fit}<thead><tr>${columns.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r =>
      `<tr>${r.map((c, i) => i ? `<td data-col="${esc(columns[i])}">${esc(c)}</td>` : `<th scope="row" data-col="${esc(columns[i])}">${esc(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function agenda(a) {
    const total = a.reduce((x, y) => x + y.m, 0);
    return `<div class="sprint" role="list" aria-label="SPRINT agenda, ${total} minutes">${a.map((s, i) => `<div class="sp-step" role="listitem" style="--c:var(--${COLORS[i % 6]})"><span class="sp-l" aria-hidden="true">${esc(s.l)}</span><div class="sp-b"><p class="sp-t">${esc(s.t)}<span class="sp-m">${esc(s.m)} min</span></p><p class="sp-q">${esc(s.q)}</p></div></div>`).join('')}</div>`
      + `<p class="sp-foot"><span>${total} minutes in all.</span><a class="btn secondary sm" href="#/page-sprint-agenda">Open the SPRINT agenda</a></p>`;
  }
  function reading(b) {
    const kind = b.type; let out = `<section class="block ${kind} ${kind === 'example' || kind === 'note' ? kind : ''}">`;
    if (b.label || kind === 'example') out += `<p class="label">${esc(b.label || 'Example')}</p>`;
    if (b.heading) out += `<h2>${esc(b.heading)}</h2>`;
    out += frame(b);
    if (b.quote) {
      const beside = [...(b.paragraphs || []), ...(b.bullets || [])].join(' ').length, full = kind === 'note' || b.quote.length > Math.min(beside, 160);
      out += `<aside class="pullquote${full ? ' full' : ''}"><p>${esc(b.quote)}</p></aside>`;
    }
    out += paras(b.paragraphs, bold); if (b.bullets) out += bullets(b.bullets, bold);
    if (b.sections) out += `<div class="plan-doc">${b.sections.map(s => `<div class="plan-sec"><h3>${esc(s.h)}</h3>${paras(s.p, bold)}${s.items ? bullets(s.items, bold) : ''}${s.table ? rowTable(s.table.columns, s.table.rows) : ''}${paras(s.after, bold)}</div>`).join('')}</div>`;
    if (b.agenda) out += agenda(b.agenda);
    if (kind === 'example' && b.label !== 'From Jaci') out += FICT;
    return `${out}${wonder(b)}</section>`;
  }
  const table = b => `<section class="block tableblock"><h2>${esc(b.heading)}</h2>${frame(b)}${b.intro ? `<p>${esc(b.intro)}</p>` : ''}${rowTable(b.columns, b.rows)}${b.after ? `<p style="margin-top:14px">${esc(b.after)}</p>` : ''}</section>`;
  function contrast(b) {
    const n = b.not.items, y = b.instead.items, plain = b.neutral;
    const chart = n.length === y.length
      ? `<table class="ctable"><thead><tr><th scope="col" class="${plain ? '' : 'c-not'}">${esc(b.not.title)}</th><th scope="col" class="${plain ? '' : 'c-yes'}">${esc(b.instead.title)}</th></tr></thead><tbody>${n.map((a, i) => `<tr><td>${esc(a)}</td><td>${esc(y[i])}</td></tr>`).join('')}</tbody></table>`
      : `<div class="contrast"><div class="col not"><h3>${esc(b.not.title)}</h3>${bullets(n, esc, '')}</div><div class="col instead"><h3>${esc(b.instead.title)}</h3>${bullets(y, esc, '')}</div></div>`;
    return `<section class="block contrastblock"><p class="label">Compare</p><h2>${esc(b.heading)}</h2>${frame(b)}${chart}</section>`;
  }
  function dialogue(b) {
    const longest = Math.max(...b.lines.map(l => l.speaker.length)), room = longest > 8 ? ` style="--who:${(longest * .66).toFixed(1)}rem"` : '';
    return `<section class="block"><h2>${esc(b.heading)}</h2>${frame(b)}${b.intro ? `<p>${esc(b.intro)}</p>` : ''}<div class="dialogue"${room}>${b.lines.map(l => `<div class="line"><span class="who">${esc(l.speaker)}</span><span>${esc(l.text)}</span></div>`).join('')}</div>${b.fict ? FICT : ''}${wonder(b)}${b.after ? `<p class="after">${esc(b.after)}</p>` : ''}</section>`;
  }
  const steps = b => `<section class="block"><h2>${esc(b.heading)}</h2>${frame(b)}${b.intro ? `<p>${esc(b.intro)}</p>` : ''}<ol class="steps">${b.items.map(x => `<li><div>${esc(x)}</div></li>`).join('')}</ol></section>`;
  const summary = b => `<section class="block summary surface"><h2>${esc(b.heading)}</h2>${bullets(b.items, esc, '')}</section>`;

  const feedback = f => `<div class="feedback now ${f.correct ? 'ok' : 'no'}"><div class="fb-label">${f.correct ? 'Strong choice' : 'Not the strongest choice'}</div><p>${esc(f.text)}</p>${f.correct ? '' : '<p class="small" style="margin-top:8px">Choose another option to try again. Nothing is scored here.</p>'}</div>`;
  const nameOf = b => b.type === 'check' ? 'Show what you learned' : b.heading || b.question;
  function decision(b, l) {
    const check = b.type === 'check', was = l.decisions[b.id], fb = l.feedback[b.id];
    return `<section class="block interact" data-block="${esc(b.id)}" data-kind="${b.type}"><p class="label">${check ? 'Check for understanding' : 'Decision practice'}</p><h3>${esc(nameOf(b))}</h3>`
      + `<p class="frame">${check ? 'This check closes the lesson. Choose the strongest response.' : 'Choose the strongest response. You will see the reasoning after you choose.'}</p>`
      + (check ? `<p class="scenario">${esc(b.question)}</p>` : '') + (b.scenario ? `<p class="scenario">${esc(b.scenario)}</p>` : '') + (b.constraint ? `<p class="constraint">${esc(b.constraint)}</p>` : '')
      + `<div class="choices"><div class="options" role="radiogroup" aria-label="Choose one response">${b.options.map((o, i) => `<label class="opt${was && fb && was.choice === o.id ? (fb.correct ? ' correct' : ' incorrect') : ''}"><input class="pick" type="radio" name="${esc(b.id)}" value="${esc(o.id)}"${was && was.choice === o.id ? ' checked' : ''}><span class="k" aria-hidden="true">${LETTERS[i]}</span><span>${esc(o.text)}</span></label>`).join('')}</div>`
      + `<div class="fb" role="status" aria-live="polite">${was && fb ? feedback(fb) : ''}</div></div></section>`;
  }
  const said = r => `${r.correct ? 'Correct. ' : 'Not quite. '}${r.explain}`;
  const sorted = ok => ok ? '<div class="feedback now ok"><div class="fb-label">All sorted correctly</div><p>Read the explanations above once more before you move on.</p></div>'
    : '<div class="feedback now no"><div class="fb-label">Some items need another look</div><p>Read the explanation under each item, adjust, and check again.</p></div>';
  function sort(b, l) {
    const was = l.decisions[b.id], res = Object.fromEntries((l.feedback[b.id] || []).map(r => [r.id, r]));
    return `<section class="block interact" data-block="${esc(b.id)}" data-kind="sort"><p class="label">Check for understanding</p><h3>${esc(b.heading)}</h3><p class="frame">Sort each item to check what you just read. You will see the reasoning for each one.</p><p>${esc(b.instruction)}</p><div class="sort">`
      + b.items.map(it => { const r = res[it.id], id = esc(`${b.id}-${it.id}`); return `<div class="sort-row"><label for="${id}" style="margin:0;font-weight:400">${esc(it.text)}</label><div><select id="${id}" data-item="${esc(it.id)}"><option value="">Choose…</option>${b.buckets.map(k => `<option value="${esc(k.id)}"${r && r.placed === k.id ? ' selected' : ''}>${esc(k.text)}</option>`).join('')}</select><div class="res ${r ? (r.correct ? 'ok' : 'no') : ''}"${r ? '' : ' hidden'}>${r ? esc(said(r)) : ''}</div></div></div>`; }).join('')
      + `</div><div class="row" style="margin-top:16px"><button class="btn secondary" type="button" data-checksort>Check my sorting</button></div><div class="fb" role="status" aria-live="polite">${was ? sorted((l.feedback[b.id] || []).every(r => r.correct)) : ''}</div></section>`;
  }
  const SAVES = 'Your work saves as you type.';
  const saved = (b, l) => `<p class="status" data-saved="${esc(`${l.key}|${b.id}`)}" role="status"></p>`;
  function written(b, l) {
    const id = esc(`w-${b.id}`), least = b.minChars || 40;
    return `<section class="block interact" data-block="${esc(b.id)}" data-kind="written"><p class="label">Written practice</p><h3>${esc(b.heading)}</h3><p class="frame">Put it in your own words.</p><p>${esc(b.prompt)}</p>${b.guidance ? `<p class="muted small">${esc(b.guidance)}</p>` : ''}`
      + `<div class="field"><label for="${id}">Your response</label><textarea id="${id}" rows="7" maxlength="8000" data-field="${esc(b.id)}">${esc(l.responses[b.id] || '')}</textarea><p class="privacy">${SAVES} Use invented details, and never a real scholar’s name. Aim for at least ${least} characters.</p>${saved(b, l)}</div>`
      + `<details class="modelbox"><summary class="btn quiet sm">Show a model</summary><div class="model"><p class="label">One model response</p><p>${esc(b.model)}</p><p class="small muted" style="margin:0">A model is one good answer, not the only one. Rate your own response against the points below.</p></div></details>`
      + `<p style="margin:16px 0 0"><strong>Self-check</strong> <span class="muted small">(your rating, for you)</span></p><ul class="rubric">${b.rubric.map((r, i) => `<li><input type="checkbox" id="${id}-${i}"><label for="${id}-${i}" style="font-weight:400;margin:0">${esc(r)}</label></li>`).join('')}</ul></section>`;
  }
  function tool(b, l) {
    return `<section class="block interact tool-fields" data-block="${esc(b.id)}" data-kind="tool"><h3>${esc(b.heading)}</h3>${b.why ? `<p class="frame">${esc(b.why)}</p>` : ''}<p>${esc(b.description)}</p><p class="small muted">Practice it here with invented details. ${SAVES}</p>`
      + b.fields.map(f => { const id = esc(`t-${b.id}-${f.id}`), k = `${b.id}.${f.id}`; return `<div class="field"><label for="${id}">${esc(f.label)}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</label><textarea id="${id}" rows="2" maxlength="8000" data-field="${esc(k)}">${esc(l.responses[k] || '')}</textarea></div>`; }).join('')
      + `${saved(b, l)}${b.print ? cards(b.print, true) : ''}</section>`;
  }
  const DRAW = { why: reading, teach: reading, example: reading, note: reading, contrast, dialogue, steps, table, decision, check: decision, sort, written, tool, summary };

  // ---------------------------------------------------------------- the pages to print

  const page = id => C.course.pages.find(p => p.id === id);
  const pictures = new Map();
  function picture(name) {
    if (!pictures.has(name)) pictures.set(name, api(`picture/${name}`, { as: 'blob' }).then(b => URL.createObjectURL(b)).catch(e => { pictures.delete(name); throw e; }));
    return pictures.get(name);
  }
  const seen = 'IntersectionObserver' in window ? new IntersectionObserver(list => list.forEach(x => { if (x.isIntersecting) { seen.unobserve(x.target); fill(x.target); } }), { rootMargin: '500px' }) : null;
  const fill = img => picture(img.dataset.picture).then(u => { img.src = u; }).catch(() => { img.alt = `${img.dataset.name}. The picture did not load.`; });
  const hang = root => $$('[data-picture]', root).forEach(i => seen ? seen.observe(i) : fill(i));
  /** The pages as small pictures. In a lesson each one also says what it is for. */
  const cards = (ids, inLesson) => `<div class="pcards${inLesson ? ' in-lesson' : ''}">${ids.map(page).map(p => `<a class="pcard" href="#/page-${p.id}"><img data-picture="${p.id}-p1" data-name="${esc(p.title)}" alt="" width="${p.pages[0].w}" height="${p.pages[0].h}"><span class="ptext"><b>${esc(p.title)}</b><span>${esc(inLesson ? p.purpose : p.used)}</span>${inLesson ? '<span class="plink">See the page and save the PDF</span>' : ''}</span></a>`).join('')}</div>`;
  async function savePdf(button, path, name) {
    const was = button.textContent, err = $('.pdferr', button.closest('article')); button.disabled = true; button.textContent = 'Getting the PDF…'; if (err) err.hidden = true;
    try { const u = URL.createObjectURL(await api(path, { as: 'blob' })), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
    catch (e) { if (e.status === 401) return fail(e); if (err) { err.hidden = false; err.textContent = 'The PDF did not come through. Check your connection and select the button again.'; } }
    finally { button.disabled = false; button.textContent = was; }
  }

  // ---------------------------------------------------------------- the pages of the course

  const pager = (left, right) => `<nav class="pager" aria-label="Previous and next"><a class="btn quiet" href="${left[0]}">${esc(left[1])}</a><a class="btn secondary" href="${right[0]}">${esc(right[1])}</a></nav>`;
  const crumb = (...x) => `<p class="crumb"><a href="#/home">Course home</a> › ${x.join(' › ')}</p>`;
  const money = c => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
  const mailto = (subject, body = '') => `mailto:${C.course.support.email}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;
  const state = n => (me?.progress.find(p => p.item_key === `lesson-${n}`) || {}).status || 'not_started';
  const PILL = { not_started: ['', 'Not started', 'Start'], in_progress: ['progress', 'In progress', 'Continue'], complete: ['done', 'Complete', 'Review'] };
  const pill = s => `<span class="pill ${PILL[s][0]}">${PILL[s][1]}</span>`;
  const draw = (id, title, html, cls = '') => { app.innerHTML = `<section class="view on ${cls}" id="${id}">${html}</section>`; document.title = `${title}. ${C.course.title}`; };
  const doors = () => { const b = C.buy, f = C.free; return (b ? `<a class="btn" href="${esc(b.url)}">Get the course, ${money(b.price)}</a>` : '') + (f ? `<a class="btn secondary" href="${esc(f)}">Read Lesson 1 free</a>` : ''); };
  const schools = () => `<h2>For schools</h2><p>A school buys 1 license for each teacher. Each license runs for 12 months, and then access ends. An administrator gives each teacher their access and sees their progress, their knowledge check score, and their certificate code. What a teacher writes stays private to that teacher.</p>${C.packs.length ? `<p class="row">${C.packs.map(p => `<a class="btn secondary sm" href="${esc(p.url)}">${p.seats} teachers, ${money(p.price)}</a>`).join('')}</p>`
    : `<p><a class="btn secondary" href="${mailto('The Intentional Sprint for our school', 'School or district:\nNumber of teachers:\nWhen you would like to start:\n')}">Email about your school</a></p>`}`;
  const SUPPLEMENT = 'This is supplemental professional learning. Follow your school’s approved procedures, assigned responsibilities, and all required IEP and safety supports. The course is not a license, state certification, or district-approved credential. Nothing here replaces school policy, training, professional supervision, or an IEP team decision.';

  function landing() {
    const c = C.course, k = c.check;
    draw('welcome', 'A course for special education teachers', `<p class="kicker">For special education teachers</p><h1 class="hero">${esc(c.title)}</h1><p class="hero-sub">${esc(c.subtitle)}</p>
      <div class="row cta-row">${doors()}<a class="btn quiet" href="#/signin">Sign in</a></div>
      <div class="factbar"><div><b>${c.lessons.length} lessons</b><span>In order, at your own pace</span></div><div><b>${c.pages.length} pages to print</b><span>For you and your paraprofessional</span></div><div><b>Final knowledge check</b><span>Pass with ${k.pass} of ${k.questions}</span></div><div><b>Certificate</b><span>With your name and school</span></div></div>
      <p class="promise reading">${esc(c.promise)}</p>
      <h2>The ${c.lessons.length} lessons</h2><p class="reading">In each lesson you make decisions, read why each answer works or does not, and write your own response. Then you plan it for your own classroom.</p>
      <ol class="dash-list lessons">${c.lessons.map(l => `<li class="dash-row"><span class="num">${l.number}</span><div class="dash-main"><p class="dash-title">${esc(l.title)}</p><p class="dash-goal">${esc(l.goal)}</p><p class="dash-pair"><b>In their course:</b> ${esc(l.pairs)}</p></div></li>`).join('')}</ol>
      <h2>The ${c.pages.length} pages to print</h2><p class="reading">Each one prints with your name at the bottom, and you can use it as many times as you like with your classroom team.</p>
      <ul class="pagelist">${c.pages.map(p => `<li><b>${esc(p.title)}</b><span>${esc(p.purpose)}</span></li>`).join('')}</ul>
      <h2>The course your paraprofessional takes</h2><p class="reading">Paraprofessional Practice is the course for classroom paraprofessionals. The 2 courses use the same words, so you and your paraprofessional hear the same thing.</p><p><a class="btn secondary" href="${PRACTICE}">See Paraprofessional Practice</a></p>
      ${schools()}
      <p class="small muted reading" style="margin-top:32px">${esc(c.closing)}</p><p class="small muted reading">${SUPPLEMENT}</p>`, 'dash');
  }

  const SIGNIN = { too_many_attempts: 'Too many tries. Wait 15 minutes and try again.', access_revoked: 'This access was closed, usually because the purchase was refunded. Email us if that is not right.', bad_email: 'Enter your full email address.', bad_key: 'Enter your whole course key.', not_configured: 'Sign-in is not ready yet. Email us and we will help you.' };
  async function signIn(email, key) {
    const r = await open('api/public/signin', { email, key }).catch(() => null);
    if (r && r.ok) { keep(r.data); me = null; store.set('sprint.email', email); return ''; }
    return !r ? 'The course did not answer. Check your connection and try again.' : SIGNIN[r.data.error] || (r.status < 500 ? 'That email and key do not match. Check both and try again.' : 'Something went wrong on our side. Try again in a minute.');
  }
  function signinPage(message = '', email = '', key = '') {
    draw('signin', 'Sign in', `<div class="reading center narrow"><p class="eyebrow">Sign in</p><h1>Enter your email and course key</h1>
      <p>Use the email you used at checkout and the course key from your purchase. There is no password to create or remember.</p>
      <form class="surface stack" novalidate><div class="field"><label for="email">Purchase email</label><input id="email" type="email" autocomplete="email" inputmode="email" value="${esc(email || store.get('sprint.email') || '')}"></div>
      <div class="field"><label for="key">Course key<span class="hint">It is in your Payhip receipt email and on your Payhip purchase page. If your school enrolled you, it is in your enrollment email.</span></label><input id="key" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(key)}"></div>
      <p class="notice warn" role="alert" ${message ? '' : 'hidden'}>${esc(message)}</p><button class="btn" type="submit">Sign in</button></form>
      <p class="small muted" style="margin-top:20px">Your key works only with that email, and we cannot change it. This device stays signed in until you sign out. Cannot find your key? <a href="#/help">Go to Help</a>.</p>${C.buy ? `<p class="small muted">Not purchased yet? <a href="${esc(C.buy.url)}">Get the course, ${money(C.buy.price)}</a>.</p>` : ''}</div>`);
    const f = $('form', app), err = $('.notice', f), b = $('.btn', f);
    f.onsubmit = async e => {
      e.preventDefault(); b.disabled = true; b.textContent = 'Signing in…'; err.hidden = true;
      const wrong = await signIn($('#email').value, $('#key').value);
      if (!wrong) return go(back && back !== '#/signin' ? back : '#/home');
      b.disabled = false; b.textContent = 'Sign in'; err.textContent = wrong; err.hidden = false;
    };
  }
  /** The button in a school's enrollment email carries the email and the key after the #, so no server log ever has them. */
  async function start(code) {
    try { history.replaceState(null, '', '#/signin'); } catch { /* this viewer keeps no history */ }
    let email = '', key = '';
    try { [email, key] = decodeURIComponent(escape(atob(code.replace(/-/g, '+').replace(/_/g, '/')))).split('\n'); } catch { /* a cut-off link */ }
    if (!email || !key) return signinPage('That link was cut off. Enter your email and the course key from your enrollment email.');
    app.innerHTML = '<p class="muted">Signing you in…</p>'; back = '';
    const wrong = await signIn(email, key);
    if (wrong) signinPage(wrong, email, key); else go('#/home');
  }

  function closed() {
    const ended = me?.reason === 'school_license_ended', s = C.course.support.email;
    draw('closed', 'No access yet', `<div class="reading center narrow"><p class="eyebrow">Signed in as ${esc(me?.email || '')}</p>${ended
      ? `<h1>Your school’s license has ended</h1><p>The lessons closed when your school’s license ended. Ask the person who enrolled you whether your school plans to renew it. Your work is saved, and a certificate you already earned stays valid.</p><p>You can also buy your own copy with this same email. Your work will be here.</p>`
      : `<h1>This email does not have the course yet</h1><p>The course opens for the email used at checkout. If you purchased in the last few minutes, wait 2 minutes, then select Check again.</p><p>If you used a different email at checkout, sign out and sign in with that one. We cannot change the email on a purchase.</p>`}
      <div class="row">${C.buy ? `<a class="btn" href="${esc(C.buy.url)}">Get the course, ${money(C.buy.price)}</a>` : ''}<button class="btn secondary" type="button" data-again>Check again</button><button class="btn quiet" type="button" data-out>Sign out</button></div>
      <p class="small muted" style="margin-top:20px">Need help? Email <a href="${mailto('The Intentional Sprint: access')}">${esc(s)}</a>.</p></div>`);
    $('[data-again]').onclick = async () => { me = null; render(); }; $('[data-out]').onclick = signOut;
  }

  async function home(at) {
    await whoami(true); if (!me.entitled) return closed();
    const c = C.course, n = c.lessons.length, done = c.lessons.filter(l => state(l.number) === 'complete').length, next = c.lessons.find(l => state(l.number) !== 'complete'), k = c.check, passed = !!me.completion;
    const [to, title, goal, act] = next ? [`#/lesson-${next.number}`, `Lesson ${next.number}. ${next.title}`, next.goal, state(next.number) === 'in_progress' ? 'Continue lesson' : 'Start lesson']
      : passed ? ['#/certificate', 'View your certificate', 'You finished the course. Your certificate is ready to print.', 'View certificate']
      : ['#/check', 'Take the knowledge check', `${k.questions} questions. Pass with ${k.pass} correct answers. You can try again if you need to.`, 'Open knowledge check'];
    const pct = Math.round(100 * done / n);
    draw('home', 'Course home', `${me.notice ? `<p class="notice warn">${esc(me.notice)}</p>` : ''}<p class="kicker">For special education teachers</p><h1>${esc(c.title)}</h1><p class="lede">${esc(c.subtitle)}</p><p class="promise">${esc(c.promise)}</p>
      <div class="dash-top"><a class="nextstep" href="${to}"><span class="ns-label">Your next step</span><span class="ns-title">${esc(title)}</span><span class="ns-goal">${esc(goal)}</span><span class="btn">${act}</span></a>
      <div class="progress-card"><p class="ns-label">Your progress</p><p class="pc-big">${done} of ${n}</p><p class="pc-sub">lessons complete</p><div class="pc-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Course progress"><span style="width:${pct}%"></span></div><p class="small muted" style="margin:14px 0 0">Your work saves to your account, so you can continue on any device.</p></div></div>
      <h2>Your lessons</h2><p class="muted">Each lesson is the teacher’s side of lessons your paraprofessional takes in Paraprofessional Practice.</p>
      <ol class="dash-list lessons">${c.lessons.map(l => { const s = state(l.number); return `<li class="dash-row ${s === 'not_started' ? '' : s}"><span class="num">${l.number}</span><div class="dash-main"><p class="dash-title">${esc(l.title)}</p><p class="dash-goal">${esc(l.goal)}</p><p class="dash-pair"><b>In their course:</b> ${esc(l.pairs)}</p></div><div class="dash-act">${pill(s)}<a class="btn sm secondary" href="#/lesson-${l.number}"><span>${PILL[s][2]}</span><span class="visually-hidden"> Lesson ${l.number}</span></a></div></li>`; }).join('')}</ol>
      <h2>Finish the course</h2><div class="dash-cards"><a class="dcard" href="#/check"><span class="dg-chip" style="background:var(--check)">Check</span><b>${esc(k.heading)}</b><span>${passed ? `You passed. Your best score is ${me.check.best} of ${k.questions}.` : `${k.questions} questions. Pass with ${k.pass} correct answers. It opens after the lessons.`}</span><span class="dlink">${passed ? 'Take it again' : me.check.tries ? 'Try again' : 'Start knowledge check'}</span></a>
      <a class="dcard" href="#/certificate"><span class="dg-chip" style="background:var(--keep)">Keep</span><b>Your certificate</b><span>It shows your name, your school, the dates and your score.</span><span class="dlink">See the certificate</span></a></div>
      <h2 id="printables">Pages to print</h2><p class="muted">Open a page to see it and save the PDF.</p>${cards(c.pages.map(p => p.id))}
      <h2>Your work</h2><p class="muted">See everything you wrote in 1 place. You can print it or save it as a PDF.</p><p><a class="btn secondary" href="#/work">Open my work</a></p>
      <p class="small muted" style="margin-top:28px">${esc(c.closing)}</p>`, 'dash');
    hang(app); if (at) $(`#${at}`).scrollIntoView();
    return !!at;
  }

  // ---------------------------------------------------------------- 1 lesson

  let lesson = null;
  const asks = b => { const q = nameOf(b), n = q.startsWith('“') ? q : `“${q}”`; return { decision: `Answer the decision ${n}`, check: 'Answer “Show what you learned” correctly', sort: `Complete the sort ${n}`, written: `Write your response for ${n}`, tool: `Add an idea to ${n}` }[b.type]; };
  async function lessonPage(num) {
    const at = C.course.lessons.findIndex(l => l.number === +num); if (at < 0) return go('#/home');
    await whoami(); if (!me.entitled) return closed();
    const d = await api(`content/lesson-${num}`), l = d.lesson, prev = C.course.lessons[at - 1], next = C.course.lessons[at + 1];
    lesson = { key: l.key, number: l.number, blocks: l.blocks, decisions: d.decisions, feedback: d.feedback, responses: d.responses, status: d.status, open: d.requirements };
    draw(`lesson-${num}`, `Lesson ${num}. ${l.title}`, `<article>${crumb(`Lesson ${num} of ${C.course.lessons.length}`)}
      <div class="row" style="justify-content:space-between"><p class="eyebrow" style="margin:0">Lesson ${num}</p><span data-pill>${pill(d.status)}</span></div><h1>${esc(l.title)}</h1>
      <div class="goalcard"><div><p class="gc-label">Your goal</p><p class="gc-goal">${esc(l.goal)}</p></div><div><p class="gc-label">Why it matters</p><p>${esc(l.why)}</p></div><div><p class="gc-label">By the end</p><p>${esc(l.outcome)}</p></div></div>
      <p class="pair"><strong>In Paraprofessional Practice.</strong> ${esc(l.pairs)}</p>${l.words?.length ? `<details class="wordsbox" open><summary>Words to know</summary><p class="wb-all">You will see each word in action in this lesson.</p><dl>${l.words.map(w => `<div><dt>${esc(w.t)}</dt><dd>${esc(w.d)}</dd></div>`).join('')}</dl></details>` : ''}
      <nav class="tracker" aria-label="Where you are in this lesson"><div class="tk-row"><span class="tk-now"></span><span class="tk-count"></span></div><div class="tk-bar"></div></nav>
      <div class="reading">${l.blocks.map(b => DRAW[b.type](b, lesson)).join('')}</div>
      ${l.print.length ? `<section class="block printables"><h2>${l.print.length === 1 ? 'Print this page' : 'Print these pages'}</h2>${cards(l.print, true)}</section>` : ''}
      <section class="block done-box"><div style="flex:1;min-width:240px"><strong class="dn-title"></strong><p class="small muted dn-note" style="margin:4px 0 0"></p><ul class="reqs"></ul></div><button class="btn" type="button">Mark lesson complete</button></section>
      ${pager(prev ? [`#/lesson-${prev.number}`, `Previous: ${prev.title}`] : ['#/home', 'Course home'], next ? [`#/lesson-${next.number}`, `Next: ${next.title}`] : ['#/check', `Next: ${C.course.check.heading}`])}</article>`);
    needs(d.requirements); wire(); hang(app); tracker();
  }
  /** What is still open in this lesson. The course decides it, and this only shows it. */
  function needs(list) {
    if (!lesson || !list) return; lesson.open = list;
    const full = lesson.status === 'complete', begun = full || list.some(r => r.met) || lesson.status === 'in_progress', box = $('.done-box'); if (!box) return;
    if (begun && !full) lesson.status = 'in_progress';
    $('[data-pill]').innerHTML = pill(lesson.status);
    $('.dn-title', box).textContent = full ? 'Lesson complete.' : 'Finish this lesson';
    $('.dn-note', box).textContent = full ? 'You can come back and practice again any time.' : 'Finish the activities listed below to complete this lesson.';
    $('.btn', box).hidden = full;
    $('.reqs', box).innerHTML = full ? '' : list.map(r => `<li class="${r.met ? 'met' : 'unmet'}"><span class="reqpill">${r.met ? 'Done' : 'To do'}</span> <a href="#" data-to="${esc(r.id)}">${esc(asks(lesson.blocks.find(b => b.id === r.id)))}</a></li>`).join('');
    $$('[data-to]', box).forEach(a => { a.onclick = e => { e.preventDefault(); const s = $(`[data-block="${CSS.escape(a.dataset.to)}"]`), f = $('input, textarea, select', s); s.scrollIntoView({ block: 'start' }); if (f) f.focus({ preventScroll: true }); }; });
  }
  const TRY = '<p class="notice warn">That did not go through. Check your connection and try again.</p>';
  function wire() {
    const here = lesson;
    $$('.choices').forEach(box => {
      const s = box.closest('[data-block]'), fb = $('.fb', box); let turn = 0;
      $$('.pick', box).forEach(p => p.addEventListener('change', async () => {
        const mine = ++turn; $$('.opt', box).forEach(o => o.classList.remove('correct', 'incorrect')); fb.innerHTML = '<p class="muted small">Checking your choice…</p>';
        try {
          const r = await api('answer', { body: { item: here.key, block: s.dataset.block, choice: p.value } }); if (mine !== turn) return;
          p.closest('.opt').classList.add(r.correct ? 'correct' : 'incorrect'); fb.innerHTML = feedback(r); if (lesson === here) needs(r.requirements);
        } catch (e) { if (mine !== turn) return; if (e.status === 401 || e.status === 403) return fail(e); p.checked = false; fb.innerHTML = TRY; }
      }));
    });
    $$('[data-checksort]').forEach(b => { b.onclick = async () => {
      const s = b.closest('[data-block]'), picks = $$('select', s), fb = $('.fb', s), empty = picks.find(p => !p.value);
      if (empty) { fb.innerHTML = '<p class="notice warn">Choose a category for every item first.</p>'; empty.focus(); return; }
      b.disabled = true;
      try {
        const r = await api('sort', { body: { item: here.key, block: s.dataset.block, placements: Object.fromEntries(picks.map(p => [p.dataset.item, p.value])) } });
        r.results.forEach(x => { const res = $('.res', picks.find(p => p.dataset.item === x.id).parentElement); res.hidden = false; res.className = `res ${x.correct ? 'ok' : 'no'}`; res.textContent = said(x); });
        fb.innerHTML = sorted(r.solved); if (lesson === here) needs(r.requirements);
      } catch (e) { if (e.status === 401 || e.status === 403) return fail(e); fb.innerHTML = TRY; }
      b.disabled = false;
    }; });
    $$('[data-field]').forEach(t => { t.addEventListener('input', () => saver.put(here.key, t.dataset.field, t.value)); t.addEventListener('blur', () => saver.flush()); });
    $$('.modelbox').forEach(d => d.addEventListener('toggle', () => { $('summary', d).textContent = d.open ? 'Hide the model' : 'Show a model'; }));
    const done = $('.done-box .btn'), say = $('.done-box .dn-note');
    done.onclick = async () => {
      done.disabled = true; await saver.flush();
      try {
        const r = await api('complete', { body: { item: here.key } }); here.status = 'complete'; me = null; needs(r.requirements);
        const next = C.course.lessons.find(l => l.number === here.number + 1); say.innerHTML = next ? `Your work is saved. <a href="#/lesson-${next.number}">Go to Lesson ${next.number}</a>.` : 'Your work is saved. <a href="#/check">Open the knowledge check</a>.';
      } catch (e) {
        if (e.status === 409) { needs(e.data.requirements); say.textContent = 'A few things are still open:'; } else if (e.status === 401 || e.status === 403) return fail(e);
        else say.textContent = 'That did not go through. Check your connection and try again.';
      }
      done.disabled = false;
    };
  }
  /** The bar that shows where you are in a lesson. */
  let follow = null;
  function tracker() {
    const tk = $('.tracker'), secs = $$('.reading > section.block, .done-box'), bar = $('.tk-bar', tk), names = [], top = $('.topbar');
    secs.forEach((el, i) => { const hd = $('h2, h3', el); names.push(el.matches('.done-box') ? 'Finish' : el.dataset.kind === 'check' ? 'Check for understanding' : hd ? hd.textContent.trim() : i ? names[i - 1] : 'Opening'); });
    const off = () => getComputedStyle(top).position === 'static' ? 0 : top.offsetHeight, line = () => off() + tk.offsetHeight + 90;
    secs.forEach((el, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tk-seg'; b.title = names[i]; b.setAttribute('aria-label', `Go to ${names[i]}`);
      b.onclick = () => { scrollTo({ top: el.getBoundingClientRect().top + scrollY - line() + 24, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el.tabIndex = -1; el.focus({ preventScroll: true }); };
      bar.append(b);
    });
    follow = () => {
      if (!tk.isConnected) return;
      tk.style.top = `${off()}px`; let c = 0; const y = line(); secs.forEach((el, i) => { if (el.getBoundingClientRect().top <= y) c = i; });
      if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 4) c = secs.length - 1;
      $('.tk-now', tk).textContent = names[c]; $('.tk-count', tk).textContent = `Part ${c + 1} of ${secs.length}`;
      $$('.tk-seg', bar).forEach((b, i) => { b.classList.toggle('done', i < c); b.classList.toggle('now', i === c); if (i === c) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    };
    follow();
  }
  ['scroll', 'resize'].forEach(e => addEventListener(e, () => follow && follow(), { passive: true }));

  // ---------------------------------------------------------------- 1 page to print, and everything they wrote

  async function printable(id) {
    const all = C.course.pages, i = all.findIndex(p => p.id === id), p = all[i]; if (!p) return go('#/pages');
    await whoami(); if (!me.entitled) return closed();
    draw(`page-${id}`, p.title, `<article>${crumb('<a href="#/pages">Pages to print</a>')}<p class="eyebrow">${esc(p.used)}</p><h1>${esc(p.title)}</h1><p class="lede">${esc(p.purpose)}</p>
      <div class="row savepdf"><button class="btn" type="button" data-save>Save the PDF</button>${p.lessons.map(n => `<a class="btn quiet" href="#/lesson-${n}">Open Lesson ${n}</a>`).join('')}</div><p class="notice warn pdferr" role="alert" hidden></p>
      <p class="small muted">Your PDF has your name at the bottom. Print it for the adults on your classroom team.</p>
      <div class="sheets">${p.pages.map((s, k) => `<figure class="sheet ${s.w > s.h ? 'wide' : ''}"><img data-picture="${id}-p${k + 1}" data-name="${esc(p.title)}" alt="${esc(p.title)}${p.pages.length > 1 ? `, page ${k + 1} of ${p.pages.length}` : ''}, ready to print" width="${s.w}" height="${s.h}">${p.pages.length > 1 ? `<figcaption>Page ${k + 1} of ${p.pages.length}</figcaption>` : ''}</figure>`).join('')}</div>
      ${pager(i ? [`#/page-${all[i - 1].id}`, `Previous: ${all[i - 1].title}`] : ['#/pages', 'Pages to print'], i + 1 < all.length ? [`#/page-${all[i + 1].id}`, `Next: ${all[i + 1].title}`] : ['#/home', 'Back to course home'])}</article>`);
    $('[data-save]').onclick = e => savePdf(e.target, `page/${id}`, `${p.title.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')}.pdf`); hang(app);
  }
  async function work() {
    await whoami(); if (!me.entitled) return closed();
    const d = await api('work'), any = l => l.work.some(w => w.answers.some(a => a.value.trim()));
    draw('work', 'Your work', `<article>${crumb('Your work')}<h1>Your work</h1><p class="lede">Everything you wrote in this course.</p><p class="row savepdf"><button class="btn" type="button">Print my work</button></p>
      ${d.lessons.filter(any).map(l => `<section class="block"><h2>Lesson ${l.number}. ${esc(l.title)}</h2>${l.work.filter(w => w.answers.some(a => a.value.trim())).map(w => `<h3>${esc(w.heading)}</h3><p class="muted">${esc(w.prompt)}</p>${w.answers.filter(a => a.value.trim()).map(a => `<p class="mine"><b>${esc(a.label)}</b><span>${esc(a.value)}</span></p>`).join('')}`).join('')}</section>`).join('') || '<p class="notice">You have not written anything yet. Start with Lesson 1.</p>'}</article>`);
    $('.savepdf .btn').onclick = () => print();
  }

  // ---------------------------------------------------------------- the final knowledge check

  const some = n => `${n} question${n === 1 ? '' : 's'}`;
  async function check() {
    await whoami(true); if (!me.entitled) return closed();
    const s = await api('check/status'), p = me.profile || {}, seat = me.seat || {}, [first, ...rest] = (seat.name || '').split(' ');
    const field = (id, label, fill, value, hint) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="text" maxlength="${hint ? 80 : 40}" autocomplete="${fill}" value="${esc(value || '')}">${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
    draw('check', 'Knowledge check', `<article class="reading">${crumb('Knowledge check')}<h1>${esc(s.heading)}</h1>${paras(s.intro)}${s.open.length
      ? `<div class="notice"><p style="margin:0 0 8px"><strong>The knowledge check opens after all ${C.course.lessons.length} lessons.</strong> ${s.open.length === 1 ? 'This lesson is still open:' : 'These lessons are still open:'}</p><ul class="bullets" style="margin:0">${s.open.map(n => `<li><a href="#/lesson-${n}">Lesson ${n}. ${esc(C.course.lessons.find(l => l.number === n).title)}</a></li>`).join('')}</ul></div>`
      : `<form id="certinfo" class="surface" novalidate><h2>Your certificate details</h2><p class="muted">Please write these the way you want them printed on your certificate.</p><div class="twofields">${field('cfn', 'First name', 'given-name', p.first_name || first)}${field('cln', 'Last name', 'family-name', p.last_name || rest.join(' '))}</div>${field('csch', 'School', 'organization', p.school || seat.school, 'The school where you work. If you are not at a school yet, write your district or “Independent learner”.')}<p class="notice warn" id="cerr" role="alert" hidden></p><button class="btn" type="submit">Start the knowledge check</button></form>`}</article>`);
    const f = $('#certinfo'); if (!f) return;
    f.oninput = () => { $('#cerr').hidden = true; };
    f.onsubmit = async e => {
      e.preventDefault(); const err = $('#cerr'), v = id => $(`#${id}`).value.trim().replace(/\s+/g, ' '), empty = ['cfn', 'cln', 'csch'].find(id => !v(id)), b = $('.btn', f);
      if (empty) { err.textContent = 'Enter your first name, last name, and school.'; err.hidden = false; $(`#${empty}`).focus(); return; }
      err.hidden = true; b.disabled = true;
      try { me.profile = (await api('profile', { body: { first_name: v('cfn'), last_name: v('cln'), school: v('csch') } })).profile; questions(await api('check/start', { body: {} })); }
      catch (x) { if (x.status === 401 || x.status === 403) return fail(x); err.textContent = 'The questions did not open. Check your connection and try again.'; err.hidden = false; b.disabled = false; }
    };
  }
  function questions(a) {
    draw('check', 'Knowledge check', `<article class="reading">${crumb('Knowledge check')}<p class="eyebrow">Knowledge check: attempt ${a.attempt_no}</p><h1 tabindex="-1">Choose the strongest response for each scenario</h1><p class="muted">${some(a.total)}. Pass mark ${a.pass}. Your answers are not saved until you submit.</p>
      <form id="aform" novalidate><div class="qs">${a.questions.map((q, i) => `<fieldset class="q" data-q="${esc(q.id)}"><legend><span class="qn">${i + 1}.</span> <span class="maps">Lesson ${q.lesson}</span><span class="qs-story">${esc(q.scenario)}</span><span class="qs-ask">${esc(q.question)}</span></legend><div class="options">${q.options.map((o, k) => `<label class="opt"><input class="pick" type="radio" name="${esc(q.id)}" value="${esc(o.id)}"><span class="k" aria-hidden="true">${LETTERS[k]}</span><span>${esc(o.text)}</span></label>`).join('')}</div></fieldset>`).join('')}</div>
      <label class="attest"><input type="checkbox" id="attest"> <span>${esc(a.attest)}</span></label><p class="notice warn" id="aerr" role="alert" hidden></p><button class="btn" type="submit">Submit my answers</button></form></article>`);
    scrollTo(0, 0); $('h1', app).focus({ preventScroll: true });
    const f = $('#aform'), err = $('#aerr'), stop = (text, at) => { err.textContent = text; err.hidden = false; at.before(err); err.scrollIntoView({ block: 'center' }); };
    f.onsubmit = async e => {
      e.preventDefault(); const sets = $$('.q', f), picked = q => ($('input:checked', q) || {}).value, empty = sets.filter(q => !picked(q)), b = f.querySelector('.btn');
      if (empty.length) return stop(`${some(empty.length)} ${empty.length > 1 ? 'are' : 'is'} unanswered. Question ${sets.indexOf(empty[0]) + 1} is the first.`, empty[0]);
      if (!$('#attest').checked) return stop('Check the box to confirm these answers are your own work.', $('.attest', f));
      err.hidden = true; b.disabled = true; b.textContent = 'Scoring your answers…';
      try { const r = await api('check/submit', { body: { attempt: a.attempt, attest: true, answers: Object.fromEntries(sets.map(q => [q.dataset.q, picked(q)])) } }); me = null; results(a, r); }
      catch (x) { b.disabled = false; b.textContent = 'Submit my answers'; if (x.status === 401) return stop('Your session ended before we could score this. Open Sign in in a new tab, sign in, then select Submit my answers here.', b); stop(x.message === 'already_submitted' ? 'These answers were already scored. Open the knowledge check again to see where you are.' : 'Your answers did not go through. Check your connection and select Submit my answers again.', b); }
    };
  }
  function results(a, r) {
    const ok = r.passed, wrong = r.review.filter(x => !x.correct), count = {}; wrong.forEach(x => { count[x.lesson] = (count[x.lesson] || 0) + 1; });
    const text = (q, id) => esc(q.options.find(o => o.id === id).text);
    draw('check', 'Knowledge check', `<article class="reading">${crumb('Knowledge check')}<p class="eyebrow">Knowledge check: results</p><h1 tabindex="-1">${ok ? 'You passed the knowledge check' : 'Not yet. Review and try again'}</h1><p class="score">${r.score} <span>of ${r.total}</span></p><p class="muted">Pass mark ${r.pass}.</p>
      <p class="notice ${ok ? 'ok' : 'warn'}">${ok ? 'Your certificate is ready.' : r.show ? 'Read each explanation below, look back at the lessons listed, and try again when you are ready.' : `Look back at the lessons below, then try again with the questions in a new order. The correct answers appear after you pass, or after your 3rd attempt. This was attempt ${r.attempt_no}.`}</p>
      <p>${ok ? '<a class="btn" href="#/certificate">Continue to your certificate</a>' : '<button class="btn secondary" type="button" data-back>Back to the knowledge check</button>'}</p>
      ${wrong.length ? `<h2>Lessons to revisit</h2><ul class="bullets">${Object.keys(count).map(n => `<li><a href="#/lesson-${n}">Lesson ${n}. ${esc(C.course.lessons.find(l => l.number === +n).title)}</a>, ${some(count[n])} to review</li>`).join('')}</ul>` : ''}
      ${r.show ? `<h2>Review</h2>${r.review.map((x, i) => { const q = a.questions.find(y => y.id === x.id); return `<div class="q"><span class="qn">${i + 1}.</span><span class="maps">Lesson ${x.lesson}</span><span class="qs-story">${esc(q.scenario)}</span><span class="qs-ask">${esc(q.question)}</span><div class="feedback now ${x.correct ? 'ok' : 'no'}"><div class="fb-label">${x.correct ? 'Correct' : 'Not correct'}</div><p><strong>You chose: </strong>${text(q, x.chosen)}</p><p>${esc(x.why)}</p>${x.correct ? '' : `<p><strong>Strongest response: </strong>${text(q, x.best)}</p><p>${esc(x.bestWhy)}</p>`}</div></div>`; }).join('')}` : ''}</article>`);
    scrollTo(0, 0); $('h1', app).focus({ preventScroll: true }); const b = $('[data-back]'); if (b) b.onclick = () => render();
  }

  // ---------------------------------------------------------------- the certificate

  async function certificate() {
    await whoami(true); if (!me.entitled) return closed();
    const c = C.course.certificate, d = C.course.done, v = me.completion ? await api('certificate') : null, about = esc(c.about).replace('10-minute', '<span class="nb">10-minute</span>');
    const cell = (label, value = '') => `<div><p class="c-v">${esc(value)}</p><p class="c-cap">${label}</p></div>`, s = C.course.support.email;
    draw('certificate', 'Your certificate', `<article>${crumb('Your certificate')}${v
      ? `<h1>${esc(d.heading)}</h1><p class="lede">${esc(d.text)}</p><p class="row savepdf"><button class="btn" type="button" data-save>Save the PDF</button><button class="btn secondary" type="button" data-print>Print the certificate</button><a class="btn quiet" href="#/check">Take the knowledge check again</a></p><p class="notice warn pdferr" role="alert" hidden></p><p class="muted">${esc(c.tip)}${v.emailed ? ` We also emailed the PDF to ${esc(v.email)}.` : ''}</p>`
      : `<h1>Your certificate</h1><p class="lede">This is the certificate. After you pass the knowledge check, it shows your name, your school, the dates and your score.</p><p class="row savepdf"><a class="btn" href="#/check">Open the knowledge check</a></p>`}
      <div class="cert"><div class="c-frame"><img class="c-logo" src="./ie-header-logo.png" width="1000" height="149" alt="Intentional Education"><p class="c-kicker">${esc(c.kicker)}</p><p class="c-title">${esc(c.title)}</p><p class="c-bar" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></p>
      <p class="c-to">${esc(c.to)}</p><p class="c-name" style="--fit:${Math.min(1, 34 / Math.max(1, v ? v.name.length : 1))}">${esc(v?.name)}</p><p class="c-cap">Name</p><p class="c-school">${esc(v?.school)}</p><p class="c-cap">School</p><p class="c-for">${esc(c.for)}</p><p class="c-about">${about}</p>
      <div class="c-row">${cell('Start date', v?.from)}${cell('Completion date', v?.date)}${cell('Knowledge check', v?.score)}</div><div class="c-row c-sign">${cell('Teacher signature')}${cell('Date signed')}</div><p class="c-fine">${esc(c.fine)}</p></div></div><p class="c-again muted">${esc(c.fine)}</p>
      ${v ? `<p class="muted">Certificate code <strong>${esc(v.certificate_id)}</strong>. Your school or district can check it at <a href="#/verify/${esc(v.certificate_id)}">${esc(v.verify.replace(/^https?:\/\//, '').replace(/\/[^/]*$/, ''))}</a>. If your name or school is not right, email <a href="${mailto('The Intentional Sprint: my certificate', `Certificate code: ${v.certificate_id}\nMy name should read:\nMy school should read:\n`)}">${esc(s)}</a> and we will fix it.</p><div class="block summary surface"><h2>What to do next</h2>${bullets(d.next, esc, '')}</div>` : ''}
      ${pager(['#/home', 'Course home'], ['#/pages', 'Pages to print'])}</article>`);
    if (v) { $('[data-print]').onclick = () => print(); $('[data-save]').onclick = e => savePdf(e.target, 'certificate?format=pdf', 'The_Intentional_Sprint_Certificate.pdf'); }
  }
  async function verify(code) {
    const form = `<form class="row" novalidate style="align-items:flex-end"><div class="field" style="flex:1;min-width:220px;margin:0"><label for="code">Certificate code</label><input id="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="IS-XXXX-XXXX" value="${esc(code || '')}"></div><button class="btn" type="submit">Check the code</button></form>`;
    const r = code ? await open(`verify/${encodeURIComponent(code)}`) : null, d = r?.data; if (r && !r.ok && r.status !== 404) throw fault('', r.status);
    draw('verify', 'Check a certificate', `<div class="reading center narrow"><p class="eyebrow">Check a certificate</p><h1>${!code ? 'Enter a certificate code' : d.valid ? 'This certificate is valid' : 'No certificate has that code'}</h1>${d?.valid ? `<div class="surface stack"><p style="margin:0"><strong>${esc(d.name)}</strong></p><p style="margin:0">${esc(d.course)}</p><p class="muted" style="margin:0">Completed ${esc(d.completed)}. Certificate ${esc(d.certificate_id)}.</p><p class="small muted">${esc(d.note)}</p></div><p style="margin-top:24px">Check another code:</p>` : `<p>${code ? 'Check the code and try again. ' : ''}The code is on the teacher’s certificate email. It looks like IS-XXXX-XXXX.</p>`}${form}</div>`);
    $('form', app).onsubmit = e => { e.preventDefault(); const v = $('#code').value.trim().toUpperCase(); if (v) go(`#/verify/${encodeURIComponent(v)}`); };
  }

  // ---------------------------------------------------------------- help

  async function help() {
    await whoami().catch(() => null); const s = esc(C.course.support.email), card = (b, t) => `<div class="savecard"><b>${b}</b><span>${t}</span></div>`;
    draw('help', 'Help', `<article class="reading center" style="max-width:720px"><p class="eyebrow">Help</p><h1>Signing in, saving, printing, and privacy</h1>
      <h2>Signing in</h2><p>Sign in with the email you used at checkout and your course key. The key is in your Payhip receipt email and on your Payhip purchase page. It works only with that email. We cannot change the email on a purchase, and the course is non-refundable.</p><p>If your school enrolled you, use the email your school enrolled. Your enrollment email has your key and a Start my course button. Each device stays signed in until you sign out.</p>
      <h2>Saving</h2><p>Your choices and your writing save to your account as you work. Under each box you can see when it last saved. If it says Not saved yet, your connection dropped. Keep the page open and select Try again. Sign in on any device with the same email, and your work is there.</p>${me?.entitled ? '<p><a class="btn secondary" href="#/work">Open my work</a></p>' : ''}
      <h2>Printing</h2><p>Open a page to print and select Save the PDF. Your copy has your name at the bottom, and you can print it for the adults on your classroom team. After you pass the knowledge check, you can print your certificate or save it as a PDF.</p>
      <h2>What we save and why</h2><div class="savegrid">${card('Your account', 'Your email address, and the name and school on your certificate.')}${card('Your purchase', 'The Payhip order number, product, amount, and date.')}${card('Your work', 'The lessons you finish, your choices, and what you write.')}${card('Your knowledge check', 'Each attempt, its score, and the date.')}${card('Your certificate', 'Its dates, your score, and its code.')}${card('Security logs', 'Sign-in sessions and purchase notices from Payhip.')}</div>
      <ul class="bullets"><li>Supabase stores the course and handles sign-in. Payhip processes payment. Microsoft 365 sends email.</li><li>We do not sell your personal information or use it for advertising. We use these services only to run the course, process purchases, keep your account, and send necessary messages.</li><li>If your school enrolled you, your school sees your progress, your knowledge check score, and your certificate code. What you write stays private to you.</li><li>Practice with invented names and details in this course. Never enter a real scholar’s name, initials, student record, or anything else that identifies a scholar or family. Real records belong only in the systems your school approved.</li></ul>
      <p>If you want us to delete your account and everything you wrote, email <a href="${mailto('The Intentional Sprint: delete my data')}">${s}</a> from your purchase email. We do it within 30 days. We keep the purchase records that accounting requires.</p>
      <h2>Who may use your copy</h2><p>Each purchase is for 1 teacher. You may print the pages for the adults on your classroom team. A school buys 1 license for each teacher.</p><p>${SUPPLEMENT}</p>
      <p class="small muted" style="margin-top:24px">Intentional Education LLC, intentionaleducation.us, <a href="${mailto('The Intentional Sprint')}">${s}</a>. <a href="#/verify">Check a certificate</a>.</p></article>`);
  }

  // ---------------------------------------------------------------- which page is open

  let back = '';
  const ROUTES = [
    [/^\/?$/, () => session ? home() : landing()], [/^\/about$/, landing], [/^\/signin$/, () => session ? go('#/home') : signinPage(note)], [/^\/start\/([\w-]+)$/, start],
    [/^\/home$/, () => home(), 1], [/^\/pages$/, () => home('printables'), 1], [/^\/lesson-(\d+)$/, lessonPage, 1], [/^\/page-([\w-]+)$/, printable, 1], [/^\/check$/, check, 1], [/^\/certificate$/, certificate, 1], [/^\/work$/, work, 1],
    [/^\/help$/, help], [/^\/verify(?:\/([\w%-]+))?$/, verify],
  ];
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  function fail(e) {
    if (e.status === 401) { note = 'Your session ended. Sign in again to continue. Your saved work is safe.'; keep(null); me = null; back = location.hash; signinPage(note); note = ''; menu(); return; }
    if (e.status === 403) { me = { ...(me || {}), entitled: false, reason: e.data?.reason }; closed(); return; }
    draw('wrong', 'Something went wrong', `<div class="reading center narrow"><h1>This page did not open</h1><p>${e.status ? 'Something went wrong on our side. Your saved work is safe.' : 'Check your connection. Your saved work is safe.'}</p><p class="row"><button class="btn" type="button">Try again</button><a class="btn quiet" href="#/help">Help</a></p></div>`); $('.btn', app).onclick = render;
  }
  function menu() {
    const links = session ? '<a class="btn quiet sm" href="#/home">Course home</a><a class="btn quiet sm" href="#/pages">Pages to print</a><a class="btn quiet sm" href="#/check">Knowledge check</a><a class="btn quiet sm" href="#/help">Help</a><button class="btn quiet sm" type="button" data-signout>Sign out</button>' : '<a class="btn quiet sm" href="#/about">About the course</a><a class="btn quiet sm" href="#/help">Help</a><a class="btn sm" href="#/signin">Sign in</a>';
    $$('.topbar nav').forEach(n => { n.innerHTML = links; }); $('.menu').open = false; $$('[data-signout]').forEach(b => { b.onclick = signOut; });
  }
  let turn = 0;
  async function render() {
    const mine = ++turn, path = (location.hash || '#/').slice(1), found = ROUTES.find(([re]) => re.test(path));
    if (!found) return go('#/');
    app.setAttribute('aria-busy', 'true'); await Promise.race([saver.flush(), new Promise(r => setTimeout(r, 2500))]); lesson = null; follow = null; if (mine !== turn) return;
    let placed = false;
    try {
      if (found[2] && !session) { back = `#${path}`; signinPage(''); } else placed = (await found[1](...path.match(found[0]).slice(1))) === true;
    } catch (e) { if (mine === turn) fail(e); }
    if (mine !== turn) return;
    app.setAttribute('aria-busy', 'false'); menu();
    const h = $('h1', app); if (h) { h.tabIndex = -1; if (!placed) { scrollTo(0, 0); h.focus({ preventScroll: true }); } } if (follow) follow();
  }
  addEventListener('hashchange', render);
  $('#unsaved .linkbtn').onclick = () => saver.flush();
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  (async function boot() {
    try { const r = await open('api/public/config'); if (!r.ok) throw fault('config', r.status); C = r.data; }
    catch (_) { app.innerHTML = '<div class="reading center narrow"><h1>The course did not open</h1><p>Check your connection and try again.</p><p><button class="btn" type="button">Try again</button></p></div>'; $('.btn', app).onclick = boot; return; }
    render();
  })();
})();
