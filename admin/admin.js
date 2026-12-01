// School administrator page for Paraprofessional Practice. No course content and no learner answers reach this page.
(() => {
  const API = document.querySelector('meta[name="api-base"]').content.replace(/\/$/, '');
  const app = document.getElementById('app'), nav = document.getElementById('nav');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'pp-admin-session';
  let session = null; try { session = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (_) { /* none */ }
  let data = null, filter = 'all', flash = '';
  const LABEL = { not_started: 'Not started', in_progress: 'In progress', reworking: 'Reworking the knowledge check', passed: 'Passed' };
  const RESULT = { added: 'Added', invalid_email: 'Not a valid email', already_on_roster: 'Already on your roster', already_has_access: 'Already has access to the course', no_seats_left: 'No licenses left' };
  const when = d => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const TOUR_DONE = 'pp-admin-tour-done';
  const seenTour = () => { try { return localStorage.getItem(TOUR_DONE) === '1'; } catch (_) { return true; } };
  const markTour = () => { try { localStorage.setItem(TOUR_DONE, '1'); } catch (_) { /* private mode */ } };
  const day = d => d ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '';

  async function call(path, opts = {}) {
    const r = await fetch(`${API}/api/${path}`, { method: opts.body ? 'POST' : 'GET', headers: { ...(session ? { authorization: `Bearer ${session.access_token}` } : {}), ...(opts.body ? { 'content-type': 'application/json' } : {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    if (r.status === 401 && session) { signOut('Your session ended. Sign in again.'); throw new Error('signed_out'); }
    if (opts.raw) return r;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || 'error'); e.status = r.status; throw e; }
    return j;
  }
  function signOut(msg) { session = null; data = null; sessionStorage.removeItem(KEY); signinView(msg); }
  function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

  function signinView(msg, pre) {
    nav.innerHTML = '';
    app.innerHTML = `<article class="reading"><p class="eyebrow">Paraprofessional Practice</p><h1>School administrator page</h1>
      <p class="lede">Add your staff, see who has finished, and send a new course key when someone needs one.</p>
      ${msg ? `<p class="notice warn">${esc(msg)}</p>` : ''}
      <form id="f" class="surface stack" style="max-width:520px">
        <div class="field"><label for="em">Your school email</label><input id="em" type="email" autocomplete="email" required></div>
        <div class="field"><label for="ky">Your administrator key</label><input id="ky" type="text" autocomplete="off" spellcheck="false" placeholder="IE-XXXX-XXXX-XXXX" required><span class="hint">First time here? Enter your school email and select Email me my administrator key. There is no password.</span></div>
        <p id="err" class="notice warn" hidden></p>
        <button class="btn" type="submit">Sign in</button>
        <p class="small"><button type="button" class="linkbtn" id="lost">Email me my administrator key</button></p>
      </form>
      <p class="small muted">Taking the course yourself? <a href="./">Go to the course sign-in</a>.</p></article>`;
    const err = document.getElementById('err');
    if (pre) { document.getElementById('em').value = pre.email; document.getElementById('ky').value = pre.key; }
    document.getElementById('f').addEventListener('submit', async ev => {
      ev.preventDefault(); err.hidden = true;
      try {
        const r = await fetch(`${API}/api/public/signin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: document.getElementById('em').value, key: document.getElementById('ky').value }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        session = j; sessionStorage.setItem(KEY, JSON.stringify(j)); await load();
      } catch (e) {
        if (e.message === 'signed_out') return;
        err.textContent = e.message === 'too_many_attempts' ? 'Too many tries. Wait 15 minutes and try again.' : e.message === 'not_admin' ? 'That email and key open the course, but they are not set up as a school administrator. Email info@intentionaleducation.us.' : 'That email and key do not match. Check both and try again.';
        err.hidden = false; session = null; sessionStorage.removeItem(KEY);
      }
    });
    document.getElementById('lost').addEventListener('click', async () => {
      const em = document.getElementById('em').value.trim();
      if (!em) { err.textContent = 'Enter your school email first.'; err.hidden = false; return; }
      const r = await fetch(`${API}/api/public/admin-key-reset`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: em }) });
      const j = await r.json().catch(() => ({}));
      err.textContent = j.mail ? 'If that email is set up as a school administrator, your key is on its way. Check your inbox and spam folder. Any older key stops working.' : 'Email info@intentionaleducation.us and we will send you a key within 1 business day.';
      err.hidden = false;
    });
  }

  async function load() {
    try { data = await call('admin/overview'); } catch (e) { if (e.message === 'signed_out') return; if (e.status === 403) { const m = 'not_admin'; session = null; sessionStorage.removeItem(KEY); throw new Error(m); } throw e; }
    render();
  }

  function render() {
    const o = data.org, rows = data.roster, n = s => rows.filter(r => r.status === s).length;
    nav.innerHTML = `<span class="small muted" style="margin-right:12px">${esc(data.admin)}</span><button class="btn quiet" id="tourbtn" type="button">Take the tour</button><button class="btn quiet" id="out" type="button">Sign out</button>`;
    document.getElementById('out').addEventListener('click', () => signOut());
    document.getElementById('tourbtn').addEventListener('click', () => tour(0));
    const shown = rows.filter(r => filter === 'all' || r.status === filter);
    app.innerHTML = `<p class="eyebrow">School administrator page</p><h1>${esc(o.name)}</h1>
      <p class="muted">${esc(data.course)}. ${o.used} of ${o.seats} licenses in use${o.expires_at ? `. Your license runs through ${esc(day(o.expires_at))}` : ''}.</p>
      ${o.expired ? '<p class="notice warn">Your license has ended. You can still see and download your roster. Email info@intentionaleducation.us to renew.</p>' : ''}
      ${flash}
      ${rows.length === 0 ? `<section class="surface stack" id="start" style="margin:16px 0"><h2>Getting started</h2><ol class="gs">
        <li><strong>Choose paid time and a finish date.</strong> Write them on the cover sheet you received with your license, so staff know when to take the course.</li>
        <li><strong>Assign licenses below.</strong> 1 school email per adult. Review the list, then confirm. ${data.mail ? 'Each person gets an email with a Start my course button and their own course key.' : 'You will see each person’s key 1 time to share with them.'}</li>
        <li><strong>Know when licenses lock.</strong> You can correct an email or remove an assignment until the person signs in for the first time or 48 hours pass, whichever comes first.</li>
        <li><strong>Hand out the cover sheet.</strong> It tells staff when, where and who to ask.</li>
        <li><strong>Come back each week.</strong> Your roster shows who is in progress, who passed and who needs time.</li></ol></section>` : ''}
      <div class="stats" id="stats"><div class="stat"><b>${n('passed')}</b><span>Passed</span></div><div class="stat"><b>${n('reworking')}</b><span>Reworking the knowledge check</span></div><div class="stat"><b>${n('in_progress')}</b><span>In progress</span></div><div class="stat"><b>${n('not_started')}</b><span>Not started</span></div><div class="stat"><b>${o.seats - o.used}</b><span>Licenses left</span></div></div>
      <section class="surface stack" id="addsec" style="margin-bottom:24px"><h2>Add staff</h2>
        <p class="small muted">Each adult needs their own license and their own key. Paste school emails, 1 per line, then select Review assignments.</p>
        <label for="emails" class="small"><strong>Staff emails</strong></label><textarea id="emails" spellcheck="false" ${o.expired ? 'disabled' : ''}></textarea>
        <p class="notice small" style="margin:0"><strong>Before you assign.</strong> Each license belongs to 1 named adult. You can correct an email or remove an assignment until that person signs in for the first time or 48 hours pass, whichever comes first. Then the license is locked to them.</p>
        <div id="review"></div>
        <div class="row"><button class="btn" id="add" type="button" ${o.expired ? 'disabled' : ''}>Review assignments</button><span class="small muted">${data.mail ? 'Each person gets an email with a Start my course button and their own key.' : 'You will see each key 1 time. Download the list and share each key with its owner.'} Check spelling: a license locks to its email once the person signs in, or after 48 hours.</span></div>
      </section>
      <section class="surface stack" id="rostersec"><div class="row" style="justify-content:space-between"><h2>Your roster</h2>
        <div class="row"><label class="small" for="flt">Show</label><select id="flt"><option value="all">Everyone</option>${Object.entries(LABEL).map(([k, v]) => `<option value="${k}" ${filter === k ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn secondary" id="csv" type="button" data-tour="csv">Download roster</button></div></div>
        <p class="small muted">You see status, the knowledge check score and the certificate code. Written answers stay private to each learner.</p>
        ${shown.length ? `<div class="tablewrap"><table class="ros"><thead><tr><th>Staff member</th><th>Status</th><th>Lessons and scenarios</th><th>Knowledge check</th><th>Completed</th><th>Certificate code</th><th>Actions</th></tr></thead><tbody>
        ${shown.map(r => `<tr><td>${r.name ? `<strong>${esc(r.name)}</strong><br>` : ''}${esc(r.email)}</td><td><span class="pill ${r.status}">${LABEL[r.status]}</span></td><td>${r.items_done} of ${r.items_total}</td>
          <td>${r.score != null ? `${r.score} of ${r.total}` : ''}${r.attempts ? `<br><span class="small muted">${r.attempts} ${r.attempts === 1 ? 'try' : 'tries'}</span>` : ''}</td><td>${esc(day(r.completed_at))}</td><td class="keys">${esc(r.certificate_id || '')}</td>
          <td class="acts"><button class="linkbtn" data-act="new-key" data-email="${esc(r.email)}" ${o.expired ? 'disabled' : ''}>Send a new key</button>${r.fix_until ? `<br><button class="linkbtn" data-act="fix" data-email="${esc(r.email)}" ${o.expired ? 'disabled' : ''}>Correct email</button> <span class="small muted">or</span> <button class="linkbtn" data-act="remove" data-email="${esc(r.email)}" ${o.expired ? 'disabled' : ''}>Remove assignment</button><br><span class="small muted">Until ${esc(when(r.fix_until))}, or until they sign in</span>` : `<br><span class="small muted">Locked to this person${r.status === 'not_started' ? ' (48 hours passed)' : ' (signed in)'}</span>`}</td></tr>`).join('')}</tbody></table></div>`
        : `<p class="muted">${rows.length ? 'Nobody matches that filter.' : 'Nobody is on your roster yet. Add your first staff member above.'}</p>`}
        <p class="small muted">Each license belongs to 1 named adult. You can fix a misspelled email or remove a license until that person signs in or 48 hours pass, whichever comes first. After that it is locked to them, so 1 license can never be shared. Send a new key replaces a lost key for the same person. Need help? Email ${esc(data.support)}.</p>
      </section>`;
    flash = '';
    document.getElementById('flt').addEventListener('change', e => { filter = e.target.value; render(); });
    document.getElementById('csv').addEventListener('click', async () => { const r = await call('admin/roster.csv', { raw: true }); if (r.ok) download('paraprofessional-practice-roster.csv', await r.text(), 'text/csv'); });
    document.getElementById('add').addEventListener('click', review);
    app.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => act(b.dataset.act, b.dataset.email)));
    if (!seenTour()) setTimeout(() => tour(0), 300);
  }

  // ---------- setup tour ----------
  const STEPS = [
    { t: 'Welcome to your school page', b: 'This 1-minute tour shows how to give staff access and see who has finished. You can open it again any time from Take the tour.' },
    { el: '#stats', t: 'Your numbers', b: 'See who passed, who is working, and who has not started. Licenses left shows how many you can still give.' },
    { el: '#addsec', t: 'Assign licenses', b: 'Paste school emails, 1 per line, and select Review assignments. Check each email, then select Confirm and send invitations. Each adult gets their own email with a Start my course button and a personal course key.' },
    { el: '#rostersec', t: 'Your roster', b: 'Status, progress, the knowledge check score and the certificate code for each person. Written answers stay private to each learner.' },
    { el: '.acts', t: 'When licenses lock', b: 'You can correct an email or remove an assignment until the person signs in for the first time or 48 hours pass, whichever comes first. Then the license is locked to that person. Send a new key helps the same person if they lose theirs, and it does not use another license.' },
    { el: '[data-tour="csv"]', t: 'Keep a record', b: 'Download roster gives you a spreadsheet for your files or your district.' },
    { t: 'You are ready', b: 'Hand out the cover sheet so staff know their paid time and finish date. Questions? Email info@intentionaleducation.us.' },
  ];
  function tour(i) {
    document.querySelectorAll('.tour-card,.tour-on').forEach(x => x.classList.contains('tour-card') ? x.remove() : x.classList.remove('tour-on'));
    const st = STEPS[i]; if (!st) { markTour(); return; }
    const target = st.el ? document.querySelector(st.el) : null;
    if (st.el && !target) { tour(i + 1); return; }
    const card = document.createElement('div'); card.className = 'tour-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', st.t);
    card.innerHTML = `<p class="small muted">Step ${i + 1} of ${STEPS.length}</p><h3>${esc(st.t)}</h3><p>${esc(st.b)}</p>
      <div class="row">${i ? '<button class="btn quiet" type="button" data-t="back">Back</button>' : ''}<button class="btn" type="button" data-t="next">${i === STEPS.length - 1 ? 'Done' : 'Next'}</button><button class="linkbtn" type="button" data-t="skip">Skip the tour</button></div>`;
    document.body.appendChild(card);
    if (target) { target.classList.add('tour-on'); target.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    card.querySelector('[data-t="next"]').addEventListener('click', () => tour(i + 1));
    const back = card.querySelector('[data-t="back"]'); if (back) back.addEventListener('click', () => tour(i - 1));
    card.querySelector('[data-t="skip"]').addEventListener('click', () => { card.remove(); if (target) target.classList.remove('tour-on'); markTour(); });
    card.querySelector('[data-t="next"]').focus();
  }

  function keyBox(title, list) {
    const mailed = list.filter(x => x.emailed), shown = list.filter(x => x.key);
    if (!shown.length) return `<section class="notice stack" style="margin:16px 0"><p><strong>${esc(title)}</strong></p><p class="small">We emailed ${mailed.length === 1 ? esc(mailed[0].email) : `all ${mailed.length} people`} a Start my course button and their own key.</p></section>`;
    const csv = 'Email,Course key\r\n' + shown.map(x => `${x.email},${x.key}`).join('\r\n') + '\r\n';
    window.__ppKeys = csv;
    list = shown;
    return `<section class="notice stack" style="margin:16px 0"><p><strong>${esc(title)}</strong></p>
      <p class="small">${mailed.length ? `We emailed ${mailed.length}. ` : ''}${shown.length === 1 ? 'This key' : 'These keys'} could not be emailed, so ${shown.length === 1 ? 'it shows' : 'they show'} here 1 time. Share each key only with its owner. It works only with their email.</p>
      <table class="ros"><tbody>${list.map(x => `<tr><td>${esc(x.email)}</td><td class="keys">${esc(x.key)}</td></tr>`).join('')}</tbody></table>
      <p><button class="btn secondary" type="button" id="dlkeys">Download these keys</button></p></section>`;
  }
  function afterRender() { const b = document.getElementById('dlkeys'); if (b) b.addEventListener('click', () => download('course-keys.csv', window.__ppKeys, 'text/csv')); }

  function review() {
    const box = document.getElementById('review');
    const emails = [...new Set(document.getElementById('emails').value.split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean))];
    if (!emails.length) { box.innerHTML = '<p class="notice warn">Paste at least 1 school email.</p>'; return; }
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, onRoster = new Set(data.roster.map(r => r.email)), left = data.org.seats - data.org.used;
    const good = emails.filter(e => ok.test(e) && !onRoster.has(e));
    box.innerHTML = `<section class="surface stack" style="border:2px solid var(--ink)"><h3 style="margin:0">Review your assignments</h3>
      <p class="small">You are about to assign ${good.length} of your ${left} available ${left === 1 ? 'license' : 'licenses'}. Check each email letter by letter.</p>
      <ul>${emails.map(e => `<li>${esc(e)}${!ok.test(e) ? ' <strong>(not a complete email, will be skipped)</strong>' : onRoster.has(e) ? ' <strong>(already on your roster, will be skipped)</strong>' : ''}</li>`).join('')}</ul>
      ${good.length > left ? `<p class="notice warn">You have ${left} ${left === 1 ? 'license' : 'licenses'} left. Only the first ${left} will be added.</p>` : ''}
      <p class="small">Licenses left after this: <strong>${Math.max(0, left - good.length)}</strong></p>
      <div class="row"><button class="btn" type="button" id="confirmadd" ${good.length && left ? '' : 'disabled'}>Confirm and send invitations</button><button class="btn quiet" type="button" id="backadd">Go back</button></div></section>`;
    document.getElementById('backadd').addEventListener('click', () => { box.innerHTML = ''; });
    document.getElementById('confirmadd').addEventListener('click', () => add(good));
  }
  async function add(emails) {
    if (!emails || !emails.length) return;
    try {
      const out = await call('admin/add', { body: { emails } });
      const added = out.results.filter(r => r.result === 'added'), other = out.results.filter(r => r.result !== 'added');
      flash = (added.length ? keyBox(`${added.length} staff added`, added) : '') +
        (other.length ? `<div class="notice warn" style="margin:16px 0"><p><strong>${other.length} not added</strong></p><ul>${other.map(r => `<li>${esc(r.email)}: ${RESULT[r.result] || 'Not added'}</li>`).join('')}</ul></div>` : '');
    } catch (e) { if (e.message === 'signed_out') return; flash = `<p class="notice warn">${e.message === 'too_many' ? 'Add up to 200 emails at a time.' : e.message === 'license_expired' ? 'Your license has ended.' : 'We could not add those emails. Try again.'}</p>`; }
    await load(); afterRender();
  }
  async function act(kind, email) {
    try {
      if (kind === 'new-key') { const out = await call('admin/new-key', { body: { email } }); flash = keyBox(`New key for ${email}. The old key no longer works.`, [out]); }
      else if (kind === 'fix') {
        const to = (prompt(`Correct the spelling of ${email}. Type the right school email for the same person:`, email) || '').trim();
        if (!to || to.toLowerCase() === email) return;
        const out = await call('admin/fix-email', { body: { email, new_email: to } }); flash = keyBox(`Corrected. The license now belongs to ${out.email}. The key sent to ${email} no longer works. The 48-hour window does not restart.`, [out]);
      }
      else { if (!confirm(`Remove the assignment for ${email}? Their key stops working and the license becomes available again for another staff member.`)) return; await call('admin/remove', { body: { email } }); flash = `<p class="notice">The assignment for ${esc(email)} was removed. That license is available again.</p>`; }
    } catch (e) { if (e.message === 'signed_out') return; const M = { already_started: 'This person has signed in, so the license is locked to them.', locked: 'More than 48 hours have passed, so the license is locked to this person. Email info@intentionaleducation.us if something is wrong.', already_has_access: 'That email already has access to the course.', invalid_email: 'That is not a complete email address.', same_email: 'That is the same email.' }; flash = `<p class="notice warn">${M[e.message] || 'That did not work. Try again.'}</p>`; }
    await load(); afterRender();
  }

  // The welcome email links here with the email and key after the #, so they never reach a server. Fill them in, then clear the address bar.
  const m = location.hash.match(/^#\/start\/([A-Za-z0-9_-]+)$/);
  let pre = null;
  if (m) {
    try { const t = decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))).split('\n'); if (t.length === 2) pre = { email: t[0], key: t[1] }; } catch (_) { /* bad link */ }
    history.replaceState(null, '', location.pathname);
  }
  // A start link opened in a tab that already shows this page changes only the part after the #. Reload so it is read.
  window.addEventListener('hashchange', () => { if (/^#\/start\//.test(location.hash)) location.reload(); });
  if (pre) { session = null; sessionStorage.removeItem(KEY); signinView('Your email and administrator key are filled in. Select Sign in.', pre); }
  else if (session) load().catch(() => signinView()); else signinView();
})();
