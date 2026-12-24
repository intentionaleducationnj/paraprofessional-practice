/* The Intentional Sprint: the school administrator page. An administrator gives each teacher their access and sees who has finished.
   No lesson and nothing a teacher wrote reaches this page, and neither does a teacher's key: a key goes only to its owner's email.
   Built from the administrator page of Paraprofessional Practice. The questions it asks are on the page, not in pop-up boxes. */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const BASE = $('meta[name="api-base"]').content.replace(/\/$/, ''), app = $('#app'), nav = $('.topbar nav');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'sprint.admin', TOUR = 'sprint.admin.tour', HELP = 'info@intentionaleducation.us';
  const store = { get(s, k) { try { return JSON.parse(s().getItem(k)); } catch { return null; } }, set(s, k, v) { try { if (v == null) s().removeItem(k); else s().setItem(k, JSON.stringify(v)); } catch { /* this browser keeps nothing */ } } };
  const tab = () => sessionStorage, always = () => localStorage;
  let session = store.get(tab, KEY), data = null, filter = 'all', flash = '';
  const LABEL = { not_started: 'Not started', in_progress: 'In progress', reworking: 'Retaking the check', passed: 'Passed' };
  const day = d => d ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  const when = d => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const licenses = n => `${n} ${n === 1 ? 'license' : 'licenses'}`, EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const box = (cls, html) => `<div class="notice ${cls}" role="status">${html}</div>`;

  async function call(path, body, raw) {
    const r = await fetch(`${BASE}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { ...(session ? { authorization: `Bearer ${session.access_token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401 && session) { signOut('Your session ended. Sign in again.'); throw new Error('signed_out'); }
    if (raw && r.ok) return r.blob();
    const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'error'), { status: r.status });
    return j;
  }
  function signOut(message) { session = null; data = null; store.set(tab, KEY, null); signinPage(message); }

  // ---------------------------------------------------------------- signing in

  const WRONG = { too_many_attempts: 'Too many tries. Wait 15 minutes and try again.', not_admin: `That email and key open the course, but they are not set up as a school administrator. Email ${HELP}.` };
  function signinPage(message = '', filled = { email: '', key: '' }) {
    nav.innerHTML = '';
    app.innerHTML = `<div class="center narrow"><p class="eyebrow">The Intentional Sprint</p><h1 tabindex="-1">School administrator page</h1><p class="lede" style="margin-top:22px">Add your teachers, see who has finished, and send a new course key when someone needs one.</p>
      ${message ? box(filled.key ? 'ok' : 'warn', esc(message)) : ''}
      <form class="surface" style="margin-top:20px" novalidate><div class="field"><label for="em">Your school email</label><input id="em" type="email" autocomplete="email" value="${esc(filled.email)}"></div>
      <div class="field"><label for="ky">Your administrator key<span class="hint">It is in your administrator email. There is no password.</span></label><input id="ky" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="IE-XXXX-XXXX-XXXX" value="${esc(filled.key)}"></div>
      <p class="notice warn" role="alert" hidden></p><button class="btn" type="submit">Sign in</button><p style="margin:16px 0 0"><button type="button" class="linkbtn" data-lost>Email me my administrator key</button></p></form>
      <p class="small muted" style="margin-top:20px">If your school just bought a pack, your administrator email arrives within a few minutes. If it has not, enter the email you used at checkout and select Email me my administrator key.</p>
      <p class="small muted">Are you taking the course yourself? <a href="../">Go to the course</a>.</p></div>`;
    const err = $('form .notice'), say = t => { err.textContent = t; err.hidden = false; }, b = $('form .btn');
    $('form').onsubmit = async e => {
      e.preventDefault(); err.hidden = true; b.disabled = true;
      try { session = await call('public/signin', { email: $('#em').value, key: $('#ky').value }); store.set(tab, KEY, session); await load(); }
      catch (x) { if (x.message === 'signed_out') return; session = null; store.set(tab, KEY, null); b.disabled = false; say(WRONG[x.message] || (x.status >= 500 || !x.status ? 'The page did not answer. Check your connection and try again.' : 'That email and key do not match. Check both and try again.')); }
    };
    $('[data-lost]').onclick = async () => {
      const email = $('#em').value.trim(); if (!email) { say('Enter your school email first.'); $('#em').focus(); return; }
      const r = await call('public/admin-key-reset', { email }).catch(() => ({}));
      say(r.mail ? 'If that email is set up as a school administrator, a new key is on its way. Check your inbox and your spam folder. Any older key stops working.' : `Email ${HELP} and we will send you a key within 1 business day.`);
    };
  }

  // ---------------------------------------------------------------- the school's page

  async function load() {
    try { data = await call('admin/overview'); } catch (e) { if (e.status === 403) { session = null; store.set(tab, KEY, null); } throw e; }
    draw();
  }
  const personRow = (n = '', e = '') => { const k = Math.random().toString(36).slice(2, 8); return `<div class="prow"><div><label for="n${k}">Full name</label><input id="n${k}" type="text" class="pn" maxlength="80" autocomplete="off" value="${esc(n)}"></div><div><label for="e${k}">School email</label><input id="e${k}" type="email" class="pe" spellcheck="false" autocomplete="off" value="${esc(e)}"></div></div>`; };

  function draw() {
    const o = data.org, rows = data.roster, left = o.seats - o.used, count = s => rows.filter(r => r.status === s).length, online = o.source === 'payhip', naming = o.name_pending && !o.expired;
    const packs = online ? data.packs.filter(p => /^https:\/\/payhip\.com\//.test(p.url)).map(p => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${licenses(Number(p.seats))}</a>`).join(', ') : '';
    const term = o.expires_at ? `Your license runs ${o.starts_at ? `from ${day(o.starts_at)} ` : ''}through ${day(o.expires_at)}.` : '';
    nav.innerHTML = `<span class="who">${esc(data.admin)}</span><button class="btn quiet sm" type="button" data-tour>Take the tour</button><button class="btn quiet sm" type="button" data-out>Sign out</button>`;
    $('[data-out]').onclick = () => signOut(); $('[data-tour]').onclick = () => tour(0);
    const shown = rows.filter(r => filter === 'all' || r.status === filter), off = o.expired ? 'disabled' : '';
    app.innerHTML = `<p class="eyebrow">School administrator page</p><h1 tabindex="-1">${o.name_pending ? 'Your school' : esc(o.name)}</h1><p class="muted" style="margin-top:20px">${esc(data.course)}. ${o.used} of ${licenses(o.seats)} in use. ${term}${packs && !o.expired && !o.name_pending ? ` If you need more, buy a pack with this same email: ${packs}. The new licenses join this page and end on the same date.` : ''}</p>
      ${o.expired ? box('warn', `Your license has ended. You can still see and download your roster, and every certificate your teachers earned stays valid. ${packs ? `To start a new license, buy a pack with this same email: ${packs}.` : `Email ${HELP} to renew.`}`) : ''}<div data-flash>${flash}</div>
      ${naming ? `<section class="surface first"><h2>First, name your school</h2><p>Your school’s name greets your teachers in their invitations and prints on their pages and certificates. Write it the way your teachers and your district write it.</p>
        <form data-name novalidate><div class="field"><label for="org">School or district name</label><input id="org" type="text" maxlength="120" autocomplete="organization"></div><p class="notice warn" role="alert" hidden></p><button class="btn" type="submit">Save the name</button></form></section>` : ''}
      ${!rows.length && !o.name_pending && !o.expired ? `<section class="surface"><h2>How to get started</h2><ol class="gs"><li><strong>Choose a finish date and a time to work.</strong> Decide when you want your teachers finished, and when they can work on the course during the school day, such as a PD day or a prep period. Tell them both.</li>
        <li><strong>Add your teachers below.</strong> Enter each teacher’s name and school email, review the list, then confirm. Each teacher gets an email with a Start my course button and their own key.</li>
        <li><strong>Know when a license locks.</strong> You can correct an email or remove an assignment until that teacher signs in or 48 hours pass, whichever comes first. After that, a license can move 1 time, to the teacher who replaces someone who leaves.</li>
        <li><strong>Come back each week.</strong> Your roster shows who is in progress, who passed, and who needs time.</li></ol></section>` : ''}
      <div class="stats" data-at="stats">${[['Passed', count('passed')], ['Retaking the check', count('reworking')], ['In progress', count('in_progress')], ['Not started', count('not_started')], ['Licenses left', left]].map(([t, n]) => `<div class="stat"><b>${n}</b><span>${t}</span></div>`).join('')}</div>
      ${o.name_pending || o.expired ? '' : left < 1 ? `<section class="surface" data-at="add"><h2>Add teachers</h2><p style="margin:0">All ${licenses(o.seats)} are in use.${packs ? ` To add more teachers, buy a pack with this same email: ${packs}.` : ` Email ${HELP} to add more.`}</p></section>` : `<section class="surface" data-at="add"><h2>Add teachers</h2><p>Each teacher has their own license. Their name greets them in their invitation and fills in their certificate.</p>
        <div class="people">${Array.from({ length: Math.min(left, 3) }, () => personRow()).join('')}</div><p class="row" style="margin:14px 0"><button class="btn quiet sm" type="button" data-more>Add another teacher</button><button class="linkbtn" type="button" data-paste>Paste a list from a spreadsheet</button></p>
        <div class="ask" data-pastebox hidden><label for="paste">Paste 1 teacher on each line: full name, then email</label><textarea id="paste" spellcheck="false" placeholder="Maria Lopez, mlopez@school.org"></textarea><p class="row"><button class="btn secondary sm" type="button" data-usepaste>Fill in the rows</button></p></div>
        <p class="small muted" style="margin-top:14px">Check the spelling of each email. A teacher signs in with the exact email you enter. You can correct it or remove the assignment until they sign in or 48 hours pass, whichever comes first.</p><div data-review></div><button class="btn" type="button" data-check>Review assignments</button></section>`}
      <section class="surface" data-at="roster"><h2>Your roster</h2><p class="muted">You see each teacher’s name, progress, knowledge check score, and certificate code. What they write stays private to them.</p>
        ${rows.length ? `<div class="row" style="justify-content:space-between;margin-bottom:14px"><p class="filter" style="margin:0"><label for="flt">Show</label><select id="flt"><option value="all">Everyone</option>${Object.entries(LABEL).map(([k, v]) => `<option value="${k}"${filter === k ? ' selected' : ''}>${v}</option>`).join('')}</select></p><button class="btn secondary sm" type="button" data-csv>Download the roster</button></div>` : ''}
        ${shown.length ? `<table class="ros"><thead><tr>${['Teacher', 'Status', 'Lessons', 'Knowledge check', 'Completed', 'Certificate code', 'Actions'].map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${shown.map(r => row(r, off)).join('')}</tbody></table>` : `<p>${rows.length ? 'Nobody matches that choice.' : o.name_pending ? 'Name your school first, then add your teachers.' : 'Nobody is on your roster yet.'}</p>`}
        <p class="small muted" style="margin-top:16px">Send a new key helps the same teacher when they lose theirs. It does not use another license. Need help? Email ${esc(data.support)}.</p></section>`;
    flash = ''; wire(); if (!o.name_pending && !o.expired && !store.get(always, TOUR)) tour(0);
  }
  function row(r, off) {
    const b = (act, text) => `<button class="linkbtn" type="button" data-act="${act}" data-email="${esc(r.email)}" ${off}>${text}</button>`;
    const move = r.fix_until ? `${b('fix', 'Correct the email')}<br>${b('remove', 'Remove the assignment')}<span class="small muted">Until ${esc(when(r.fix_until))}, or until they sign in</span>`
      : `${r.reassignable ? b('reassign', 'Reassign the license') : ''}<span class="small muted">${r.reassigned ? 'This license moved 1 time and cannot move again' : 'Locked to this teacher. Reassign it only if they leave your school.'}</span>`;
    return `<tr data-row="${esc(r.email)}"><td data-col="Teacher">${r.name ? `<strong>${esc(r.name)}</strong><br>` : ''}${esc(r.email)}</td><td data-col="Status"><span class="pill ${r.status}">${LABEL[r.status]}</span></td><td data-col="Lessons">${r.items_done} of ${r.items_total}</td><td data-col="Knowledge check">${r.score == null ? '' : `${r.score} of ${r.total}`}${r.attempts ? `<span class="small muted">${r.attempts} ${r.attempts === 1 ? 'attempt' : 'attempts'}</span>` : ''}</td><td data-col="Completed">${esc(day(r.completed_at))}</td><td data-col="Certificate code" class="code">${esc(r.certificate_id || '')}</td><td data-col="Actions">${b('new-key', 'Send a new key')}<br>${move}</td></tr>`;
  }
  const failed = list => list.map(x => `<strong>${esc(x.email)}</strong>`).join(', ');
  /** What happened to the emails. A key is never shown here, so when an email does not send the way on is to send a new one. */
  const mailed = (title, list) => { const no = list.filter(x => !x.emailed), yes = list.length - no.length; return box(no.length ? 'warn' : 'ok', `<p style="margin:0"><strong>${esc(title)}</strong>${yes ? ` We emailed ${yes === 1 ? esc(list.find(x => x.emailed).email) : `${yes} teachers`} a Start my course button and their own key.` : ''}</p>${no.length ? `<p style="margin:8px 0 0">The email to ${failed(no)} did not send. In a few minutes, select Send a new key next to ${no.length === 1 ? 'their name' : 'each name'}.</p>` : ''}`); };
  const tell = async html => { flash = html; try { await load(); } catch (e) { if (e.message === 'signed_out') return; $('[data-flash]').innerHTML = html; } $('[data-flash]').scrollIntoView({ block: 'center' }); };

  function wire() {
    const on = (s, f) => { const el = $(s); if (el) el.onclick = f; }, form = $('[data-name]');
    if ($('#flt')) $('#flt').onchange = e => { filter = e.target.value; draw(); $('#flt').focus(); };
    on('[data-csv]', async () => { try { const u = URL.createObjectURL(await call('admin/roster.csv', null, true)), a = document.createElement('a'); a.href = u; a.download = 'the-intentional-sprint-roster.csv'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (e) { if (e.message !== 'signed_out') $('[data-flash]').innerHTML = box('warn', 'The roster did not download. Try again in a minute.'); } });
    if (form) form.oninput = () => { $('.notice', form).hidden = true; };
    if (form) form.onsubmit = async e => {
      e.preventDefault(); const name = $('#org').value.replace(/\s+/g, ' ').trim(), err = $('.notice', form); err.hidden = name.length > 1; if (name.length < 2) { err.textContent = 'Enter your school or district name.'; return; }
      try { await call('admin/school-name', { name }); await tell(box('ok', `Your school is ${esc(name)}. Now add your teachers.`)); } catch (x) { if (x.message !== 'signed_out') { err.textContent = 'We could not save that name. Try again.'; err.hidden = false; } }
    };
    on('[data-more]', () => { $('.people').insertAdjacentHTML('beforeend', personRow()); $$('.pn').pop().focus(); });
    on('[data-paste]', () => { $('[data-pastebox]').hidden = false; $('#paste').focus(); });
    on('[data-usepaste]', () => {
      const list = $('#paste').value.split(/\r?\n/).map(line => { const m = line.match(/[^\s,;<>\t]+@[^\s,;<>\t]+\.[^\s,;<>\t]+/); return m && [line.replace(m[0], '').replace(/[<>,;\t"]+/g, ' ').replace(/\s+/g, ' ').trim(), m[0].toLowerCase()]; }).filter(Boolean);
      if (!list.length) return; $$('.prow').filter(r => !$('.pn', r).value.trim() && !$('.pe', r).value.trim()).forEach(r => r.remove()); list.forEach(p => $('.people').insertAdjacentHTML('beforeend', personRow(...p))); $('[data-pastebox]').hidden = true; $('#paste').value = '';
    });
    on('[data-check]', review); $$('[data-act]').forEach(b => { b.onclick = () => ask(b); });
  }
  function review() {
    const at = $('[data-review]'), seen = new Set(), here = new Set(data.roster.map(r => r.email)), left = data.org.seats - data.org.used;
    const people = $$('.prow').map(r => ({ name: $('.pn', r).value.trim().replace(/\s+/g, ' '), email: $('.pe', r).value.trim().toLowerCase() })).filter(p => p.name || p.email).filter(p => !p.email || (!seen.has(p.email) && seen.add(p.email)));
    if (!people.length) { at.innerHTML = box('warn', 'Enter at least 1 name and school email.'); return; }
    const why = p => !p.name ? 'needs a full name' : !EMAIL.test(p.email) ? 'needs a complete email' : here.has(p.email) ? 'is already on your roster' : '', good = people.filter(p => !why(p)), go = good.slice(0, left);
    at.innerHTML = `<div class="ask" style="margin:0 0 16px"><h3 style="margin-top:0">Review your assignments</h3><p>You are about to use ${go.length} of your ${licenses(left)} left. Check each name and email letter by letter.</p><ul class="bullets">${people.map(p => `<li><strong>${esc(p.name || 'No name')}</strong>, ${esc(p.email || 'no email')}${why(p) ? `. This one ${why(p)}, so it will be skipped.` : go.includes(p) ? '' : '. You have no license left for this one.'}</li>`).join('')}</ul><div class="row"><button class="btn" type="button" data-send ${go.length ? '' : 'disabled'}>Confirm and send invitations</button><button class="btn quiet" type="button" data-back>Go back</button></div></div>`;
    $('[data-back]', at).onclick = () => { at.innerHTML = ''; };
    $('[data-send]', at).onclick = async e => {
      e.target.disabled = true; e.target.textContent = 'Sending…';
      const NOT = { invalid_email: 'is not a complete email', already_on_roster: 'is already on your roster', already_has_access: 'already has the course', no_seats_left: 'needs another license' };
      try { const r = (await call('admin/add', { people: go })).results, ok = r.filter(x => x.result === 'added'), no = r.filter(x => x.result !== 'added'); await tell((ok.length ? mailed(`${ok.length} ${ok.length === 1 ? 'teacher' : 'teachers'} added.`, ok) : '') + (no.length ? box('warn', no.map(x => `${esc(x.email)} ${NOT[x.result] || 'was not added'}.`).join(' ')) : '')); }
      catch (x) { if (x.message !== 'signed_out') at.innerHTML = box('warn', x.message === 'too_many' ? 'Add up to 200 teachers at a time.' : 'We could not add your teachers. Try again.'); }
    };
    at.scrollIntoView({ block: 'nearest' });
  }

  /** What an administrator can do for 1 teacher. The question opens under their name. */
  const NO = { already_started: 'This teacher has signed in, so the license is locked to them. If they left your school, use Reassign the license.', locked: 'More than 48 hours have passed, so the license is locked to this teacher. If they left your school, use Reassign the license.', already_has_access: 'That email already has the course.', invalid_email: 'Enter a complete email.', same_email: 'That is the same email.', use_correct_or_remove: 'You can still correct this email or remove the assignment. Use one of those.', already_reassigned: 'This license was already reassigned 1 time. It cannot move again.', license_expired: 'Your license has ended.' };
  function ask(b) {
    const { act, email } = b.dataset, at = b.closest('tr'), field = (id, label, type, value = '') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="${type}" autocomplete="off" spellcheck="false" maxlength="254" value="${esc(value)}"></div>`; $$('.askrow').forEach(x => x.remove());
    const [text, fields, button] = {
      'new-key': [`Send a new key to ${esc(email)}? Their old key stops working.`, '', 'Send a new key'],
      fix: ['Type the right school email for the same teacher. The key sent to the misspelled email stops working.', field('fx', 'Correct email', 'email', email), 'Correct the email'],
      remove: [`Remove the assignment for ${esc(email)}? Their key stops working, and you can give the license to another teacher.`, '', 'Remove the assignment'],
      reassign: [`Use this when a teacher leaves your school. ${esc(email)} loses access and leaves your roster, so download your roster first if you want their record. A certificate they earned stays valid. A license can move 1 time.`, field('rn', 'Full name of the teacher who takes over', 'text') + field('re', 'Their school email', 'email'), 'Reassign the license'],
    }[act];
    at.insertAdjacentHTML('afterend', `<tr class="askrow"><td colspan="7"><form class="ask" novalidate><p>${text}</p>${fields}<p class="notice warn" role="alert" hidden></p><div class="row"><button class="btn sm" type="submit">${button}</button><button class="btn quiet sm" type="button" data-no>Cancel</button></div></form></td></tr>`);
    const f = $('.askrow form'), err = $('.notice', f), go = $('.btn', f), first = $('input', f) || go; first.focus(); f.scrollIntoView({ block: 'nearest' }); $('[data-no]', f).onclick = () => { $('.askrow').remove(); b.focus(); };
    f.onsubmit = async e => {
      e.preventDefault(); const v = id => ($(`#${id}`)?.value || '').trim(); err.hidden = true; go.disabled = true;
      try {
        if (act === 'new-key') await tell(mailed('The old key no longer works.', [await call('admin/new-key', { email })]));
        if (act === 'fix') { const r = await call('admin/fix-email', { email, new_email: v('fx') }); await tell(mailed(`The license now belongs to ${r.email}.`, [r])); }
        if (act === 'remove') { await call('admin/remove', { email }); await tell(box('ok', `The assignment for ${esc(email)} was removed. You can give that license to another teacher.`)); }
        if (act === 'reassign') { if (!v('rn')) throw new Error('no_name'); const r = await call('admin/reassign', { email, new_email: v('re'), new_name: v('rn') }); await tell(mailed(`The license now belongs to ${r.email}.`, [r])); }
      } catch (x) { if (x.message === 'signed_out') return; err.textContent = x.message === 'no_name' ? 'Enter their full name.' : NO[x.message] || 'That did not go through. Try again.'; err.hidden = false; go.disabled = false; }
    };
  }

  // ---------------------------------------------------------------- the short tour

  const STEPS = [[null, 'Welcome to your school page', 'This short tour shows how to give teachers access and see who has finished. You can open it again from Take the tour.'],
    ['stats', 'Your numbers', 'See who passed, who is working, and who has not started. Licenses left shows how many teachers you can still add.'],
    ['add', 'Add teachers', 'Enter each teacher’s name and school email, or paste a list from a spreadsheet. Select Review assignments, check each one, then select Confirm and send invitations. Each teacher gets their own email with a Start my course button.'],
    ['roster', 'Your roster', 'See each teacher’s progress, knowledge check score, and certificate code. You can send a new key, correct an email, or download the roster for your files.'],
    [null, 'You are ready', `Tell your teachers when you want them finished and when they can work on the course. Questions? Email ${HELP}.`]];
  function tour(i) {
    $$('.tour').forEach(x => x.remove()); $$('.tour-on').forEach(x => x.classList.remove('tour-on')); const s = STEPS[i]; if (!s) { store.set(always, TOUR, 1); return; }
    const at = s[0] && $(`[data-at="${s[0]}"]`); if (s[0] && !at) return tour(i + 1);
    const c = document.createElement('div'); c.className = 'tour'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', s[1]);
    c.innerHTML = `<p class="small muted">Step ${i + 1} of ${STEPS.length}</p><h3>${s[1]}</h3><p>${s[2]}</p><div class="row"><button class="btn sm" type="button" data-next>${i === STEPS.length - 1 ? 'Done' : 'Next'}</button>${i < STEPS.length - 1 ? '<button class="linkbtn" type="button" data-skip>Skip the tour</button>' : ''}</div>`;
    document.body.append(c); if (at) { at.classList.add('tour-on'); at.scrollIntoView({ block: 'center' }); }
    $('[data-next]', c).onclick = () => tour(i + 1); if ($('[data-skip]', c)) $('[data-skip]', c).onclick = () => tour(STEPS.length); $('[data-next]', c).focus({ preventScroll: true });
  }

  // The welcome email links here with the email and the key after the #, so no server ever has them. They fill in, and the address is cleared.
  function start() {
    const m = location.hash.match(/^#\/start\/([\w-]+)$/); let filled = null;
    if (m) { try { const [email, key] = decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))).split('\n'); if (email && key) filled = { email, key }; } catch { /* a cut-off link */ } try { history.replaceState(null, '', location.pathname); } catch { /* this viewer keeps no history */ } }
    if (m) { session = null; store.set(tab, KEY, null); return signinPage(filled ? 'Your email and administrator key are filled in. Select Sign in.' : 'That link was cut off. Enter your email and the key from your administrator email.', filled || undefined); }
    if (session) load().catch(() => { if (session) app.innerHTML = '<div class="center narrow"><h1>This page did not open</h1><p style="margin-top:22px">Check your connection and open it again.</p></div>'; else signinPage(); }); else signinPage();
  }
  addEventListener('hashchange', () => { if (/^#\/start\//.test(location.hash)) start(); });
  start();
})();
