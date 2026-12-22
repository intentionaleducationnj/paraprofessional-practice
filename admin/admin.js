// School administrator page for Paraprofessional Practice. No course content and no learner answers reach this page.
// This file lives on the public course site (admin/admin.js), not in the Supabase function. Prepared 2026-12-10 for the
// school pack: a school from a Payhip purchase names itself before adding staff, sees its start and end dates, and can
// reassign a locked license once when an employee leaves. Everything else is the file that is live today.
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
  const personRow = (dis, n = '', e = '') => `<tr class="prow"><td><input type="text" class="pn" maxlength="80" autocomplete="off" aria-label="Full name" value="${esc(n)}" ${dis ? 'disabled' : ''}></td><td><input type="email" class="pe" spellcheck="false" autocomplete="off" aria-label="School email" value="${esc(e)}" ${dis ? 'disabled' : ''}></td></tr>`;
  function parseLine(line) {
    const m = line.match(/[^\s,;<>\t]+@[^\s,;<>\t]+\.[^\s,;<>\t]+/); if (!m) return null;
    const name = line.replace(m[0], '').replace(/[<>,;\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    return { name, email: m[0].toLowerCase() };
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
      <p class="small muted">Just bought a school pack? Your administrator email arrives within a few minutes of your purchase. If it has not, enter the email you used at checkout above and select Email me my administrator key.</p>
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
    const pending = !!o.name_pending, selfServe = o.source === 'payhip';
    // Pack listings a school that bought online can buy more licenses from. Each link opens its Payhip page.
    const packs = selfServe && Array.isArray(data.packs) ? data.packs.filter(p => p && /^https:\/\/payhip\.com\//.test(p.url)) : [];
    const packLinks = packs.map(p => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${Number(p.seats)} licenses</a>`).join(', ');
    nav.innerHTML = `<span class="small muted" style="margin-right:12px">${esc(data.admin)}</span><button class="btn quiet" id="tourbtn" type="button">Take the tour</button><button class="btn quiet" id="out" type="button">Sign out</button>`;
    document.getElementById('out').addEventListener('click', () => signOut());
    document.getElementById('tourbtn').addEventListener('click', () => tour(0));
    const shown = rows.filter(r => filter === 'all' || r.status === filter);
    const term = o.starts_at && o.expires_at ? `Your license runs from ${esc(day(o.starts_at))} through ${esc(day(o.expires_at))}` : o.expires_at ? `Your license runs through ${esc(day(o.expires_at))}` : '';
    app.innerHTML = `<p class="eyebrow">School administrator page</p><h1>${pending ? 'Your school' : esc(o.name)}</h1>
      <p class="muted">${esc(data.course)}. ${o.used} of ${o.seats} licenses in use${term ? `. ${term}` : ''}.${packs.length && !o.expired && !pending ? ` Need more licenses? Buy a pack with this same email. They join this page and end on the same date: ${packLinks}.` : ''}</p>
      ${o.expired ? `<p class="notice warn">Your license has ended. You can still see and download your roster, and every certificate your staff earned stays valid.${packs.length ? ` To start a new license, buy a school pack with this same email: ${packLinks}.` : ' Email info@intentionaleducation.us to renew.'}</p>` : ''}
      ${flash}
      ${pending && !o.expired ? `<section class="surface stack" id="namesec" style="margin:16px 0;border:2px solid var(--ink)"><h2>First, name your school</h2>
        <p class="small">Your school's name greets your staff in their invitations and prints on their workbooks and certificates, so it comes first. Write it the way your staff and your district write it.</p>
        <form id="namef" class="row" style="align-items:flex-end"><div class="field" style="flex:1;min-width:260px"><label for="orgname">School or district name</label><input id="orgname" type="text" maxlength="120" autocomplete="organization" required></div><button class="btn" type="submit">Save the name</button></form>
        <p id="nameerr" class="notice warn" hidden></p></section>` : ''}
      ${rows.length === 0 && !pending ? `<section class="surface stack" id="start" style="margin:16px 0"><h2>Getting started</h2><ol class="gs">
        <li><strong>Set a finish date and a time to work.</strong> Decide the date you want staff finished, and when they can work on the course during the school day, such as a PD day, a prep period or a set hour each week. ${selfServe ? 'Tell staff both dates when you hand out their access.' : 'Write both on the cover sheet, so staff know when to take the course.'}</li>
        <li><strong>Assign licenses below.</strong> Enter each person's name and school email. Review the list, then confirm. ${data.mail ? 'Each person gets an email with a Start my course button and their own course key.' : 'You will see each person’s key 1 time to share with them.'}</li>
        <li><strong>Know when licenses lock.</strong> You can correct an email or remove an assignment until the person signs in for the first time or 48 hours pass, whichever comes first. After that, a license can move once, to the person who replaces someone who leaves.</li>
        ${selfServe ? '' : '<li><strong>Hand out the cover sheet.</strong> It tells staff when, where and who to ask.</li>'}
        <li><strong>Come back each week.</strong> Your roster shows who is in progress, who passed and who needs time.</li></ol></section>` : ''}
      <div class="stats" id="stats"><div class="stat"><b>${n('passed')}</b><span>Passed</span></div><div class="stat"><b>${n('reworking')}</b><span>Reworking the knowledge check</span></div><div class="stat"><b>${n('in_progress')}</b><span>In progress</span></div><div class="stat"><b>${n('not_started')}</b><span>Not started</span></div><div class="stat"><b>${o.seats - o.used}</b><span>Licenses left</span></div></div>
      ${pending ? '' : `<section class="surface stack" id="addsec" style="margin-bottom:24px"><h2>Add staff</h2>
        <p class="small muted">Each adult needs their own license. Enter their full name and school email. The name greets them in their invitation and fills in their certificate.</p>
        <div class="tablewrap"><table class="ros" id="people"><thead><tr><th style="width:42%">Full name</th><th>School email</th></tr></thead><tbody>${Array.from({ length: Math.max(1, Math.min(o.seats - o.used, 5)) }, () => personRow(o.expired)).join('')}</tbody></table></div>
        <div class="row"><button class="btn quiet" type="button" id="addrow" ${o.expired ? 'disabled' : ''}>Add another person</button><button class="linkbtn" type="button" id="pastebtn" ${o.expired ? 'disabled' : ''}>Paste a list from a spreadsheet</button></div>
        <div id="pastebox" hidden><label for="paste" class="small"><strong>Paste 1 person per line: full name, then email</strong></label><textarea id="paste" spellcheck="false" placeholder="Maria Lopez, mlopez@school.org"></textarea><p><button class="btn secondary" type="button" id="usepaste">Fill in the rows</button></p></div>
        <p class="notice small" style="margin:0"><strong>Before you assign.</strong> Each license belongs to 1 named adult, who signs in with the exact email you enter. You can correct an email or remove an assignment until that person signs in for the first time or 48 hours pass, whichever comes first. Then the license is locked to them.</p>
        <div id="review"></div>
        <div class="row"><button class="btn" id="add" type="button" ${o.expired ? 'disabled' : ''}>Review assignments</button><span class="small muted">${data.mail ? 'Each person gets an email with a Start my course button and their own key.' : 'You will see each key 1 time. Download the list and share each key with its owner.'} Check spelling: a license locks to its email once the person signs in, or after 48 hours.</span></div>
      </section>`}
      <section class="surface stack" id="rostersec"><div class="row" style="justify-content:space-between"><h2>Your roster</h2>
        <div class="row"><label class="small" for="flt">Show</label><select id="flt"><option value="all">Everyone</option>${Object.entries(LABEL).map(([k, v]) => `<option value="${k}" ${filter === k ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn secondary" id="csv" type="button" data-tour="csv">Download roster</button></div></div>
        <p class="small muted">You see each person's name, grade level or placement, status, knowledge check score and certificate code. Written answers stay private to each learner.</p>
        ${shown.length ? `<div class="tablewrap"><table class="ros"><thead><tr><th>Staff member</th><th>Status</th><th>Lessons and scenarios</th><th>Knowledge check</th><th>Completed</th><th>Certificate code</th><th>Actions</th></tr></thead><tbody>
        ${shown.map(r => `<tr><td>${r.name ? `<strong>${esc(r.name)}</strong><br>` : ''}${esc(r.email)}${r.placement ? `<br><span class="small muted">${esc(r.placement)}</span>` : ''}${r.reassigned ? '<br><span class="small muted">Took over a license from someone who left</span>' : ''}</td><td><span class="pill ${r.status}">${LABEL[r.status]}</span></td><td>${r.items_done} of ${r.items_total}</td>
          <td>${r.score != null ? `${r.score} of ${r.total}` : ''}${r.attempts ? `<br><span class="small muted">${r.attempts} ${r.attempts === 1 ? 'try' : 'tries'}</span>` : ''}</td><td>${esc(day(r.completed_at))}</td><td class="keys">${esc(r.certificate_id || '')}</td>
          <td class="acts"><button class="linkbtn" data-act="new-key" data-email="${esc(r.email)}" ${o.expired ? 'disabled' : ''}>Send a new key</button>${r.fix_until ? `<br><button class="linkbtn" data-act="fix" data-email="${esc(r.email)}" ${o.expired ? 'disabled' : ''}>Correct email</button> <span class="small muted">or</span> <button class="linkbtn" data-act="remove" data-email="${esc(r.email)}" ${o.expired ? 'disabled' : ''}>Remove assignment</button><br><span class="small muted">Until ${esc(when(r.fix_until))}, or until they sign in</span>` : `<br><span class="small muted">Locked to this person${r.status === 'not_started' ? ' (48 hours passed)' : ' (signed in)'}</span>${r.reassignable ? `<br><button class="linkbtn" data-act="reassign" data-email="${esc(r.email)}" ${o.expired ? 'disabled' : ''}>Left the school? Reassign this license</button>` : r.reassigned ? '<br><span class="small muted">This license was already reassigned once</span>' : ''}`}</td></tr>`).join('')}</tbody></table></div>`
        : `<p class="muted">${rows.length ? 'Nobody matches that filter.' : pending ? 'Name your school above, then add your first staff member.' : 'Nobody is on your roster yet. Add your first staff member above.'}</p>`}
        <p class="small muted">Each license belongs to 1 named adult. You can fix a misspelled email or remove a license until that person signs in or 48 hours pass, whichever comes first. After that it is locked to them, so 1 license can never be shared. If someone leaves your school, their license can go to 1 other staff member, once. Send a new key replaces a lost key for the same person. Need help? Email ${esc(data.support)}.</p>
      </section>${data.leaderCard && !o.expired && !pending ? `
      <section class="surface stack" id="leadersec" style="margin-top:24px"><h2>SPRINT Leader Card for your teachers</h2>
        <p>Your school license includes the SPRINT Leader Card. It is one page a teacher uses to lead a SPRINT meeting with a paraprofessional. It starts with 1 moment of the day or 1 situation they both saw, then takes them through each step with its minutes, questions and sentence starters for the teacher and the paraprofessional.</p>
        <div class="row"><button class="btn secondary" id="leadercard" type="button">Download the SPRINT Leader Card</button><span class="small muted">Print 1 for each teacher who works with a paraprofessional on your roster. It is for your school's staff only.</span></div>
      </section>` : ''}${Array.isArray(data.teacherPages) && data.teacherPages.length && !o.expired && !pending ? `
      <section class="surface stack" id="pagesec" style="margin-top:24px"><h2>SPRINT meeting pages for your teachers</h2>
        <p>Your staff learn the SPRINT in Lesson 1, then fill in these pages with their teacher at the sprint. Print blank copies for the teachers who meet with them, so both adults work from the same page.</p>
        <div style="border-bottom:1px solid var(--rule)">${data.teacherPages.map(p => `<div class="row" style="justify-content:space-between;border-top:1px solid var(--rule);padding:14px 0"><div style="flex:1;min-width:220px"><strong>${esc(p.title)}</strong><br>${esc(p.what)}<br><span class="small muted">From ${esc(p.from)}</span></div><button class="btn secondary" type="button" data-page="${esc(p.id)}" aria-label="Download ${esc(p.title)}">Download</button></div>`).join('')}</div>
        <p class="small muted">Blank pages from the course. They are for your school's staff only.</p>
      </section>` : ''}`;
    flash = '';
    document.getElementById('flt').addEventListener('change', e => { filter = e.target.value; render(); });
    document.getElementById('csv').addEventListener('click', async () => { const r = await call('admin/roster.csv', { raw: true }); if (r.ok) download('paraprofessional-practice-roster.csv', await r.text(), 'text/csv'); });
    const lc = document.getElementById('leadercard');
    if (lc) lc.addEventListener('click', async () => {
      lc.disabled = true;
      try { const r = await call('admin/leader-card.pdf', { raw: true }); if (r.ok) { download('Paraprofessional_Practice_SPRINT_Leader_Card.pdf', await r.blob(), 'application/pdf'); return; } }
      catch (e) { if (e.message === 'signed_out') return; }
      finally { lc.disabled = false; }
      flash = `<p class="notice warn">The SPRINT Leader Card did not download. Try again in a minute. If it still does not download, write to ${esc(data.support)}.</p>`; render();
    });
    for (const b of document.querySelectorAll('#pagesec button[data-page]')) b.addEventListener('click', async () => {
      const page = (data.teacherPages || []).find(p => p.id === b.dataset.page); if (!page) return;
      b.disabled = true;
      try { const r = await call(`admin/teacher-page/${encodeURIComponent(page.id)}.pdf`, { raw: true }); if (r.ok) { download(page.file || `Paraprofessional_Practice_${page.id}.pdf`, await r.blob(), 'application/pdf'); return; } }
      catch (e) { if (e.message === 'signed_out') return; }
      finally { b.disabled = false; }
      flash = `<p class="notice warn">${esc(page.title)} did not download. Try again in a minute. If it still does not download, write to ${esc(data.support)}.</p>`; render();
    });
    const nf = document.getElementById('namef');
    if (nf) nf.addEventListener('submit', async ev => {
      ev.preventDefault(); const name = document.getElementById('orgname').value.replace(/\s+/g, ' ').trim(), ne = document.getElementById('nameerr');
      if (name.length < 2) { ne.textContent = 'Enter your school or district name.'; ne.hidden = false; return; }
      try { await call('admin/school-name', { body: { name } }); flash = `<p class="notice">Saved. Your school is ${esc(name)}. Now add your staff below.</p>`; await load(); }
      catch (e) { if (e.message === 'signed_out') return; ne.textContent = 'We could not save that name. Try again.'; ne.hidden = false; }
    });
    const addBtn = document.getElementById('add');
    if (addBtn) {
      addBtn.addEventListener('click', review);
      const tb = document.querySelector('#people tbody');
      document.getElementById('addrow').addEventListener('click', () => tb.insertAdjacentHTML('beforeend', personRow(false)));
      document.getElementById('pastebtn').addEventListener('click', () => { document.getElementById('pastebox').hidden = false; document.getElementById('paste').focus(); });
      document.getElementById('usepaste').addEventListener('click', () => {
        const list = document.getElementById('paste').value.split(/\r?\n/).map(parseLine).filter(Boolean);
        const empty = [...tb.querySelectorAll('.prow')].filter(r => !r.querySelector('.pn').value.trim() && !r.querySelector('.pe').value.trim()); empty.forEach(r => r.remove());
        list.forEach(p => tb.insertAdjacentHTML('beforeend', personRow(false, p.name, p.email)));
        document.getElementById('pastebox').hidden = true; document.getElementById('paste').value = '';
      });
    }
    app.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => act(b.dataset.act, b.dataset.email)));
    if (!seenTour() && !pending) setTimeout(() => tour(0), 300);
  }

  // ---------- setup tour ----------
  const STEPS = [
    { t: 'Welcome to your school page', b: 'This 1-minute tour shows how to give staff access and see who has finished. You can open it again any time from Take the tour.' },
    { el: '#stats', t: 'Your numbers', b: 'See who passed, who is working, and who has not started. Licenses left shows how many you can still give.' },
    { el: '#addsec', t: 'Assign licenses', b: 'Type each person\'s name and school email on its own line, or paste a list from a spreadsheet. Select Review assignments, check each one, then select Confirm and send invitations. Each adult gets their own email, greeted by name, with a Start my course button and a personal course key. Their name also fills in their certificate.' },
    { el: '#rostersec', t: 'Your roster', b: 'Name, grade level or placement, status, progress, the knowledge check score and the certificate code for each person. Written answers stay private to each learner.' },
    { el: '.acts', t: 'When licenses lock', b: 'You can correct an email or remove an assignment until the person signs in for the first time or 48 hours pass, whichever comes first. Then the license is locked to that person. If they leave your school, you can reassign their license once to the person who replaces them. Send a new key helps the same person if they lose theirs, and it does not use another license.' },
    { el: '[data-tour="csv"]', t: 'Keep a record', b: 'Download roster gives you a spreadsheet for your files or your district.' },
    // A school that bought online has no cover sheet from us, so its last step says so in other words.
    { t: 'You are ready', get b() { return data && data.org && data.org.source === 'payhip' ? 'Tell staff their finish date and when to work on the course. Questions? Email info@intentionaleducation.us.' : 'Hand out the cover sheet so staff know their finish date and when to work on the course. Questions? Email info@intentionaleducation.us.'; } },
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
    const seen = new Set();
    const people = [...document.querySelectorAll('#people .prow')].map(r => ({ name: r.querySelector('.pn').value.trim().replace(/\s+/g, ' '), email: r.querySelector('.pe').value.trim().toLowerCase() }))
      .filter(p => p.name || p.email).filter(p => { if (!p.email) return true; if (seen.has(p.email)) return false; seen.add(p.email); return true; });
    if (!people.length) { box.innerHTML = '<p class="notice warn">Enter at least 1 name and school email.</p>'; return; }
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, onRoster = new Set(data.roster.map(r => r.email)), left = data.org.seats - data.org.used;
    const why = p => !p.name ? 'needs a full name' : !ok.test(p.email) ? 'needs a complete email' : onRoster.has(p.email) ? 'already on your roster' : '';
    const good = people.filter(p => !why(p));
    box.innerHTML = `<section class="surface stack" style="border:2px solid var(--ink)"><h3 style="margin:0">Review your assignments</h3>
      <p class="small">You are about to assign ${good.length} of your ${left} available ${left === 1 ? 'license' : 'licenses'}. Check each name and email letter by letter. The name prints on their certificate.</p>
      <ul>${people.map(p => `<li><strong>${esc(p.name || '(no name)')}</strong>, ${esc(p.email || '(no email)')}${why(p) ? ` <strong>(${why(p)}, will be skipped)</strong>` : ''}</li>`).join('')}</ul>
      ${good.length > left ? `<p class="notice warn">You have ${left} ${left === 1 ? 'license' : 'licenses'} left. Only the first ${left} will be added.</p>` : ''}
      <p class="small">Licenses left after this: <strong>${Math.max(0, left - good.length)}</strong></p>
      <div class="row"><button class="btn" type="button" id="confirmadd" ${good.length && left ? '' : 'disabled'}>Confirm and send invitations</button><button class="btn quiet" type="button" id="backadd">Go back</button></div></section>`;
    document.getElementById('backadd').addEventListener('click', () => { box.innerHTML = ''; });
    document.getElementById('confirmadd').addEventListener('click', () => add(good.slice(0, left)));
  }
  async function add(people) {
    if (!people || !people.length) return;
    try {
      const out = await call('admin/add', { body: { people } });
      const added = out.results.filter(r => r.result === 'added'), other = out.results.filter(r => r.result !== 'added');
      flash = (added.length ? keyBox(`${added.length} staff added`, added) : '') +
        (other.length ? `<div class="notice warn" style="margin:16px 0"><p><strong>${other.length} not added</strong></p><ul>${other.map(r => `<li>${esc(r.email)}: ${RESULT[r.result] || 'Not added'}</li>`).join('')}</ul></div>` : '');
    } catch (e) { if (e.message === 'signed_out') return; flash = `<p class="notice warn">${e.message === 'too_many' ? 'Add up to 200 emails at a time.' : e.message === 'license_expired' ? 'Your license has ended.' : e.message === 'school_name_required' ? 'Name your school first. The form is at the top of this page.' : 'We could not add those emails. Try again.'}</p>`; }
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
      else if (kind === 'reassign') {
        // One move per license, for a staff member who left. The departing person keeps any certificate they earned.
        const to = (prompt(`${email} left your school? Type the school email of the staff member who takes over this license. This can be done once per license, and ${email} loses access.`) || '').trim();
        if (!to || to.toLowerCase() === email) return;
        const name = (prompt('Their full name, as it should print on their certificate:') || '').trim();
        if (!confirm(`Reassign the license from ${email} to ${to}${name ? ` (${name})` : ''}? ${email} can no longer sign in. Any certificate they earned stays valid, and they leave your roster, so download your roster first if you need their record. This license cannot be moved again.`)) return;
        const out = await call('admin/reassign', { body: { email, new_email: to, new_name: name } }); flash = keyBox(`Reassigned. The license now belongs to ${out.email}. ${email} no longer has access.`, [out]);
      }
      else { if (!confirm(`Remove the assignment for ${email}? Their key stops working and the license becomes available again for another staff member.`)) return; await call('admin/remove', { body: { email } }); flash = `<p class="notice">The assignment for ${esc(email)} was removed. That license is available again.</p>`; }
    } catch (e) { if (e.message === 'signed_out') return; const M = { already_started: 'This person has signed in, so the license is locked to them. If they left your school, use Reassign this license.', locked: 'More than 48 hours have passed, so the license is locked to this person. If they left your school, use Reassign this license. Email info@intentionaleducation.us if something else is wrong.', already_has_access: 'That email already has access to the course.', invalid_email: 'That is not a complete email address.', same_email: 'That is the same email.', use_correct_or_remove: 'This license is still in its 48-hour window. Use Correct email or Remove assignment instead. They cost nothing.', already_reassigned: 'This license was already reassigned once. It cannot move again.', license_expired: 'Your license has ended.' }; flash = `<p class="notice warn">${M[e.message] || 'That did not work. Try again.'}</p>`; }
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
