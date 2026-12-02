/* Paraprofessional Practice: course application (no framework, no build step). */
(() => {
  'use strict';
  // API base: an explicit <meta name="api-base"> (static hosting) wins; otherwise derive it from where app.css was served (same-origin hosting).
  const apiMeta = document.querySelector('meta[name="api-base"]');
  const BASE = apiMeta && apiMeta.content ? apiMeta.content.replace(/\/$/, '')
    : (document.querySelector('link[rel=stylesheet][href$="app.css"]') || {}).getAttribute
      ? document.querySelector('link[rel=stylesheet][href$="app.css"]').getAttribute('href').replace(/\/app\.css$/, '') : '';
  const app = document.getElementById('app');
  const nav = document.getElementById('nav');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const h = (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? (vals[i] && vals[i].__raw ? vals[i].v : esc(vals[i])) : ''), '');
  const raw = v => ({ __raw: true, v });
  const paras = arr => raw(arr.map(p => `<p>${esc(p)}</p>`).join(''));
  const GOALS = {
    'lesson-1': 'Learn what you and the teacher each own, and how to work toward the same goal.',
    'lesson-2': 'Ask 5 questions before a new task so you never have to guess.',
    'lesson-3': 'Find the parts of a Behavior Intervention Plan (BIP) that guide your work.',
    'lesson-4': 'Learn 6 types of prompts and how a prompt differs from giving the answer.',
    'lesson-5': 'Give scholars time to try, then use the support your team approved.',
    'lesson-6': 'Keep communication tools in reach and let scholars speak for themselves.',
    'lesson-7': 'Raise a concern with your teacher and agree on 1 action to try.',
    'lesson-8': 'Welcome family questions, stay inside your role, and be a consistent support.',
    'lesson-9': 'Write down what you see, without opinions, so your team can use it.',
    'lesson-10': 'Know when to follow the plan, ask, call a supervisor, or act on safety.',
    'lesson-11': 'Bring it all together and leave with a plan for your school day.',
    'lab-a': 'Choose the right prompt in a math lesson without giving the answer.',
    'lab-b': 'Protect thinking time and bring a question about reducing help to your teacher.',
    'lab-c': 'Follow a scholar’s BIP during a hard transition.',
    'lab-d': 'Work through a disagreement with your teacher and agree on next steps.',
    'lab-e': 'Support a scholar who uses AAC and record what you observe.',
    'lab-f': 'Answer family questions, protect a scholar’s plan, and show up as a professional.',
  };
  const GROUPS = {
    lessons: [
      { name: 'Start with your role', range: 'Lessons 1 to 3', blurb: 'Know your responsibilities and the plans you follow.', color: 'var(--read)', items: [1, 2, 3] },
      { name: 'Support scholar independence', range: 'Lessons 4 to 6', blurb: 'Learn when to help, when to wait, and how to support communication.', color: 'var(--sort)', items: [4, 5, 6] },
      { name: 'Communicate and document', range: 'Lessons 7 to 9', blurb: 'Strengthen your partnership and share information your team can use.', color: 'var(--decide)', items: [7, 8, 9] },
      { name: 'Put it into practice', range: 'Lessons 10 and 11', blurb: 'Know when to get help and make a plan for your school day.', color: 'var(--write)', items: [10, 11] },
    ],
    labs: [
      { name: 'Supporting scholars', range: 'Scenarios A to C', blurb: 'Prompts, thinking time, and following a plan.', color: 'var(--keep)', items: ['A', 'B', 'C'] },
      { name: 'Working with your team', range: 'Scenarios D to F', blurb: 'Your teacher, communication devices, families, and professionalism.', color: 'var(--check)', items: ['D', 'E', 'F'] },
    ],
  };

  // ---------- storage (best effort) ----------
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };

  // ---------- state ----------
  let CONFIG = null;       // public config
  let session = store.get('pp.session'); // {access_token, refresh_token, expires_at}
  let me = null;           // /api/me
  let pendingEmail = store.get('pp.pendingEmail') || '';

  // ---------- auth (GoTrue REST) ----------
  const authHeaders = () => ({ apikey: CONFIG.anonKey, 'content-type': 'application/json' });
  async function sendCode(email) {
    const r = await fetch(`${CONFIG.supabaseUrl}/auth/v1/otp`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ email, create_user: true }) });
    if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.msg || e.error_description || e.message || `Could not send a code (${r.status}).`); }
  }
  async function verifyCode(email, token) {
    const r = await fetch(`${CONFIG.supabaseUrl}/auth/v1/verify`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ type: 'email', email, token }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.access_token) throw new Error(data.msg || data.error_description || 'That code did not work. Check the digits or request a new code.');
    setSession(data);
  }
  function setSession(data) {
    session = data ? { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (data.expires_in || 3600)) } : null;
    if (session) store.set('pp.session', session); else store.del('pp.session');
  }
  async function refreshSession() {
    if (!session?.refresh_token) return false;
    const r = await fetch(`${CONFIG.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ refresh_token: session.refresh_token }) });
    if (!r.ok) { setSession(null); return false; }
    setSession(await r.json()); return true;
  }
  async function ensureFresh() {
    if (!session) return false;
    if (session.expires_at - Math.floor(Date.now() / 1000) < 90) return refreshSession();
    return true;
  }
  async function signOut() {
    try { if (session) await fetch(`${CONFIG.supabaseUrl}/auth/v1/logout`, { method: 'POST', headers: { ...authHeaders(), authorization: `Bearer ${session.access_token}` } }); } catch { /* ignore */ }
    setSession(null); me = null; go('#/');
  }

  // ---------- API ----------
  async function api(path, opts = {}) {
    if (!(await ensureFresh())) { const e = new Error('sign_in_required'); e.status = 401; throw e; }
    const doFetch = () => fetch(`${BASE}/api/${path}`, { method: opts.method || 'GET', headers: { authorization: `Bearer ${session.access_token}`, ...(opts.body ? { 'content-type': 'application/json' } : {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    let r = await doFetch();
    if (r.status === 401 && await refreshSession()) r = await doFetch();
    const data = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || `request_failed_${r.status}`); e.status = r.status; e.data = data; throw e; }
    return data;
  }

  // ---------- router ----------
  const routes = [];
  const route = (re, fn) => routes.push({ re, fn });
  const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };
  window.addEventListener('hashchange', render);

  async function render() {
    await saver.flush();
    const hash = location.hash || '#/';
    const path = hash.slice(1);
    for (const r of routes) {
      const m = path.match(r.re);
      if (m) {
        app.setAttribute('aria-busy', 'true');
        try { await r.fn(...m.slice(1)); }
        catch (e) {
          if (e.status === 401) { app.innerHTML = view.signin('Your session ended. Sign in again to continue. Your saved work is safe.'); }
          else if (e.status === 403) { app.innerHTML = view.noAccess(); }
          else { app.innerHTML = h`<div class="notice err"><strong>Something went wrong.</strong> ${e.message}. <button class="linkbtn" onclick="location.reload()">Reload</button></div>`; }
        }
        app.setAttribute('aria-busy', 'false');
        renderNav();
        window.scrollTo(0, 0);
        const first = app.querySelector('h1'); if (first) { first.setAttribute('tabindex', '-1'); first.focus({ preventScroll: true }); }
        return;
      }
    }
    go('#/');
  }

  function renderNav() {
    const signed = !!session;
    const entitled = !!me?.entitled;
    const navHtml = [
      entitled ? h`<a class="btn quiet sm" href="#/home">Course home</a><a class="btn quiet sm" href="#/tools">My tools</a>` : '',
      signed ? h`<a class="btn quiet sm" href="#/support">Support</a><button class="btn quiet sm" id="signout">Sign out</button>` : h`<a class="btn quiet sm" href="#/support">Support</a><a class="btn sm" href="#/signin">Sign in</a>`,
    ].join('');
    nav.innerHTML = navHtml;
    const navM = document.getElementById('nav-m'); if (navM) { navM.innerHTML = navHtml.replace('id="signout"', 'id="signout-m"'); const d = navM.closest('details'); if (d) d.open = false; }
    document.querySelectorAll('#signout, #signout-m').forEach(b => b.onclick = signOut);
  }

  async function loadMe(force) {
    if (!session) { me = null; return null; }
    if (me && !force) return me;
    me = await api('me');
    return me;
  }

  // ---------- autosave ----------
  const saver = {
    queue: new Map(), timer: null, status: null,
    schedule(item, key, value) {
      if (!this.queue.has(item)) this.queue.set(item, {});
      this.queue.get(item)[key] = value;
      this.setStatus('Saving…', '');
      clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 900);
    },
    async flush() {
      if (!this.queue.size) return;
      const batch = this.queue; this.queue = new Map();
      try {
        for (const [item, fields] of batch) await api('responses', { method: 'POST', body: { item, fields } });
        this.setStatus(`Saved ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`, 'ok');
      } catch (e) {
        for (const [item, fields] of batch) this.queue.set(item, { ...(this.queue.get(item) || {}), ...fields });
        this.setStatus('Not saved. Check your connection.', 'err', true);
      }
    },
    setStatus(text, cls, retry) {
      const el = document.getElementById('savestatus'); if (!el) return;
      el.className = `status ${cls}`;
      el.innerHTML = `<span class="dot" aria-hidden="true"></span><span>${esc(text)}</span>${retry ? ' <button class="linkbtn" id="retrysave">Retry</button>' : ''}`;
      const b = document.getElementById('retrysave'); if (b) b.onclick = () => this.flush();
    },
  };
  window.addEventListener('beforeunload', () => { if (saver.queue.size) saver.flush(); });

  // ---------- views ----------
  const view = {
    landing() {
      const c = CONFIG.course;
      return h`<section class="fade">
        <p class="kicker">Paraprofessional training</p>
        <h1 class="hero">${c.title}</h1>
        <p class="hero-sub">${c.subtitle}</p>
        <p class="lede">${c.tagline}</p>
        <div class="row cta-row"><a class="btn" href="https://payhip.com/b/m0OU3">Get the course</a><a class="btn secondary" href="https://payhip.com/b/KG3NZ">Try Lesson 1 free</a><a class="btn quiet" href="#/signin">Sign in and begin</a></div>
        <div class="factbar"><div><b>11 lessons</b><span>Short, practical, in order</span></div><div><b>6 practice scenarios</b><span>Classroom stories to practice with</span></div><div><b>13 printable tools</b><span>Use them every day</span></div><div><b>Certificate</b><span>After the knowledge check</span></div></div>
        
        <p class="reading promise">${c.promise}</p>

        <div class="grid-2 overview">
          <div><h2 style="margin-top:0">What you will be able to do</h2><ol class="outcomes">${raw(c.outcomes.map(o => `<li>${esc(o)}</li>`).join(''))}</ol></div>
          <div><h2 style="margin-top:0">Inside the course</h2>
            <p>In each lesson you make decisions, read why each answer works or does not, write your own response, and build a tool for your team.</p>
            <ol class="path">
              <li><b>11 lessons</b><span>Built on situations you face every day.</span></li>
              <li><b>6 classroom scenarios</b><span>Practice the decisions before you need them.</span></li>
              <li><b>13 printable tools</b><span>Build them as you go and use them with your team.</span></li>
              <li><b>Knowledge check</b><span>24 questions. Pass with 20 of 24. Retake it if you need to.</span></li>
              <li><b>Your certificate</b><span>The Intentional Paraprofessional certificate, with your name and school.</span></li>
            </ol>
            <aside class="callout"><b>About 6 hours, at your own pace.</b><span>Your work saves to your account, so you can stop and pick up on any device.</span></aside>
            <p class="fine">Purchased through Payhip. Access is tied to the email used at checkout.</p>
          </div>
        </div>
        <section class="founder-teaser"><p class="kicker">From the founder</p>${paras(c.founderLetter.paragraphs.slice(0, 2))}<p class="sig">${c.founderLetter.signature}<span>${c.founderLetter.role}</span></p><p><a class="btn quiet" href="https://payhip.com/b/KG3NZ">Try Lesson 1 free</a></p></section>
        <hr class="rule">
        ${raw(view.groupLicensing())}
        <hr class="rule">
        <p class="small muted reading">This is supplemental professional learning. Follow your school’s approved procedures, assigned responsibilities, and all required IEP and safety supports. The course is not a license, state certification, or district-approved credential. Nothing here replaces school policy, training, professional supervision, or an IEP team decision.</p>
      </section>`;
    },
    purpose() {
      return `<section class="purpose"><h2>Before you begin</h2>
        <p>Here is what to expect before you start.</p>
        <ul class="bullets">
          <li><strong>Your time.</strong> The course takes at least 6 hours, and it may take more. Take the time you need to read, practice, and reflect. You can stop at any point. Your work saves as you go, and the course opens where you left off. You can complete it during professional development time, or during time your school or district provides.</li>
          <li><strong>Your certificate.</strong> It shows your course hours and your knowledge check score. Use your time well, and review your work before you submit the knowledge check.</li>
          <li><strong>Passing.</strong> You earn the certificate when you pass the knowledge check with ${CONFIG.course.assessment.passMark} of ${CONFIG.course.assessment.items}. You can retake it. The correct answers appear after you pass, or after your 3rd attempt.</li>
          <li><strong>Your signature.</strong> You confirm the knowledge check is your own work before you submit it. When your certificate arrives, you print it, then sign and date it.</li>
          <li><strong>New to the role?</strong> Start with <a href="#/first-month">Your first month</a>, a short guide for your first weeks.</li>
          <li><strong>The stories.</strong> Every scholar, adult, and classroom story in this course is fictional. The stories marked From Jaci are her own.</li>
        </ul></section>`;
    },
    groupLicensing() {
      const g = CONFIG.course.groupLicensing;
      const mailto = `mailto:${g.email}?subject=${encodeURIComponent(g.subject)}&body=${encodeURIComponent(g.body)}`;
      return h`<section class="surface reading" id="group"><h2 style="margin-top:0">${g.heading}</h2>${paras(g.paragraphs.slice(0, 2))}
        <p>Please email <a href="${mailto}">${g.email}</a> with your school or district name, the number of staff members you would like to enroll, and your anticipated training timeline.</p>
        <p>${g.paragraphs[3]}</p>
        <p><a class="btn secondary" href="${mailto}">Email about group licensing</a> <a class="btn quiet" href="#/schools">What school leaders get</a></p>
        <p class="small muted" style="margin:0">${g.note}</p></section>`;
    },
    signin(message) {
      return h`<section class="reading center fade" style="max-width:560px">
        <p class="eyebrow">Sign in</p><h1>Enter your email and course key</h1>
        ${message ? raw(`<p class="notice warn">${esc(message)}</p>`) : ''}
        <p>Use the email you used at checkout and the course key from your purchase. No password to create or remember.</p>
        <form id="emailform" class="surface stack" novalidate>
          <div class="field"><label for="email">Purchase email</label><input id="email" name="email" type="email" autocomplete="email" inputmode="email" required value="${pendingEmail}"></div>
          <div class="field"><label for="key">Course key<span class="hint">Your Payhip receipt email and your Payhip purchase page both show it. School and district learners: your enrollment email has the key and a Start my course button.</span></label><input id="key" name="key" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" required></div>
          <div class="row"><button class="btn" type="submit">Sign in</button></div>
          <p id="emailerr" class="notice err" hidden></p>
        </form>
        <p class="small muted" style="margin-top:20px">Sign in with the exact email you purchased with, or the email your school enrolled. Your key works only with that email, and we cannot change it. Cannot find your key? <a href="#/support">Visit support</a>. This device stays signed in until you sign out.</p>
      </section>`;
    },
    noAccess() {
      return h`<section class="reading center fade" style="max-width:640px">
        <p class="eyebrow">Signed in as ${me?.email || ''}</p><h1>This email does not have course access yet</h1>
        <p>Course access is tied to the email address used at checkout. If you purchased in the last few minutes, wait 2 minutes while we confirm the purchase, then choose Check again.</p>
        <div class="surface stack">
          <p style="margin:0"><strong>Sign in with the email you purchased with.</strong> Your course key works only with the email used at checkout. We cannot change the email on a purchase, and the course is non-refundable. School and district learners: sign in with the email your school enrolled, using the Start my course email.</p>
          <p style="margin:0"><strong>Not purchased yet?</strong> The course is sold through Payhip. Access begins after checkout.</p>
        </div>
        <div class="row" style="margin-top:20px"><button class="btn secondary" id="recheck">Check again</button><button class="btn quiet" id="signout2">Sign out</button></div>
      </section>`;
    },
    welcome() {
      const f = CONFIG.course.founderLetter;
      return h`<article class="reading center fade" style="max-width:680px">
        <p class="eyebrow">${CONFIG.course.title}</p><h1>${f.heading}</h1>
        ${paras(f.paragraphs)}
        <p style="margin-top:28px;font-family:var(--serif);font-size:1.35rem;color:var(--espresso)">${f.signature}</p>
        <p class="muted" style="margin-top:-12px">${f.role}</p>
        <div class="row" style="margin-top:32px"><a class="btn" href="#/orientation">Continue to how this works</a><a class="btn quiet" href="#/home">Skip to course home</a></div>
      </article>`;
    },
    orientation(choice) {
      const o = CONFIG.course.orientation;
      return h`<section class="reading center fade" style="max-width:680px">
        <p class="eyebrow">One question before you begin</p><h1>${o.question}</h1>
        <p class="muted">${o.note}</p>
        <div class="options" role="group" aria-label="${o.question}">${raw(o.options.map(x => `<button class="opt" data-choice="${esc(x.id)}" aria-pressed="${choice === x.id}"><span class="k" aria-hidden="true"></span><span>${esc(x.text)}</span></button>`).join(''))}</div>
        <div id="orient-tools"></div>
        <div class="row" style="margin-top:28px"><a class="btn" href="#/how">Continue</a></div>
      </section>`;
    },
    how() {
      return h`<section class="reading center fade" style="max-width:720px">
        <p class="eyebrow">Take the tour</p><h1>How the course works</h1>
        <p class="lede">Plan at least 30 minutes for each lesson and 20 minutes for each scenario. Your progress saves, so you can stop and pick up where you left off.</p>${raw(view.purpose())}<h2>How to move through the course</h2>
        <ol class="steps">
          <li><div><strong>Get ready in 10 minutes.</strong> Find a quiet space. Download your Course Workbook from My tools. It is a PDF with a page for every lesson, tool, and scenario, made for you with your name on each page. Print it, or download it to a computer or iPad and write on it. Keep it next to you as you go, and write your start date on Your course map.</div></li><li><div><strong>Write and reflect in your workbook.</strong> Each lesson page has space for notes and takeaways, and each tool has a My notes column. The last pages hold your reflection. Your school or district may choose to collect your workbook as a record of your learning.</div></li>
          <li><div><strong>Start with Lesson 1.</strong> Work through the 11 lessons and 6 practice scenarios in order. Each lesson opens with a classroom moment and teaches 1 skill you can use the same day. You study an example, make decisions, respond and discover a solution, and fill in a printable tool for your classroom. Each scenario is a classroom story with several decisions. You can return to any lesson you finished.</div></li>
          <li><div><strong>Learn from each answer.</strong> After you make a choice, you see why it works or what to try instead. Nothing is scored here, and you can practice again. To finish a lesson, get each decision right at least 1 time, save your response, and add at least 1 idea to the lesson tool.</div></li>
          <li><div><strong>Your work saves as you go.</strong> Check the save message at the top of each lesson. If it says Not saved, your connection dropped. Select Retry. Sign in on your phone or computer with the same email to pick up where you left off.</div></li>
          <li><div><strong>Protect scholar privacy.</strong> In this course, practice with fictional initials and details. When you document at school, use scholar initials only, never a full name. Keep real records in the systems your school approved.</div></li>
          <li><div><strong>Build 13 printable tools.</strong> These are tools to use in your classroom with your scholars and colleagues. Your answers fill them in, and you can print them to use every day. Each tool also opens as a blank PDF template you can print for your classroom team.</div></li>
          <li><div><strong>Finish with the knowledge check.</strong> When the lessons and scenarios are done, take the 24-question knowledge check. Each question gives you a classroom situation and asks what you would do. Pass with ${CONFIG.course.assessment.passMark} of ${CONFIG.course.assessment.items}. You can retake a reshuffled version. The correct answers and explanations appear after you pass, or after your 3rd attempt.</div></li>
          <li><div><strong>Get your certificate.</strong> Once you pass, your Intentional Paraprofessional certificate is ready to print, and we email you a PDF copy. It shows your name, your school, your start and completion dates, your course hours, and your knowledge check score. Print it, then sign and date it.</div></li>
        </ol>
        <p class="small muted">Accessibility. This course works with a keyboard alone, with screen readers, and at 200% zoom. Motion is minimal and honors your reduced-motion setting. If anything is hard to use, email ${CONFIG.course.support.email}.</p>
        <div class="row" style="margin-top:28px"><a class="btn" href="#/home">Go to course home</a></div>
      </section>`;
    },
    home(me, status) {
      const c = CONFIG.course;
      const st = k => status[k] || 'not_started';
      const pill = k => ({ complete: '<span class="pill done">Complete</span>', in_progress: '<span class="pill progress">In progress</span>', not_started: '<span class="pill">Not started</span>' })[st(k)];
      const doneL = c.lessons.filter(l => st(l.key) === 'complete').length, doneLab = c.labs.filter(l => st(l.key) === 'complete').length;
      const all = [...c.lessons, ...c.labs];
      const next = all.find(x => st(x.key) === 'in_progress') || all.find(x => st(x.key) !== 'complete');
      const allDone = doneL === 11 && doneLab === 6;
      const pct = Math.round(((doneL + doneLab) / 17) * 100);
      const href = x => `#/${x.key.startsWith('lab') ? 'lab' : 'lesson'}/${esc(x.key)}`;
      const action = x => st(x.key) === 'complete' ? 'Review' : st(x.key) === 'in_progress' ? 'Continue' : 'Start';
      const label = x => x.key.startsWith('lab') ? `Scenario ${esc(x.letter)}` : `Lesson ${x.number}`;
      const row = x => `<li class="dash-row ${st(x.key)}"><span class="num">${x.key.startsWith('lab') ? esc(x.letter) : x.number}</span><div class="dash-main"><p class="dash-title">${esc(x.title)}</p><p class="dash-goal">${esc(GOALS[x.key] || '')}</p></div><div class="dash-act">${pill(x.key)}<a class="btn sm ${st(x.key) === 'complete' ? 'quiet' : st(x.key) === 'in_progress' ? '' : 'secondary'}" href="${href(x)}">${action(x)}<span class="visually-hidden"> ${label(x)}</span></a></div></li>`;
      const group = (g, items) => {
        const done = items.filter(x => st(x.key) === 'complete').length;
        const open = next && items.some(x => x.key === next.key);
        return `<details class="dash-group" ${open ? 'open' : ''}><summary><span class="dg-chip" style="background:${g.color}">${esc(g.range)}</span><span class="dg-text"><b>${esc(g.name)}</b><span>${esc(g.blurb)}</span></span><span class="dg-count">${done} of ${items.length}</span></summary><ol class="dash-list">${items.map(row).join('')}</ol></details>`;
      };
      const L = k => c.lessons.filter(l => k.includes(l.number)), B = k => c.labs.filter(l => k.includes(l.letter));
      const nextCard = next
        ? `<a class="nextstep" href="${href(next)}"><span class="ns-label">Your next step</span><span class="ns-title">${label(next)}: ${esc(next.title)}</span><span class="ns-goal">${esc(GOALS[next.key] || '')}</span><span class="btn">${action(next)} ${next.key.startsWith('lab') ? 'scenario' : 'lesson'}</span></a>`
        : `<a class="nextstep" href="#/assessment"><span class="ns-label">Your next step</span><span class="ns-title">${me.completion ? 'View your certificate' : 'Take the knowledge check'}</span><span class="ns-goal">${me.completion ? 'You finished the course. Your certificate is ready to print.' : '24 questions. Pass with 20 correct answers. You can try again if you need to.'}</span><span class="btn">${me.completion ? 'Open certificate' : 'Start knowledge check'}</span></a>`;
      return h`<section class="fade dash">
        <p class="kicker">Paraprofessional Practice</p>
        <h1>${me.profile?.display_name ? `Welcome, ${esc(me.profile.display_name.trim().split(/\s+/)[0])}` : 'Welcome. We are glad you are here.'}</h1>
        <p class="lede">You do important work, and you deserve to feel prepared for it. This is your space to get clear on your role, practice real classroom decisions, and leave with tools you can use tomorrow. Your work saves as you go, so come back whenever you are ready.</p>
        ${me.notice ? raw(`<p class="notice warn">${esc(me.notice)}</p>`) : ''}
        <div class="dash-top">
          ${raw(nextCard)}
          <div class="progress-card">
            <p class="ns-label">Your progress</p>
            <p class="pc-big">${doneL + doneLab} of 17</p><p class="pc-sub">lessons and scenarios complete</p>
            <div class="pc-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Course progress"><span style="width:${pct}%"></span></div>
            <div class="pc-stats"><div><b>${doneL}/11</b><span>Lessons</span></div><div><b>${doneLab}/6</b><span>Scenarios</span></div><div><b>${me.completion ? 'Passed' : allDone ? 'Ready' : 'Not open yet'}</b><span>${me.completion || allDone ? 'Knowledge check' : 'Knowledge check opens after 11 lessons and 6 scenarios'}</span></div></div>
          </div>
        </div>
        ${doneL === 0 ? raw(view.purpose()) : ''}
        <h2>Your learning path</h2>
        <p class="muted">11 lessons in 4 parts. Open a part to see each lesson, its goal, and where you left off.</p>
        <div class="dash-groups">${raw(GROUPS.lessons.map(g => group(g, L(g.items))).join(''))}</div>
        <h2>Practice what you learned</h2>
        <p class="muted">6 classroom scenarios. Each one is yours to finish alone. The partner role-play is optional.</p>
        <div class="dash-groups">${raw(GROUPS.labs.map(g => group(g, B(g.items))).join(''))}</div>
        <div class="dash-cards">
          <a class="dcard" href="#/tools"><span class="dg-chip" style="background:var(--keep)">TOOLS</span><b>My 13 printable tools</b><span>Tools you build during the course, print, and use every day.</span><span class="dlink">Open my tools</span></a>
          <a class="dcard" href="#/first-month"><span class="dg-chip" style="background:var(--decide)">START</span><b>Your first month</b><span>A short guide for new paraprofessionals, from day 1 to your first sprint.</span><span class="dlink">Open the guide</span></a>
          <a class="dcard" href="#/glossary"><span class="dg-chip" style="background:var(--sort)">WORDS</span><b>Special education glossary</b><span>37 words you will hear in IEP meetings and team conversations, explained in plain language.</span><span class="dlink">Open the glossary</span></a>
          <a class="dcard" href="#/assessment"><span class="dg-chip" style="background:var(--check)">CHECK</span><b>Your final knowledge check</b><span>24 questions. Pass with 20 correct answers. It opens after the lessons and scenarios.</span><span class="dlink">${me.completion ? 'View your certificate' : allDone ? 'Start knowledge check' : 'View completion requirements'}</span></a>
          <a class="dcard" href="#/welcome"><span class="dg-chip" style="background:var(--read)">READ</span><b>A note from Jaci</b><span>I started my career as a paraprofessional. I made this course because your work deserves preparation, support, and respect.</span><span class="dlink">Read the letter</span></a>
        </div>
        <div class="row" style="margin-top:28px"><a class="btn quiet sm" href="#/mywork">See and print my work</a><a class="btn quiet sm" href="#/support">Get help</a></div>
        <p class="small muted" style="margin-top:18px">Take the course at your pace. You can finish a lesson, take a break, and come back when you are ready. Each scenario includes an optional partner activity if you have someone to practice with.</p>
      </section>`;
    },
  };

  // ---------- block renderers ----------
  const GLOSSARY = [{"g":"Laws and rights","items":[{"t":"IDEA","d":"Individuals with Disabilities Education Act. The federal law that guarantees eligible scholars with disabilities a free appropriate public education."},{"t":"FAPE","d":"Free Appropriate Public Education. Special education and related services at no cost to the family, designed to meet the scholar’s needs."},{"t":"LRE","d":"Least Restrictive Environment. Scholars with disabilities learn alongside peers without disabilities as much as appropriate. In New Jersey, the team considers the general education class with supports first."},{"t":"N.J.A.C. 6A:14","d":"New Jersey’s special education rules, part of the state’s Administrative Code."},{"t":"Section 504","d":"A federal civil rights law that protects people with disabilities. A 504 plan comes from this law."},{"t":"PRISE","d":"Parental Rights in Special Education. The New Jersey Department of Education booklet that explains a family’s rights. Schools give it to families."},{"t":"Confidentiality","d":"Keeping scholar information private. Share it only with staff who need it for their role, and only through approved channels."},{"t":"FERPA","d":"Family Educational Rights and Privacy Act. The federal law that protects the privacy of scholar education records."},{"t":"Prior written notice","d":"The written notice a school must give a family before it proposes or refuses a change to a scholar’s evaluation, eligibility, placement, or services."}]},{"g":"People","items":[{"t":"CST","d":"Child Study Team. In New Jersey, a school psychologist, a learning disabilities teacher-consultant, and a school social worker. They evaluate scholars, decide eligibility with the family, and develop and review IEPs."},{"t":"Case manager","d":"The team member, usually from the Child Study Team, who coordinates a scholar’s IEP and is the family’s main contact."},{"t":"LDT-C","d":"Learning Disabilities Teacher-Consultant. The Child Study Team member who assesses how a scholar learns and advises on instruction."},{"t":"BCBA","d":"Board Certified Behavior Analyst. A behavior specialist who often conducts FBAs, writes BIPs, and trains staff to carry them out."},{"t":"Related services","d":"Supports a scholar needs to benefit from special education, such as speech-language therapy, occupational therapy, physical therapy, or counseling."},{"t":"I&RS","d":"Intervention and Referral Services. A New Jersey school team that plans general education supports for any scholar who is struggling."}]},{"g":"Plans and documents","items":[{"t":"IEP","d":"Individualized Education Program. A legal plan for a scholar whose evaluation shows a qualifying disability and a need for special education. It lists their goals, services, and supports."},{"t":"504 plan","d":"A plan of accommodations for a scholar whose physical or mental impairment, often a medical condition, substantially limits a major life activity such as learning or concentrating."},{"t":"Present levels","d":"The part of the IEP that describes how the scholar is doing now, academically and functionally. Goals build from it."},{"t":"Annual goal","d":"What the scholar is expected to accomplish within a year, written in the IEP and measured with data."},{"t":"Progress report","d":"A regular report to the family on progress toward IEP goals. Your data helps the team write it."},{"t":"Annual review","d":"The IEP meeting held at least once a year to review progress and write the next IEP."},{"t":"Reevaluation","d":"A review of whether a scholar still needs special education and whether their needs have changed. It happens at least every 3 years, unless the family and school agree it is not needed, and sooner when needed."},{"t":"ESY","d":"Extended School Year. Special education and related services beyond the regular school year, when the IEP team decides a scholar needs them."},{"t":"Health plan","d":"A written plan from the school nurse and family for a scholar’s medical needs, such as diabetes, allergies, or seizures."}]},{"g":"Behavior","items":[{"t":"FBA","d":"Functional Behavior Assessment. The team’s study of when, where, and why a behavior happens, using records, interviews, and observation. It informs the BIP."},{"t":"BIP","d":"Behavior Intervention Plan. The formal plan to reduce a behavior and teach a replacement skill, usually built from an FBA. Trained school staff write it with the team, often a BCBA or school psychologist. Follow the approved plan and your part in it."},{"t":"Informal behavior plan","d":"A simpler set of classroom strategies the team tries first, with data. If it is not working, the team considers an FBA and a formal BIP."},{"t":"Replacement behavior","d":"The skill the scholar learns to use instead, such as asking for a break."},{"t":"PBIS","d":"Positive Behavioral Interventions and Supports. A schoolwide system that teaches and rewards expected behavior. New Jersey’s program is NJ PBSIS."},{"t":"Manifestation determination","d":"A review held when disciplinary removals change a scholar’s placement, such as more than 10 school days in a row or certain patterns of shorter removals. The family, the school, and the relevant IEP team members decide whether the behavior was caused by, or directly and substantially related to, the disability, or was the direct result of the school not following the IEP."}]},{"g":"Supports and settings","items":[{"t":"Accommodation","d":"A change in how a scholar learns or shows what they know, such as extended time. The expectation stays the same."},{"t":"Modification","d":"A change in what a scholar is expected to learn or show, such as working toward a different learning goal than the class. Only the team decides on a modification. Fewer questions alone does not always mean the goal changed."},{"t":"Supplementary aids and services","d":"Supports that help a scholar learn in general education. In New Jersey, these include teacher aides, so a paraprofessional can be one of them."},{"t":"In-class resource (ICR)","d":"Specialized instruction from a special education teacher inside the general education class. In New Jersey, ICR is its own program option under N.J.A.C. 6A:14."},{"t":"Pull-out resource","d":"Specialized instruction in a small group outside the general education class."},{"t":"Self-contained class","d":"A special class for scholars with disabilities, taught by a special education teacher."},{"t":"AAC","d":"Augmentative and alternative communication, such as a device or a picture board. A scholar’s voice."}]}];
  const GUIDES = {"firstMonth":{"intro":"Your first weeks in a new role can feel like a lot. Nobody expects you to know everything yet. Use this page alongside the lessons. It covers what many new paraprofessionals wish someone had told them on day 1.","sections":[{"h":"Day 1, even if nobody briefs you","items":["Find the teacher before scholars arrive. Introduce yourself and say, “I want to support your plan. What do you need from me this morning?”","If you have a few minutes, ask the 5 questions from Lesson 1. If time is tight, start with these 3. “Which scholars am I supporting today?” “Is there a plan I need to follow right away, like an IEP, a BIP, or a health plan?” “Who do I call if something feels unsafe?”","Learn the safety basics first. Where the fire exit is, how the radio or call system works, where the nurse is, and where the class goes in a lockdown.","Write down names. Your teacher, the case manager, the nurse, the front office, and your supervisor.","Watch more than you talk. Notice the routines, the signals the teacher uses, and where materials go."]},{"h":"Your first week","items":["Copy the daily schedule, including specials, lunch, recess, and dismissal, and mark where you are needed.","Ask who stands where during the routines that move many scholars at once, such as arrival, lunch, hallway lines, and dismissal.","Ask where your bag, coat, and phone go. They need a place away from scholars.","Ask your teacher or case manager which parts of each scholar’s IEP, BIP, or health plan you should read, and ask for a summary, such as an IEP at a glance.","Ask the teacher for a 10-minute sprint on a fixed day. If there is no time, start with 90 seconds at the door."]},{"h":"Reading a plan for the first time","items":["Many schools share a 1-page summary, often called an IEP at a glance. Check 4 things. The daily accommodations you must keep in place, the goals you are supporting, any behavior or health plan, and who to ask when something is unclear.","An accommodation on paper turns into something on the desk or in the routine. “Extended time” means the scholar gets more time on a task. “Visual schedule” means a picture schedule they can see. Ask the teacher what each one looks like in this room.","When a word is new, check the glossary or ask the case manager. Asking is part of the job."]},{"h":"Taking your first data","items":["Use the tally sheet or school-approved app your team uses. Start simple. Make a tally mark each time the target skill happens, or write a short note with the time and what you saw.","Write what you saw, not what you think it means. Lesson 9 shows you how.","If you miss a moment, write what you can as soon as you can and tell the teacher. Never fill in data later as if you saw it."]},{"h":"When the teacher is out","items":["On a substitute day, you may be the adult who knows the routines and the plans best.","Tell the substitute the 1 or 2 things they must know, such as a break card or a health need, in 1 sentence each.","Follow every plan exactly as written. Your role does not change because the teacher is out."]},{"h":"When you work in more than 1 room","items":["Many paraprofessionals push in to general education, travel with a scholar to specials, or work alongside therapists. Each adult runs their room differently.","Ask each adult, “What do you need from me in here?”","The scholar’s plan stays the same in every room."]},{"h":"When it feels like too much","items":["New names, new routines, and long days on your feet are a lot. Feeling overwhelmed in your first month is normal.","Ask early. A question in week 1 is easier than changing a habit in week 6.","If you are asked to do a task you have not been trained for, say, “I have not been trained on that yet. Who should handle this?” and let your supervisor know right away.","Take your breaks. Eat, drink water, and wear shoes you can move in.","If you feel stuck between adults, talk with your supervisor. That is part of their job."]}],"story":{"h":"Andre’s first week","p":["Monday. Andre is handed a schedule and pointed to a second grade room 10 minutes before the bell. The teacher is busy, so he asks 3 questions. Which scholars do I support? Is there a plan I follow today? Who do I call if something feels unsafe? He learns that Jada has an IEP and a break card, and that the radio call for help is “Code 1, room 12.”","Wednesday. Andre notices a word bank taped to Jada’s desk and almost removes it so Jada can “try on their own.” He asks first. The teacher tells him it is an accommodation in Jada’s IEP, and it stays.","Friday. Andre and the teacher hold their first sprint. He brings tally marks from 3 writing blocks and 1 question about the break card at lunch. The teacher says it is the most useful 10 minutes of her week."]},"whoTitle":"Who to ask","who":[["Classroom routines and today’s plan","Your teacher"],["IEP services, plans, and family questions about them","The case manager"],["Health needs and medication","The school nurse"],["Your schedule, breaks, and assignments","Your supervisor"],["Something unsafe right now","Follow your school’s emergency procedure"]]},"schoolRules":["How to call for help in an emergency (radio code or phone)","Our crisis program, and which staff are certified in it","Who gives medication and does health tasks","How we record data (paper sheet or approved app, on which device)","How staff talk with families (approved channel)","The staff phone rule during class","How to call out late or absent, who to contact, and by what time","Where to report a safety, abuse, or neglect concern, and to whom","Who my supervisor is","Where real records are kept"]};
  const FICT = '<p class="fict">Fictional story.</p>';
  const SPRINT_COLORS = ['var(--read)', 'var(--sort)', 'var(--decide)', 'var(--write)', 'var(--keep)', 'var(--check)'];
  function sprintAgenda(a) {
    const total = a.reduce((n, x) => n + x.m, 0);
    return `<div class="sprint" role="list" aria-label="SPRINT agenda, ${total} minutes">${a.map((x, i) => `<div class="sp-step" role="listitem" style="--c:${SPRINT_COLORS[i % 6]}"><span class="sp-l" aria-hidden="true">${esc(x.l)}</span><div class="sp-b"><p class="sp-t">${esc(x.t)}<span class="sp-m">${x.m} min</span></p><p class="sp-q">${esc(x.q)}</p></div></div>`).join('')}</div>
      <p class="sp-foot"><span>${total} minutes. Starts on time, ends on time.</span><a class="btn secondary sm" href="./tools/sprint-agenda.pdf" target="_blank" rel="noopener">Download the SPRINT agenda</a></p>`;
  }
  function renderBlock(b, ctx) {
    const { decisions, responses, item } = ctx;
    switch (b.type) {
      case 'why': case 'teach': case 'example': case 'note': {
        const cls = b.type === 'example' ? 'example' : b.type === 'note' ? 'note' : '';
        const bt = x => esc(x).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        const tbl = t => `<div class="tscroll"><table class="ctable rtable"><thead><tr>${t.columns.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r => `<tr>${r.map((c, i) => i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td data-col="${esc(t.columns[i])}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
        const secs = b.sections ? `<div class="plan-doc">${b.sections.map(x => `<div class="plan-sec"><h3>${esc(x.h)}</h3>${(x.p || []).map(y => `<p>${bt(y)}</p>`).join('')}${x.items ? `<ul class="bullets">${x.items.map(y => `<li>${bt(y)}</li>`).join('')}</ul>` : ''}${x.table ? tbl(x.table) : ''}${(x.after || []).map(y => `<p>${bt(y)}</p>`).join('')}</div>`).join('')}</div>` : '';
        return `<section class="block ${b.type} ${cls}">${(b.label || b.type === 'example') ? `<p class="label">${esc(b.label || 'Example')}</p>` : ''}${b.heading ? `<h2>${esc(b.heading)}</h2>` : ''}${b.frame ? `<p class="frame">${esc(b.frame)}</p>` : ''}${b.quote ? `<aside class="pullquote"><p>${esc(b.quote)}</p></aside>` : ''}${(b.paragraphs || []).map(p => `<p>${bt(p)}</p>`).join('')}${b.bullets ? `<ul class="bullets">${b.bullets.map(x => `<li>${bt(x)}</li>`).join('')}</ul>` : ''}${secs}${b.agenda ? sprintAgenda(b.agenda) : ''}${b.type === 'example' && b.label !== 'From Jaci' ? FICT : ''}${b.wonder ? `<div class="wonder"><p class="wonder-k">Think about it</p><ul>${b.wonder.map(q => `<li>${esc(q)}</li>`).join('')}</ul></div>` : ''}</section>`;
      }
      case 'table':
        return `<section class="block tableblock"><h2>${esc(b.heading)}</h2>${b.frame ? `<p class="frame">${esc(b.frame)}</p>` : ''}${b.intro ? `<p>${esc(b.intro)}</p>` : ''}<div class="tscroll"><table class="ctable rtable"><thead><tr>${b.columns.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map((c, i) => i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td data-col="${esc(b.columns[i])}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${b.after ? `<p style="margin-top:14px">${esc(b.after)}</p>` : ''}</section>`;
      case 'contrast': {
        const n = b.not.items, y = b.instead.items;
        const chart = n.length === y.length
          ? `<table class="ctable"><thead><tr><th scope="col" class="${b.neutral ? '' : 'c-not'}">${esc(b.not.title)}</th><th scope="col" class="${b.neutral ? '' : 'c-yes'}">${esc(b.instead.title)}</th></tr></thead><tbody>${n.map((x, i) => `<tr><td>${esc(x)}</td><td>${esc(y[i])}</td></tr>`).join('')}</tbody></table>`
          : `<div class="contrast"><div class="col not"><h3>${esc(b.not.title)}</h3><ul>${n.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div><div class="col instead"><h3>${esc(b.instead.title)}</h3><ul>${y.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`;
        return `<section class="block contrastblock"><p class="label">Compare</p><h2>${esc(b.heading)}</h2>${b.frame ? `<p class="frame">${esc(b.frame)}</p>` : ''}${chart}</section>`;
      }
      case 'dialogue':
        return `<section class="block"><h2>${esc(b.heading)}</h2>${b.frame ? `<p class="frame">${esc(b.frame)}</p>` : ''}${b.intro ? `<p>${esc(b.intro)}</p>` : ''}<div class="dialogue">${b.lines.map(l => `<div class="line"><span class="who">${esc(l.speaker)}</span><span>${esc(l.text)}</span></div>`).join('')}</div>${b.fict ? FICT : ''}${b.wonder ? `<div class="wonder"><p class="wonder-k">Think about it</p><ul>${b.wonder.map(q => `<li>${esc(q)}</li>`).join('')}</ul></div>` : ''}${b.after ? `<p class="after">${esc(b.after)}</p>` : ''}</section>`;
      case 'steps':
        return `<section class="block"><h2>${esc(b.heading)}</h2>${b.frame ? `<p class="frame">${esc(b.frame)}</p>` : ''}${b.intro ? `<p>${esc(b.intro)}</p>` : ''}<ol class="steps">${b.items.map(x => `<li><div>${esc(x)}</div></li>`).join('')}</ol></section>`;
      case 'summary':
        return `<section class="block summary surface"><h2>${esc(b.heading)}</h2><ul>${b.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
      case 'decision': case 'check': {
        const d = decisions[b.id];
        const letters = 'ABCD';
        return `<section class="block interact" data-block="${esc(b.id)}" data-kind="${b.type}">
          <p class="label">${b.type === 'check' ? 'Check for understanding' : 'Decision practice'}</p>
          <h3>${b.type === 'check' ? 'Show what you learned' : esc(b.heading || b.question)}</h3>
          <p class="frame">${b.type === 'check' ? `This check closes the ${ctx.kind === 'lab' ? 'scenario' : 'lesson'}. Choose the strongest response.` : 'Choose the strongest response. You will see the reasoning after you choose.'}</p>
          ${b.type === 'check' ? `<p class="scenario">${esc(b.question)}</p>` : ''}
          ${b.scenario ? `<p class="scenario">${esc(b.scenario)}</p>` : ''}${b.constraint ? `<p class="constraint">${esc(b.constraint)}</p>` : ''}
          <div class="options" role="group" aria-label="Choose one response">${b.options.map((o, i) => `<button class="opt ${d && d.choice === o.id ? (d.correct ? 'correct' : 'incorrect') : ''}" data-choice="${esc(o.id)}" aria-pressed="${d && d.choice === o.id}"><span class="k" aria-hidden="true">${letters[i]}</span><span>${esc(o.text)}</span></button>`).join('')}</div>
          <div class="fb" role="status" aria-live="polite">${d && d.solved && d.correct ? `<div class="feedback ok"><div class="fb-label">Answered correctly</div><p>Select any option to read its feedback again.</p></div>` : d ? `<div class="feedback no"><div class="fb-label">Not yet</div><p>Your last choice was not the strongest option. Choose again to read the reasoning.</p></div>` : ''}</div>
        </section>`;
      }
      case 'sort': {
        const d = decisions[b.id];
        return `<section class="block interact" data-block="${esc(b.id)}" data-kind="sort">
          <p class="label">Check for understanding</p><h3>${esc(b.heading)}</h3><p class="frame">Sort each item to check what you just read. You will see the reasoning for each one.</p><p>${esc(b.instruction)}</p>
          <div class="sort">${b.items.map(it => `<div class="sort-row"><label for="${esc(b.id)}-${esc(it.id)}" style="margin:0;font-weight:400">${esc(it.text)}</label><div><select id="${esc(b.id)}-${esc(it.id)}" data-sortitem="${esc(it.id)}"><option value="">Choose…</option>${b.buckets.map(bk => `<option value="${esc(bk.id)}" ${d && d.placements && d.placements[it.id] === bk.id ? 'selected' : ''}>${esc(bk.text)}</option>`).join('')}</select><div class="res" data-res="${esc(it.id)}"></div></div></div>`).join('')}</div>
          <div class="row" style="margin-top:16px"><button class="btn secondary" data-checksort>Check my sorting</button>${d && d.solved ? '<span class="pill done">Completed</span>' : ''}</div>
          <div class="fb" role="status" aria-live="polite"></div></section>`;
      }
      case 'written': {
        const v = responses[b.id] || '';
        const rubricState = i => responses[`${b.id}.rubric.${i}`] === '1' ? 'checked' : '';
        return `<section class="block interact" data-block="${esc(b.id)}" data-kind="written">
          <p class="label">Written practice</p><h3>${esc(b.heading)}</h3><p class="frame">Put it in your own words. ${ctx.wb ? `You can also write this on page ${ctx.wb.notes} of your workbook, under ${ctx.kind === 'lab' ? 'the reflection' : 'Space for notes and takeaways'}.` : ''}</p><p>${esc(b.prompt)}</p>${b.guidance ? `<p class="muted small">${esc(b.guidance)}</p>` : ''}
          <div class="field"><label for="w-${esc(b.id)}">Your response</label><textarea id="w-${esc(b.id)}" data-save="${esc(b.id)}" rows="7">${esc(v)}</textarea><p class="privacy">${esc(CONFIG.course.privacyNote)} Aim for at least ${b.minChars || 40} characters.</p></div>
          <div class="row"><button class="btn secondary sm" data-savenow>Save response</button><button class="btn quiet sm" data-showmodel aria-expanded="false">Show a model</button><button class="btn quiet sm" data-clear>Clear and rewrite</button></div>
          <div class="model" hidden><p class="label">One model response</p><p>${esc(b.model)}</p><p class="small muted" style="margin:0">A model is one good answer, not the only one. Rate your own response against the points below.</p></div>
          <p style="margin:16px 0 0"><strong>Self-check</strong> <span class="muted small">(your rating, for you)</span></p>
          <ul class="rubric">${b.rubric.map((r, i) => `<li><input type="checkbox" id="r-${esc(b.id)}-${i}" data-rubric="${esc(b.id)}.rubric.${i}" ${rubricState(i)}><label for="r-${esc(b.id)}-${i}" style="font-weight:400;margin:0">${esc(r)}</label></li>`).join('')}</ul>
        </section>`;
      }
      case 'tool':
        return `<section class="block interact tool-fields" data-block="${esc(b.id)}" data-kind="tool">
          <h3>${esc(b.heading)}</h3>${b.why ? `<p class="frame">${esc(b.why)}</p>` : ''}<p>${esc(b.description)}${ctx.wb ? ` It is on page ${ctx.wb.tool} of your workbook, and the blank PDF is in My tools.` : ''}</p><p class="small muted">Practice it here with fictional details. What you type saves to your account.</p>
          ${b.fields.map(f => `<div class="field"><label for="t-${esc(b.id)}-${esc(f.id)}">${esc(f.label)}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</label><textarea id="t-${esc(b.id)}-${esc(f.id)}" data-save="${esc(b.id)}.${esc(f.id)}" rows="2">${esc(responses[`${b.id}.${f.id}`] || '')}</textarea></div>`).join('')}
          <p class="privacy">${esc(CONFIG.course.privacyNote)}</p>
          <div class="row"><button class="btn secondary sm" data-savenow>Save tool</button><a class="btn quiet sm" href="#/tools">Open My tools to print</a></div>
        </section>`;
      default: return '';
    }
  }

  function reqList(reqs) {
    const say = l => { if (l === 'Knowledge check answered correctly') return 'Answer “Show what you learned” correctly'; const m = /^(Decision|Sort completed|Written practice saved|Tool started): (.+)$/.exec(l); if (!m) return l; return ({ 'Decision': 'Answer the decision', 'Sort completed': 'Complete the sort', 'Written practice saved': 'Save your response for', 'Tool started': 'Add an idea to' })[m[1]] + ` “${m[2]}”`; };
    return `<ul class="reqs">${reqs.map(r => `<li class="${r.met ? 'met' : 'unmet'}"><span class="reqpill">${r.met ? 'Done' : 'To do'}</span> <a href="#" data-jump="${esc(r.id)}">${esc(say(r.label))}</a></li>`).join('')}</ul>`;
  }

  function pathNav(kind, it) {
    const kinds = it.blocks.map(b => b.type);
    const steps = [
      ['READ', 'var(--read)', ['why', 'teach', 'example', 'contrast', 'dialogue', 'steps']],
      ['SORT', 'var(--sort)', ['sort']], ['DECIDE', 'var(--decide)', ['decision']],
      ['WRITE', 'var(--write)', ['written']], ['KEEP', 'var(--keep)', ['tool']], ['CHECK', 'var(--check)', ['check']],
    ].filter(([, , t]) => t.some(x => kinds.includes(x)));
    return `<nav class="pathnav" aria-label="Jump to a part of this ${kind === 'lab' ? 'scenario' : kind}">${steps.map(([n, c, t]) => `<button type="button" class="pn-chip" style="--c:${c}" data-goto="${t.join(',')}">${n}</button>`).join('<span class="pn-arrow" aria-hidden="true">›</span>')}<span class="pn-arrow" aria-hidden="true">›</span><button type="button" class="pn-chip pn-finish" data-goto="finish">FINISH</button></nav>`;
  }

  function setupTracker(kind) {
    const tk = document.getElementById('tracker'); if (!tk) return;
    const secs = [...app.querySelectorAll('.reading > section.block'), document.getElementById('donebox')].filter(Boolean);
    const names = []; let n = 0;
    secs.forEach((el, i) => {
      const hd = el.querySelector('h2, h3');
      let name = el.id === 'donebox' ? 'Finish' : el.dataset.kind === 'check' ? 'Check for understanding' : hd ? hd.textContent.trim() : (i === 0 ? 'Opening' : names[i - 1] || 'Opening');
      names.push(name);
    });
    const bar = document.getElementById('tkbar');
    bar.innerHTML = secs.map((_, i) => `<button type="button" class="tk-seg" data-seg="${i}" aria-label="Go to ${esc(names[i])}" title="${esc(names[i])}"></button>`).join('');
    const hdr = document.querySelector('header'); const off = () => (hdr && getComputedStyle(hdr).position !== 'static' ? hdr.offsetHeight : 0);
    tk.style.top = off() + 'px';
    const line = () => off() + tk.offsetHeight + 90;
    bar.querySelectorAll('.tk-seg').forEach(b => b.onclick = () => { const el = secs[+b.dataset.seg]; scrollTo({ top: el.getBoundingClientRect().top + scrollY - line() + 24, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); });
    let cur = -1;
    const upd = () => {
      if (!document.body.contains(tk)) { removeEventListener('scroll', upd); removeEventListener('resize', upd); return; }
      let c = 0; const y = line(); secs.forEach((el, i) => { if (el.getBoundingClientRect().top <= y) c = i; });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) c = secs.length - 1;
      if (c === cur) return; cur = c;
      document.getElementById('tknow').textContent = names[c];
      document.getElementById('tkcount').textContent = `Part ${c + 1} of ${secs.length}`;
      bar.querySelectorAll('.tk-seg').forEach((b, i) => { b.classList.toggle('done', i < c); b.classList.toggle('now', i === c); if (i === c) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    };
    addEventListener('scroll', upd, { passive: true }); addEventListener('resize', upd); upd();
  }

  function glossaryView() {
    return `<p class="eyebrow">Glossary</p><h1>Special education words to know</h1>
      <p class="lede">The words you will hear in IEP meetings, team conversations, and scholar plans, explained in plain language. Your school may use some of these words a little differently, so ask your teacher or case manager when you are not sure.</p>
      ${GLOSSARY.map(g => `<section class="block glossary"><h2>${esc(g.g)}</h2><dl>${g.items.map(w => `<div><dt>${esc(w.t)}</dt><dd>${esc(w.d)}</dd></div>`).join('')}</dl></section>`).join('')}
      <p class="muted" style="margin-top:20px">These definitions follow New Jersey’s special education rules (N.J.A.C. 6A:14) and federal law. Your workbook has the same list on page 42.</p>`;
  }

  function firstMonthView() {
    const f = GUIDES.firstMonth;
    return `<article class="reading fade guide"><p class="crumb"><a href="#/home">Course home</a> › Your first month</p>
      <p class="eyebrow">For new paraprofessionals</p><h1>Your first month</h1>
      <p class="lede">${esc(f.intro)}</p>
      ${f.sections.map(x => `<section class="block"><h2>${esc(x.h)}</h2><ul class="bullets">${x.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('')}
      <section class="block example"><h2>${esc(f.story.h)}</h2>${f.story.p.map(t => `<p>${esc(t)}</p>`).join('')}<p class="small muted" style="margin:0">Fictional story.</p></section>
      <section class="block"><h2>${esc(f.whoTitle)}</h2><table class="ctable"><thead><tr><th>For</th><th>Ask</th></tr></thead><tbody>${f.who.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</tbody></table>
      <p class="small muted">Your workbook has this checklist on page 44, and a page for your school’s own rules on page 45.</p></section>
      <p><a class="btn" href="#/lesson/lesson-1">Go to Lesson 1</a></p></article>`;
  }
  function schoolsView() {
    const g = CONFIG.course.groupLicensing;
    const mailto = `mailto:${g.email}?subject=${encodeURIComponent(g.subject)}&body=${encodeURIComponent(g.body)}`;
    const li = a => `<ul class="bullets">${a.map(i => `<li>${i}</li>`).join('')}</ul>`;
    return `<article class="reading fade guide"><p class="eyebrow">For school and district leaders</p><h1>Paraprofessional Practice for your team</h1>
      <p class="lede">Self-paced professional learning for paraprofessionals, written by a former paraprofessional, special education teacher, and assistant principal of special education in New Jersey.</p>
      <section class="block"><h2>What each staff member gets</h2>${li(['11 lessons and 6 classroom scenarios, with a decision, written practice, and a printable tool in each.', 'At least 6 hours of learning, tracked by the course.', 'A 24-question knowledge check. Staff pass with 20 correct, and correct answers stay hidden until they pass or reach their 3rd attempt.', 'A 45-page workbook, downloaded inside the course with the staff member’s name on every page, with a first-month checklist and Who to ask table on page 44 and a My school’s rules page on page 45, plus 13 printable tools and a 1-page SPRINT agenda for team meetings.', 'A glossary of 37 special education terms and a first-month guide for new hires.', 'A certificate that shows course hours, the knowledge check score, and a verification code.'])}</section>
      <section class="block"><h2>What your staff practice</h2>${li(['Following IEP accommodations, BIPs, and health plans as written, and asking before changing anything.', 'Giving the least help that works, protecting wait time, and recording the prompt they used.', 'Writing factual notes and data your teachers and IEP teams can use.', 'Raising a concern with a teacher through a set routine, away from scholars.', 'Sending family questions to the authorized person, and keeping phones away while supervising.', 'Knowing their limits on medication, physical intervention, and plan changes, and when to call for help.'])}
        <p>For your teachers and IEP teams, that means fewer guesses, cleaner data, and fewer conversations that start with “I didn’t know.”</p></section>
      <section class="block"><h2>Built on New Jersey rules</h2><p>Definitions follow N.J.A.C. 6A:14 and federal law, including IDEA, Section 504, and FERPA. The workbook includes a reference to the New Jersey Professional Standards for Teachers. The course is supplemental professional learning. It is not approved by the New Jersey Department of Education, and it is not a license, state certification, or continuing education credit.</p></section>
      <section class="block"><h2>Where your district’s rules fit</h2><p>The course never replaces local policy. Every lesson tells staff to follow your school’s procedures, and workbook page 45 gives each staff member a page to fill in with your rules.</p>${li(GUIDES.schoolRules.map(esc))}</section>
      <section class="block"><h2>New hires and veterans</h2><p>New hires start with the first-month guide. Experienced staff move quickly through familiar basics and spend their time on harder classroom decisions, data, and role alignment. Each staff member works in their own account.</p></section>
      <section class="block"><h2>Verifying completion</h2><p>Each certificate carries a verification code that anyone can confirm on this site. For group licenses, such as a cohort of 40 staff, each staff member gets their own account, and Intentional Education sends your designated contact a completion report with each person’s completion date, course hours, knowledge check score, and verification code.</p></section>
      <section class="surface"><h2 style="margin-top:0">Bring it to your team</h2><p>Email <a href="${mailto}">${esc(g.email)}</a> with your school or district name, the number of staff, and your timeline.</p><p style="margin:0"><a class="btn" href="${mailto}">Email about group licensing</a></p></section></article>`;
  }

  // ---------- lesson / lab page ----------
  async function itemPage(kind, key) {
    await loadMe();
    if (!me) { app.innerHTML = view.signin(); wire.signin(); return; }
    if (!me.entitled) { app.innerHTML = view.noAccess(); wire.noAccess(); return; }
    const data = await api(`content/${encodeURIComponent(key)}`);
    const it = data.item; const c = CONFIG.course;
    const list = kind === 'lesson' ? c.lessons : c.labs;
    const idx = list.findIndex(x => x.key === key);
    const prev = idx > 0 ? list[idx - 1] : null; const next = idx < list.length - 1 ? list[idx + 1] : null;
    const nextHref = next ? `#/${kind}/${next.key}` : (kind === 'lesson' ? '#/lab/lab-a' : '#/assessment');
    const nextLabel = next ? `Next: ${next.title}` : (kind === 'lesson' ? 'Continue to the practice scenarios' : 'Continue to the knowledge check');
    const wbGoal = kind === 'lesson' ? 5 + 2 * (it.number - 1) + (it.number > 1 ? 1 : 0) + (it.number > 3 ? 4 : 0) + (it.number > 4 ? 1 : 0) : 33 + 'ABCDEF'.indexOf(it.letter);
    const wb = kind === 'lesson' ? { notes: wbGoal, tool: wbGoal + 1 } : { notes: wbGoal, tool: wbGoal };
    const ctx = { decisions: data.decisions, responses: data.responses, item: key, kind, wb };
    const complete = data.status === 'complete';
    app.innerHTML = `<article class="fade">
      <p class="crumb"><a href="#/home">Course home</a> › ${kind === 'lesson' ? `Lesson ${it.number} of 11` : `Scenario ${esc(it.letter)} of 6`}</p>
      <div class="row" style="justify-content:space-between"><p class="eyebrow" style="margin:0">${kind === 'lesson' ? `Lesson ${it.number}` : `Practice scenario ${esc(it.letter)}`}</p><span id="savestatus" class="status ${complete ? 'ok' : ''}"><span class="dot" aria-hidden="true"></span><span>${complete ? 'Complete' : 'Saved to your account as you work'}</span></span></div>
      <h1>${esc(it.title)}</h1>
      ${it.goal ? `<div class="goalcard"><div><p class="gc-label">Your goal</p><p class="gc-goal">${esc(it.goal)}</p></div><div><p class="gc-label">Why it matters</p><p>${esc(it.why || '')}</p></div><div><p class="gc-label">By the end</p><p>${esc(it.outcome)}</p></div></div>` : `<p class="outcome">${esc(it.outcome)}</p>`}
      <p class="wbref">${kind === 'lesson' ? `<strong>Workbook pages ${wb.notes} and ${wb.tool}.</strong> Notes on page ${wb.notes}. Your tool on page ${wb.tool}.${it.number === 3 ? ' The full sample BIP is on pages 12 to 15.' : it.number === 4 ? ' The prompting hierarchy is on page 18.' : ''}` : `<strong>Workbook page ${wb.notes}.</strong> Space to reflect on this scenario.`}</p>
      ${it.words && it.words.length ? `<details class="wordsbox" open><summary>Words to know</summary><p class="wb-all">You do not need to memorize these. You will see each word in action in this lesson. <a href="#/glossary">See every word in the glossary</a></p><dl>${it.words.map(w => `<div><dt>${esc(w.t)}</dt><dd>${esc(w.d)}</dd></div>`).join('')}</dl></details>` : ''}
      <nav id="tracker" class="tracker" aria-label="Where you are in this ${kind === 'lab' ? 'scenario' : 'lesson'}"><div class="tk-row"><span class="tk-now" id="tknow"></span><span class="tk-count" id="tkcount"></span></div><div class="tk-bar" id="tkbar"></div></nav>
      ${kind === 'lab' ? `<section class="setup"><p class="label">The setup</p><p>${esc(it.setup.scene)}</p><p style="margin:10px 0 0"><strong>Approved supports and directions in this scene</strong></p><ul>${it.setup.approved.map(a => `<li>${esc(a)}</li>`).join('')}</ul><p class="small muted" style="margin:12px 0 0">Work through every scene on your own. The partner role-play at the end is optional. Fictional story.</p></section>` : ''}
      <div class="reading">${it.blocks.map(b => renderBlock(b, ctx)).join('')}</div>
      ${kind === 'lab' ? `<details class="block roleplay rp-wrap"><summary><span class="dg-chip" style="background:#fff">OPTIONAL</span> Partner role-play</summary><p>If you have a colleague, use these role cards and the debrief. The observer scores evidence-centered language, listening, role clarity, and whether a next step was agreed, using the rubric below.</p><div class="cards"><div class="card"><h4>Teacher</h4><p style="margin:0">${esc(it.roleplay.teacher)}</p></div><div class="card"><h4>Paraprofessional</h4><p style="margin:0">${esc(it.roleplay.para)}</p></div><div class="card"><h4>Observer</h4><p style="margin:0">${esc(it.roleplay.observer)}</p></div></div><details><summary>Debrief questions</summary><ul class="bullets">${it.roleplay.debrief.map(d => `<li>${esc(d)}</li>`).join('')}</ul></details><details><summary>Scenario performance rubric (0, 1, 2)</summary><ul class="bullets">${(data.item.rubric || []).map(r => `<li>${esc(r)}</li>`).join('')}</ul></details></details>` : ''}
      <section class="block done-box" id="donebox">
        <div style="flex:1;min-width:240px"><strong>${complete ? `${kind === 'lesson' ? 'Lesson' : 'Scenario'} complete. Your work is saved.` : `Finish this ${kind === 'lab' ? 'scenario' : kind}`}</strong>
          <p class="small muted" style="margin:4px 0 0">${complete ? 'You are ready for the next activity. You can come back and change your written work any time.' : `Finish the activities listed below to complete this ${kind === 'lab' ? 'scenario' : kind}. The button checks your work and shows anything still open.`}</p>
          <div id="reqs">${complete ? '' : reqList(data.requirements)}</div></div>
        ${complete ? '' : `<button class="btn" id="markdone">Mark ${kind === 'lab' ? 'scenario' : 'lesson'} complete</button>`}
      </section>
      <nav class="pager" aria-label="Lesson navigation">${prev ? `<a class="btn quiet" href="#/${kind}/${esc(prev.key)}">Previous: ${esc(prev.title)}</a>` : `<a class="btn quiet" href="#/home">Course home</a>`}<a class="btn ${complete ? '' : 'secondary'}" href="${nextHref}">${esc(nextLabel)}</a></nav>
    </article>`;
    wire.item(key, kind, data);
    setupTracker(kind);
  }

  // ---------- wiring ----------
  const wire = {
    signin() {
      const f = document.getElementById('emailform'); if (!f) return;
      const msgs = { no_match: 'That email and course key do not match. Use the exact email you purchased with, or the email your school enrolled, and the full key.', access_revoked: 'This course key is no longer active. Email support if that is not right.', too_many_attempts: 'Too many tries. Wait 15 minutes, then try again.', not_configured: 'Sign-in is being set up. Please try again in a few minutes.', bad_email: 'Enter a complete email address.', bad_key: 'Enter the full course key.' };
      f.onsubmit = async e => {
        e.preventDefault(); const email = f.email.value.trim().toLowerCase(); const key = f.key.value.trim(); const err = document.getElementById('emailerr');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = msgs.bad_email; err.hidden = false; f.email.focus(); return; }
        if (key.length < 6) { err.textContent = msgs.bad_key; err.hidden = false; f.key.focus(); return; }
        const btn = f.querySelector('button[type=submit]'); btn.disabled = true; err.hidden = true;
        try {
          const r = await fetch(`${BASE}/api/public/signin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, key }) });
          const d = await r.json().catch(() => ({}));
          if (!r.ok || !d.access_token) throw new Error(msgs[d.error] || `Sign-in did not work (${r.status}). Try again.`);
          setSession(d); pendingEmail = email; store.set('pp.pendingEmail', email); me = null; await loadMe(true);
          go(me.entitled ? '#/home' : '#/noaccess');
        } catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; }
      };
    },
    noAccess() {
      const r = document.getElementById('recheck'); if (r) r.onclick = async () => { r.disabled = true; await loadMe(true); if (me.entitled) go('#/home'); else { r.disabled = false; r.textContent = 'Still no access. Check again'; } };
      const s = document.getElementById('signout2'); if (s) s.onclick = signOut;
    },
    item(key, kind, data) {
      const root = app;
      // decisions and checks
      root.querySelectorAll('[data-kind=decision],[data-kind=check]').forEach(sec => {
        sec.querySelectorAll('.opt').forEach(btn => btn.onclick = async () => {
          const blockId = sec.dataset.block; const choice = btn.dataset.choice;
          sec.querySelectorAll('.opt').forEach(o => { o.setAttribute('aria-pressed', 'false'); o.classList.remove('correct', 'incorrect'); });
          btn.setAttribute('aria-pressed', 'true'); btn.disabled = true;
          try {
            const r = await api('answer', { method: 'POST', body: { item: key, block: blockId, choice } });
            btn.classList.add(r.correct ? 'correct' : 'incorrect');
            sec.querySelector('.fb').innerHTML = `<div class="feedback ${r.correct ? 'ok' : 'no'}"><div class="fb-label">${r.correct ? 'Strong choice' : 'Not the strongest choice'}</div><p>${esc(r.text)}</p>${r.correct ? '' : '<p class="small" style="margin-top:8px">Choose another option to try again. Nothing is scored here.</p>'}</div>`;
            refreshReqs();
          } catch (e) { sec.querySelector('.fb').innerHTML = `<div class="notice err">Could not record that choice (${esc(e.message)}). Check your connection and try again.</div>`; }
          btn.disabled = false;
        });
      });
      // sorts
      root.querySelectorAll('[data-kind=sort]').forEach(sec => {
        sec.querySelector('[data-checksort]').onclick = async () => {
          const placements = {}; sec.querySelectorAll('select[data-sortitem]').forEach(s => { if (s.value) placements[s.dataset.sortitem] = s.value; });
          const missing = [...sec.querySelectorAll('select[data-sortitem]')].filter(s => !s.value);
          if (missing.length) { sec.querySelector('.fb').innerHTML = `<div class="notice warn">Choose a category for every item first.</div>`; missing[0].focus(); return; }
          try {
            const r = await api('sort', { method: 'POST', body: { item: key, block: sec.dataset.block, placements } });
            r.results.forEach(res => { const el = sec.querySelector(`[data-res="${res.id}"]`); el.className = `res ${res.correct ? 'ok' : 'no'}`; el.textContent = `${res.correct ? 'Correct.' : 'Not quite.'} ${res.explain}`; });
            sec.querySelector('.fb').innerHTML = r.solved ? `<div class="feedback ok"><div class="fb-label">All sorted correctly</div><p>Read the explanations above once more before you move on.</p></div>` : `<div class="feedback no"><div class="fb-label">Some items need another look</div><p>Read the explanation under each item, adjust, and check again.</p></div>`;
            refreshReqs();
          } catch (e) { sec.querySelector('.fb').innerHTML = `<div class="notice err">Could not check (${esc(e.message)}).</div>`; }
        };
      });
      // autosave text
      root.querySelectorAll('[data-save]').forEach(ta => {
        ta.addEventListener('input', () => saver.schedule(key, ta.dataset.save, ta.value));
        ta.addEventListener('blur', () => saver.flush().then(refreshReqs));
      });
      root.querySelectorAll('[data-rubric]').forEach(cb => cb.addEventListener('change', () => { saver.schedule(key, cb.dataset.rubric, cb.checked ? '1' : '0'); }));
      root.querySelectorAll('[data-savenow]').forEach(b => b.onclick = async () => { b.closest('section').querySelectorAll('[data-save]').forEach(ta => saver.schedule(key, ta.dataset.save, ta.value)); await saver.flush(); refreshReqs(); });
      root.querySelectorAll('[data-showmodel]').forEach(b => b.onclick = () => { const m = b.closest('section').querySelector('.model'); m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); b.textContent = m.hidden ? 'Show a model' : 'Hide the model'; });
      root.querySelectorAll('[data-clear]').forEach(b => b.onclick = () => { const ta = b.closest('section').querySelector('textarea[data-save]'); if (ta.value && !confirm('Clear your response and start again? Your previous text will be replaced when you save.')) return; ta.value = ''; ta.focus(); saver.schedule(key, ta.dataset.save, ''); });
      // completion
      async function refreshReqs() {
        const box = document.getElementById('reqs'); if (!box) return;
        try { const d = await api(`content/${encodeURIComponent(key)}`); box.innerHTML = d.status === 'complete' ? '' : reqList(d.requirements); wireJumps(); } catch { /* ignore */ }
      }
      function wireJumps() { root.querySelectorAll('[data-jump]').forEach(a => a.onclick = e => { e.preventDefault(); const t = root.querySelector(`[data-block="${a.dataset.jump}"]`); if (t) { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); const f = t.querySelector('button,textarea,select'); if (f) f.focus({ preventScroll: true }); } }); }
      wireJumps();
      const md = document.getElementById('markdone');
      if (md) md.onclick = async () => {
        md.disabled = true; await saver.flush();
        try {
          const r = await api('complete', { method: 'POST', body: { item: key } });
          if (r.ok) { me = null; await loadMe(true); itemPage(kind, key); }
        } catch (e) {
          if (e.status === 409 && e.data?.requirements) { document.getElementById('reqs').innerHTML = `<p class="small" style="margin:8px 0 0;color:var(--err-ink)">A few things are still open:</p>${reqList(e.data.requirements)}`; wireJumps(); }
          else document.getElementById('reqs').innerHTML = `<div class="notice err">Could not mark complete (${esc(e.message)}).</div>`;
          md.disabled = false;
        }
      };
    },
  };

  // ---------- routes ----------
  route(/^\/$/, async () => { await loadMe(); if (me?.entitled) { go('#/home'); return; } app.innerHTML = view.landing(); });
  // A school enrollment email opens #/start/<email and key>. Fill the form, then drop the key from the address bar and history.
  route(/^\/start\/([A-Za-z0-9_-]+)$/, async code => {
    let email = '', key = '';
    try { const t = decodeURIComponent(escape(atob(code.replace(/-/g, '+').replace(/_/g, '/')))); [email, key] = t.split('\n'); } catch (_) { /* bad link */ }
    history.replaceState(null, '', '#/signin');
    await loadMe(); if (me && me.email === (email || '').toLowerCase()) { go(me.entitled ? '#/home' : '#/noaccess'); return; }
    app.innerHTML = view.signin(email && key ? '' : 'That link is incomplete. Enter your email and the course key from your enrollment email.');
    const f = document.getElementById('emailform');
    if (f && email && key) { f.email.value = email; f.key.value = key; const n = document.createElement('p'); n.className = 'notice'; n.textContent = 'Your email and course key are filled in. Select Sign in to start.'; f.prepend(n); }
    wire.signin();
  });
  route(/^\/signin$/, async () => { await loadMe(); if (me) { go(me.entitled ? '#/home' : '#/noaccess'); return; } app.innerHTML = view.signin(); wire.signin(); });
  route(/^\/noaccess$/, async () => { await loadMe(true); if (!me) { go('#/signin'); return; } if (me.entitled) { go('#/home'); return; } app.innerHTML = view.noAccess(); wire.noAccess(); });
  route(/^\/welcome$/, async () => { await loadMe(); if (!me?.entitled) { go(me ? '#/noaccess' : '#/signin'); return; } store.set('pp.seenWelcome', true); app.innerHTML = view.welcome(); });
  route(/^\/orientation$/, async () => {
    await loadMe(); if (!me?.entitled) { go(me ? '#/noaccess' : '#/signin'); return; }
    let choice = me.profile?.orientation_choice || '';
    const paint = () => { app.innerHTML = view.orientation(choice); const o = CONFIG.course.orientation.options.find(x => x.id === choice); document.getElementById('orient-tools').innerHTML = o ? `<div class="surface" style="margin-top:18px"><p class="label">Tools you will build first</p><ul class="bullets" style="margin:0">${o.tools.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''; app.querySelectorAll('.opt').forEach(b => b.onclick = async () => { choice = b.dataset.choice; paint(); try { await api('profile', { method: 'POST', body: { orientation_choice: choice } }); me.profile = { ...(me.profile || {}), orientation_choice: choice }; } catch { /* ignore */ } }); };
    paint();
  });
  route(/^\/mywork$/, async () => {
    await loadMe(); if (!me) { app.innerHTML = view.signin(); wire.signin(); return; } if (!me.entitled) { app.innerHTML = view.noAccess(); wire.noAccess(); return; }
    app.innerHTML = '<section class="reading fade"><p class="eyebrow">My work</p><h1>Gathering your work</h1><p class="muted">One moment.</p></section>';
    const c = CONFIG.course; const items = [...c.lessons.map(x => ['lesson', x]), ...c.labs.map(x => ['lab', x])];
    const parts = [];
    for (const [kind, x] of items) {
      let d; try { d = await api(`content/${encodeURIComponent(x.key)}`); } catch (_) { continue; }
      const r = d.responses || {}; const rows = [];
      for (const b of (d.item.blocks || [])) {
        if (b.type === 'written' && (r[b.id] || '').trim()) rows.push(`<h3>${esc(b.heading)}</h3><p class="mw-a">${esc(r[b.id])}</p>`);
        if (b.type === 'tool') { const f = (b.fields || []).filter(f => (r[`${b.id}.${f.id}`] || '').trim()); if (f.length) rows.push(`<h3>${esc(b.heading)}</h3>${f.map(f => `<p class="mw-l">${esc(f.label)}</p><p class="mw-a">${esc(r[`${b.id}.${f.id}`])}</p>`).join('')}`); }
      }
      if (rows.length) parts.push(`<section class="mw-item"><p class="eyebrow">${kind === 'lesson' ? `Lesson ${x.number}` : `Scenario ${esc(x.letter)}`}</p><h2>${esc(x.title)}</h2>${rows.join('')}</section>`);
    }
    app.innerHTML = `<article class="reading fade mywork"><p class="crumb"><a href="#/home">Course home</a> › My work</p><h1>My work</h1>
      <p>Everything you have written and saved in the course, in one place. Print it, or save it as a PDF from your browser’s print window.</p>
      <div class="row noprint"><button class="btn sm" type="button" onclick="window.print()">Print my work</button><button class="btn quiet sm" type="button" id="exportbtn">Download a data copy</button></div>
      ${parts.length ? parts.join('') : '<p class="muted">Nothing saved yet. Your written practice and tools will appear here as you save them.</p>'}</article>`;
    document.getElementById('exportbtn').onclick = async () => { try { const d = await api('export'); const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'paraprofessional-practice-my-work.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } catch (e) { alert(`Could not download: ${e.message}`); } };
  });
  route(/^\/how$/, async () => { await loadMe(); app.innerHTML = view.how(); });
  route(/^\/home$/, async () => {
    await loadMe(true); if (!me) { app.innerHTML = view.signin(); wire.signin(); return; } if (!me.entitled) { app.innerHTML = view.noAccess(); wire.noAccess(); return; }
    const status = {}; (me.progress || []).forEach(p => status[p.item_key] = p.status);
    app.innerHTML = view.home(me, status);
    aboutMe();
    document.querySelectorAll('dialog.note-pop').forEach(d => d.remove());
    if (!store.get('pp.noteSeen')) {
      const f = CONFIG.course.founderLetter, first = !(me.progress || []).length;
      const dlg = document.createElement('dialog'); dlg.className = 'note-pop'; dlg.setAttribute('aria-labelledby', 'note-h');
      dlg.innerHTML = `<div class="np-bar" aria-hidden="true"></div><p class="kicker">Welcome to Paraprofessional Practice</p><h2 id="note-h">${esc(f.heading)}</h2>${f.paragraphs.map(x => `<p>${esc(x)}</p>`).join('')}<p class="np-sig">${esc(f.signature)}<span>${esc(f.role)}</span></p><div class="row np-actions">${first ? '<a class="btn" href="#/lesson/lesson-1" data-close>Start Lesson 1</a><button class="btn quiet" type="button" data-close>See my course home</button>' : '<button class="btn" type="button" data-close>Go to my course</button>'}</div>`;
      document.body.appendChild(dlg);
      const done = () => { store.set('pp.noteSeen', true); if (dlg.open) dlg.close(); dlg.remove(); };
      dlg.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', done));
      dlg.addEventListener('cancel', done); window.addEventListener('hashchange', done, { once: true });
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); const hh = dlg.querySelector('#note-h'); hh.setAttribute('tabindex', '-1'); hh.focus({ preventScroll: true }); dlg.scrollTop = 0;
    }
    const xb = document.getElementById('exportbtn'); if (xb) xb.onclick = async () => { try { const d = await api('export'); const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'paraprofessional-practice-my-work.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } catch (e) { alert(`Could not export: ${e.message}`); } };
  });
  route(/^\/lesson\/(lesson-\d{1,2})$/, key => itemPage('lesson', key));
  route(/^\/lab\/(lab-[a-f])$/, key => itemPage('lab', key));
  route(/^\/tools$/, toolsPage);
  route(/^\/first-month$/, async () => { await loadMe(); if (!me?.entitled) { go(me ? '#/noaccess' : '#/signin'); return; } app.innerHTML = firstMonthView(); });
  route(/^\/schools$/, async () => { await loadMe(); app.innerHTML = schoolsView(); });
  route(/^\/glossary$/, async () => { await loadMe(); if (!me?.entitled) { go(me ? '#/noaccess' : '#/signin'); return; } app.innerHTML = glossaryView(); });
  route(/^\/assessment$/, assessmentPage);
  route(/^\/certificate$/, certificatePage);
  route(/^\/support$/, async () => { await loadMe(); app.innerHTML = supportView(); });
  route(/^\/verify\/([A-Za-z0-9-]+)$/, async code => {
    const r = await fetch(`${BASE}/verify/${encodeURIComponent(code)}`); const d = await r.json().catch(() => ({ valid: false }));
    app.innerHTML = d.valid ? h`<section class="reading center" style="max-width:600px"><p class="eyebrow">Certificate verification</p><h1>Valid certificate</h1><div class="surface stack"><p style="margin:0"><strong>${d.name}</strong></p><p style="margin:0">${d.course}</p><p style="margin:0" class="muted">Completed ${new Date(d.completed_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}, certificate ${d.certificate_id}</p><p class="small muted" style="margin:0">${d.note}</p></div></section>` : h`<section class="reading center" style="max-width:600px"><p class="eyebrow">Certificate verification</p><h1>No certificate found</h1><p>Check the code and try again. Codes look like PP-XXXX-XXXX.</p></section>`;
  });

  function supportView() {
    const s = CONFIG.course.support.email;
    return h`<section class="reading center fade" style="max-width:720px">
      <p class="eyebrow">Support</p><h1>Saving, printing, access, and privacy</h1>
      <h2 style="margin-top:0">Saving and resuming</h2>
      <p>Your decisions, written practice, and tools save to your account as you work. The save status near the top of each lesson tells you when the last save happened. If it reads not saved, your connection dropped. Press Retry, or keep working and it will retry on its own. Sign in from any device with the same email and your work is there. You can also download everything you have written from Course home.</p>
      <h2>Signing in</h2>
      <p>Sign in with the email you used at checkout and your course key. Your course key is in your Payhip receipt email and on your Payhip purchase page. Your key works only with the email you purchased with. We cannot change the email on a purchase, and the course is non-refundable. School and district learners sign in with the email their school enrolled, using the key and Start my course button in their enrollment email. Each device stays signed in until you sign out.</p>
      <h2>Printing</h2>
      <p>Open My tools, choose a tool, and use Print filled or Print blank. Your browser’s print dialog can save a PDF. The certificate prints from the completion page.</p>
      <h2>What we save and why</h2>
      <div class="savegrid">
        <div class="savecard"><b>Your account</b><span>Your email address and the name on your certificate.</span></div>
        <div class="savecard"><b>Your purchase</b><span>The Payhip order number, product, amount, and date.</span></div>
        <div class="savecard"><b>Your work</b><span>Lesson progress, decisions, responses, and the tools you fill in.</span></div>
        <div class="savecard"><b>Your knowledge check</b><span>Each attempt, its score, and the date.</span></div>
        <div class="savecard"><b>Your certificate</b><span>Your completion date and verification code.</span></div>
        <div class="savecard"><b>Security logs</b><span>Sign-in sessions and purchase notices from Payhip.</span></div>
      </div>
      <ul class="bullets">
        <li>Our service providers. Supabase hosts the database and sign-in. Payhip processes payment. Microsoft 365 sends email.</li>
        <li>We do not sell your personal information or use it for advertising. We use these service providers only to run the course, process purchases, keep your account, and send necessary messages.</li>
        <li>In this course, practice with fictional initials and details. Never enter a real scholar’s name, initials, student record, or anything else that identifies a scholar or family.</li>
        <li>Real records belong only in your school’s authorized systems.</li>
      </ul>
      <p>To request deletion of your account and all stored responses, email <a href="mailto:${s}?subject=${encodeURIComponent('Paraprofessional Practice: delete my data')}">${s}</a> from your purchase email. We honor requests within 30 days. Purchase records needed for accounting are retained as required.</p>
      <h2>Use policy</h2>
      <p>Each purchase licenses one learner. Group licensing for schools and districts gives every staff member their own account. The course is supplemental professional learning and is not a license, state certification, or continuing education credit. Nothing in it replaces your school’s policies, training, supervision, or an IEP team’s decisions.</p>
      ${raw(view.groupLicensing())}
      <p class="small muted" style="margin-top:24px">Intentional Education LLC, intentionaleducation.us, ${s}</p>
    </section>`;
  }

  // ---------- tools page ----------
  async function toolsPage() {
    await loadMe(); if (!me) { app.innerHTML = view.signin(); wire.signin(); return; } if (!me.entitled) { app.innerHTML = view.noAccess(); wire.noAccess(); return; }
    const d = await api('tools');
    app.innerHTML = `<section class="fade"><p class="eyebrow">My tools</p><h1>Your printable tools</h1>
      <p class="lede reading">These are the tools to use in your class with your scholars and colleagues. Open a tool to add your ideas. Each one opens as a blank PDF template you can print for your team, and you can print a copy with your own answers. Your work saves to your account.</p>
      <div class="sp-card"><div><p class="label">Your workbook</p><h2>Paraprofessional Practice Course Workbook</h2><p>40 pages, with a notes page for every lesson and scenario and every tool. Your copy prints your name on each page, so it is yours alone. Print it, or write on it on a computer or iPad.</p></div><button class="btn" type="button" id="getworkbook">Download my workbook</button></div>
      <div class="sp-card"><div><p class="label">Team agenda</p><h2>The 10-minute SPRINT agenda</h2><p>A 1-page agenda for your team’s sprint, with space for notes, action steps, and reflection. Print it and keep it where your team meets.</p></div><a class="btn" href="./tools/sprint-agenda.pdf" target="_blank" rel="noopener">Download the SPRINT agenda</a></div>
      <p class="privacy reading">In this course, practice with fictional initials and details. On paper at school, use scholar initials only, and keep real records in your school’s approved systems.</p>
      <div class="row" style="margin:10px 0 28px"><span id="savestatus" class="status"><span class="dot" aria-hidden="true"></span><span>Edits save to your account</span></span></div>
      ${d.tools.slice().sort((a, b) => { const o = t => { const k = (t.sourceItem || '').split(':')[0]; const L = CONFIG.course.lessons.findIndex(x => x.key === k); return L >= 0 ? L : 100 + CONFIG.course.labs.findIndex(x => x.key === k); }; return o(a) - o(b); }).map((t, ti) => { const [itemKey, blockId] = (t.sourceItem || ':').split(':'); const started = t.fields.some(f => (t.values[f.id] || '').trim()); return `<details class="toolcard" id="tool-${esc(t.id)}" data-print="filled">
        <summary><span class="tc-num">${ti + 1}</span><span class="tc-text"><b>${esc(t.title)}</b><span>${esc(t.purpose)}</span></span>${started ? '<span class="pill done">Started</span>' : '<span class="pill">Not started</span>'}</summary>
        <p class="tc-from">${itemKey.startsWith('lab') ? 'From Scenario ' + esc((CONFIG.course.labs.find(x => x.key === itemKey) || {}).letter || '') : 'From Lesson ' + esc(String((CONFIG.course.lessons.find(x => x.key === itemKey) || {}).number || ''))}. ${esc(((itemKey.startsWith('lab') ? CONFIG.course.labs : CONFIG.course.lessons).find(x => x.key === itemKey) || {}).title || '')}</p>
        <div class="print-only tp-head"><p class="tp-brand"><span class="tp-logo"></span>Intentional Education<span class="tp-course">Paraprofessional Practice</span></p><h2 class="tp-title">${esc(t.title)}</h2><p class="tp-meta">${['bip-checklist', 'prompt-log', 'observation', 'communication-checklist'].includes(t.id) ? '<span>Scholar initials ________</span><span>Date ________</span><span>Completed by ______________</span>' : '<span>Date ________</span><span>Teacher ______________</span><span>Paraprofessional ______________</span>'}</p></div>
        ${t.why ? `<div class="tc-why"><p class="gc-label">Why this tool matters</p><p>${esc(t.why)}</p>${t.steps ? `<p class="gc-label" style="margin-top:12px">How to use this tool</p><ol class="tc-steps">${t.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}</div>` : ''}
        ${t.fields.map(f => `<div class="field"><label for="tl-${esc(t.id)}-${esc(f.id)}">${esc(f.label)}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</label><textarea id="tl-${esc(t.id)}-${esc(f.id)}" rows="2" data-item="${esc(itemKey)}" data-save="${esc(blockId)}.${esc(f.id)}">${esc(t.values[f.id] || '')}</textarea><div class="print-only print-lines"></div></div>`).join('')}
        <div class="row no-print"><a class="btn secondary sm" href="./tools/${esc(t.id)}.pdf" target="_blank" rel="noopener">Open the blank PDF</a><button class="btn quiet sm" data-printfilled="${esc(t.id)}">Print with my answers</button><a class="btn quiet sm" href="#/${itemKey.startsWith('lab') ? 'lab' : 'lesson'}/${esc(itemKey)}">Open its ${itemKey.startsWith('lab') ? 'scenario' : 'lesson'}</a></div>
      </details>`; }).join('')}</section>`;
    app.querySelectorAll('textarea[data-save]').forEach(ta => { ta.addEventListener('input', () => saver.schedule(ta.dataset.item, ta.dataset.save, ta.value)); ta.addEventListener('blur', () => saver.flush()); });
    const printOne = (id, blank) => {
      const card = document.getElementById(`tool-${id}`); card.open = true;
      const style = document.createElement('style'); style.id = 'printstyle';
      style.textContent = `@media print { .toolcard:not(#tool-${id}) , .lede, .privacy, h1, .eyebrow { display:none !important } ${blank ? `#tool-${id} textarea{display:none !important} #tool-${id} .print-lines{display:block !important;height:60px}` : `#tool-${id} .print-lines{display:none !important}`} }`;
      document.head.appendChild(style); card.setAttribute('data-print', blank ? 'blank' : 'filled');
      window.print(); setTimeout(() => style.remove(), 1000);
    };
    const wb = document.getElementById('getworkbook');
    if (wb) wb.onclick = async () => {
      wb.disabled = true; const label = wb.textContent; wb.textContent = 'Preparing your copy…';
      try {
        if (!(await ensureFresh())) throw new Error('sign_in');
        const r = await fetch(`${BASE}/api/workbook`, { headers: { authorization: `Bearer ${session.access_token}` } });
        if (!r.ok) throw new Error(String(r.status));
        const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'Paraprofessional_Practice_Course_Workbook.pdf';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        wb.textContent = 'Downloaded. Download again';
      } catch (_) { wb.textContent = label; { const n = document.createElement('p'); n.className = 'notice err'; n.textContent = 'The workbook did not download. Check your connection and try again, or email info@intentionaleducation.us.'; wb.insertAdjacentElement('afterend', n); } }
      wb.disabled = false;
    };
    app.querySelectorAll('[data-printfilled]').forEach(b => b.onclick = () => printOne(b.dataset.printfilled, false));
    app.querySelectorAll('[data-printblank]').forEach(b => b.onclick = () => printOne(b.dataset.printblank, true));
  }

  // ---------- assessment ----------
  async function assessmentPage() {
    await loadMe(true); if (!me) { app.innerHTML = view.signin(); wire.signin(); return; } if (!me.entitled) { app.innerHTML = view.noAccess(); wire.noAccess(); return; }
    const st = await api('assessment/status');
    const titles = {}; [...CONFIG.course.lessons, ...CONFIG.course.labs].forEach(x => titles[x.key] = x.title);
    if (st.passed || me.completion) { return completionView(st); }
    if (st.missing.length) {
      app.innerHTML = `<section class="reading center fade" style="max-width:700px"><p class="eyebrow">Knowledge check</p><h1>Finish the lessons and scenarios first</h1><p>The knowledge check opens when all 11 lessons and 6 scenarios are complete. Still open:</p><ul class="bullets">${st.missing.map(k => `<li><a href="#/${k.startsWith('lab') ? 'lab' : 'lesson'}/${esc(k)}">${esc(titles[k] || k)}</a></li>`).join('')}</ul><p><a class="btn" href="#/home">Back to course home</a></p></section>`;
      return;
    }
    const prior = st.attempts.filter(a => a.submitted_at);
    const cname = (me.profile?.display_name || me.enrollment?.name || '').trim(); let cschool = '', cplace = ''; try { const rr = (await api('responses/lesson-11')).responses || {}; cschool = (rr.certificate_school || me.enrollment?.school || '').trim(); cplace = (rr.placement || '').trim(); } catch (_) { /* first visit */ }
    app.innerHTML = `<section class="reading center fade" style="max-width:720px"><p class="eyebrow">Knowledge check</p><h1>Your knowledge check</h1>
      <p>${st.total} questions, each built on a classroom situation from the lessons and scenarios. You pass with <strong>${st.passMark} of ${st.total}</strong>. Your score prints on your certificate, so review your workbook first and take your time. There is no timer.</p>
      <p>If you do not pass, you see your score and the lessons to revisit, and you can try again with a reshuffled set. The correct answers and explanations appear after you pass, or after your 3rd attempt.</p>
      ${prior.length ? `<div class="notice"><strong>Previous attempts:</strong> ${prior.map(a => `Attempt ${a.attempt_no}: ${a.score} of ${a.total}`).join(', ')}</div>` : ''}
      <form id="certinfo" class="surface stack" style="text-align:left;margin-top:20px"><h2 style="margin:0">Your certificate details</h2><p class="muted" style="margin:0">Please write these the way you want them printed on your certificate.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px"><div class="field"><label for="cfn">First name</label><input id="cfn" type="text" maxlength="40" value="${esc(cname.split(/\s+/)[0] || '')}" autocomplete="given-name" required></div><div class="field"><label for="cln">Last name</label><input id="cln" type="text" maxlength="40" value="${esc(cname.split(/\s+/).slice(1).join(' '))}" autocomplete="family-name" required></div></div>
      <div class="field"><label for="csch">School</label><input id="csch" type="text" maxlength="80" value="${esc(cschool)}" autocomplete="organization" required><span class="hint">The school where you work. If you are not at a school yet, write your district or "Independent learner".</span></div>
      <div class="field"><label for="cpl">Grade level or placement</label><input id="cpl" type="text" maxlength="80" value="${esc(cplace)}" required><span class="hint">For example: Grade 2, K to 2 self-contained, resource room, or 1:1 support. Not placed yet? Write "Not placed yet".</span></div>
      <p class="notice err" id="cerr" hidden></p>
      <p style="margin:0"><button class="btn" id="start" type="submit">${st.open ? 'Continue the knowledge check' : prior.length ? 'Start a new attempt' : 'Start the knowledge check'}</button></p></form></section>`;
    document.getElementById('certinfo').onsubmit = async ev => {
      ev.preventDefault(); const one = id => document.getElementById(id).value.trim().replace(/\s+/g, ' '); const fn = one('cfn'), ln = one('cln'), sch = one('csch'), pl = one('cpl'); const cerr = document.getElementById('cerr');
      if (!fn || !ln || !sch || !pl) { cerr.textContent = 'Enter your first name, last name, school, and grade level or placement.'; cerr.hidden = false; return; }
      cerr.hidden = true;
      try { if (`${fn} ${ln}` !== cname) await api('profile', { method: 'POST', body: { display_name: `${fn} ${ln}` } }); if (sch !== cschool || pl !== cplace) await api('responses', { method: 'POST', body: { item: 'lesson-11', fields: { certificate_school: sch, placement: pl } } }); }
      catch (x) { cerr.textContent = 'We could not save your certificate details. Check your connection and try again.'; cerr.hidden = false; return; }
      const a = await api('assessment/start', { method: 'POST' });
      app.innerHTML = `<section class="fade"><p class="eyebrow">Knowledge check: attempt ${a.attempt_no}</p><h1>Choose the strongest response for each scenario</h1><p class="muted">${a.total} questions. Pass mark ${a.passMark}. Your answers are not saved until you submit.</p>
        <form id="aform" class="reading">${a.items.map(q => `<fieldset class="q" data-q="${esc(q.id)}"><legend><span class="qn">${q.n}.</span> <span class="maps">${esc(q.maps)}</span><br>${esc(q.stem)}</legend><div class="options">${q.options.map((o, i) => `<label class="opt" style="cursor:pointer"><input type="radio" name="${esc(q.id)}" value="${esc(o.id)}" style="width:20px;height:20px;margin-top:3px;accent-color:var(--espresso)"><span>${esc(o.text)}</span></label>`).join('')}</div></fieldset>`).join('')}
        <label class="attest"><input type="checkbox" id="attest" required> <span>I, ${esc(`${fn} ${ln}`)}, confirm that these answers are my own work.</span></label>
        <p id="aerr" class="notice warn" hidden></p>
        <div class="row" style="margin-top:24px"><button class="btn" type="submit">Submit my answers</button></div></form></section>`;
      const f = document.getElementById('aform');
      f.onsubmit = async e => {
        e.preventDefault();
        const answers = {}; a.items.forEach(q => { const v = f.querySelector(`input[name="${q.id}"]:checked`); if (v) answers[q.id] = v.value; });
        const missing = a.items.filter(q => !answers[q.id]);
        if (missing.length) { const err = document.getElementById('aerr'); err.textContent = `${missing.length} question${missing.length > 1 ? 's are' : ' is'} unanswered (first: question ${missing[0].n}).`; err.hidden = false; f.querySelector(`[data-q="${missing[0].id}"]`).scrollIntoView({ behavior: 'smooth' }); return; }
        if (!document.getElementById('attest').checked) { const err = document.getElementById('aerr'); err.textContent = 'Check the box to confirm these answers are your own work.'; err.hidden = false; return; }
        f.querySelector('button[type=submit]').disabled = true;
        const r = await api('assessment/submit', { method: 'POST', body: { attempt_id: a.attempt_id, answers } });
        const byId = {}; a.items.forEach(q => byId[q.id] = q); const showAnswers = r.passed || r.showAnswers === true || (r.showAnswers === undefined && a.attempt_no >= 3);
        app.innerHTML = `<section class="fade"><p class="eyebrow">Knowledge check: results</p><h1>${r.passed ? 'You passed the knowledge check' : 'Not yet. Review and try again'}</h1>
          <p class="score">${r.score} <span style="font-size:1.4rem;color:var(--ink-2)">of ${r.total}</span></p><p class="muted">Pass mark ${r.passMark}.</p>
          ${r.passed ? `<div class="notice ok">All 11 lessons, 6 scenarios, and the knowledge check are complete. ${r.needsName ? 'Add the name for your certificate on the next screen.' : 'Your Intentional Paraprofessional certificate is ready.'}</div><p style="margin-top:18px"><a class="btn" href="#/certificate">Continue to your certificate</a></p>` : `<div class="notice warn">${showAnswers ? 'Read each explanation below, revisit the lessons listed, and try again when you are ready.' : `You are close. Revisit the lessons below, then try again with a reshuffled set. The correct answers appear after you pass, or after your 3rd attempt. This was attempt ${a.attempt_no}.`}</div><p style="margin-top:18px"><a class="btn secondary" href="#/assessment">Back to the knowledge check</a></p>`}
          ${showAnswers ? `<h2>Review</h2><div class="reading">${r.review.map(x => { const q = byId[x.id]; const opt = id => (q.options.find(o => o.id === id) || {}).text || ''; return `<div class="q"><p style="margin:0 0 8px"><span class="qn">${x.n}.</span> <span class="maps">${esc(x.maps)}</span><br>${esc(q.stem)}</p><div class="feedback ${x.correct ? 'ok' : 'no'}"><div class="fb-label">${x.correct ? 'Correct' : 'Not correct'}</div><p><strong>You chose:</strong> ${esc(opt(x.chosen))}</p><p style="margin-top:6px">${esc(x.explain || '')}</p>${x.correct ? '' : `<p style="margin-top:10px"><strong>Strongest response:</strong> ${esc(opt(x.key))}</p><p style="margin-top:6px">${esc(x.keyExplain)}</p>`}</div></div>`; }).join('')}</div>` : `<h2>Lessons to revisit</h2><ul class="bullets">${Object.entries(r.review.filter(x => !x.correct).reduce((m, x) => { m[x.maps] = (m[x.maps] || 0) + 1; return m; }, {})).map(([k, v]) => `<li><strong>${esc(k)}</strong>, ${v} question${v > 1 ? 's' : ''} to review</li>`).join('')}</ul>`}</section>`;
      };
    };
  }

  // About you: name, school, and grade level or placement. Asked once on course home, prefilled from the school's enrollment.
  async function aboutMe() {
    let r = {}; try { r = (await api('responses/lesson-11')).responses || {}; } catch (_) { return; }
    const enr = me.enrollment || {};
    const name = (me.profile?.display_name || enr.name || '').trim(), school = (r.certificate_school || enr.school || '').trim(), place = (r.placement || '').trim();
    if ((me.profile?.display_name || '').trim() && (r.certificate_school || '').trim() && place) return;
    const lede = document.querySelector('.dash .lede'); if (!lede) return;
    const box = document.createElement('section'); box.className = 'surface stack'; box.id = 'aboutme'; box.style.margin = '18px 0';
    box.innerHTML = `<h2 style="margin:0">About you</h2><p class="muted" style="margin:0">Your name and school print on your certificate. Your grade level or placement helps your school support you, and it shows on their roster. Your written answers stay private.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px"><div class="field"><label for="am-fn">First name</label><input id="am-fn" type="text" maxlength="40" autocomplete="given-name" value="${esc(name.split(/\s+/)[0] || '')}"></div><div class="field"><label for="am-ln">Last name</label><input id="am-ln" type="text" maxlength="40" autocomplete="family-name" value="${esc(name.split(/\s+/).slice(1).join(' '))}"></div></div>
      <div class="field"><label for="am-sch">School</label><input id="am-sch" type="text" maxlength="80" autocomplete="organization" value="${esc(school)}"><span class="hint">If you are not at a school yet, write your district or "Independent learner".</span></div>
      <div class="field"><label for="am-pl">Grade level or placement</label><input id="am-pl" type="text" maxlength="80" value="${esc(place)}"><span class="hint">For example: Grade 2, Kindergarten inclusion, K to 2 self-contained, resource room, or 1:1 support. Not placed yet? Write "Not placed yet".</span></div>
      <p class="notice err" id="am-err" hidden></p><p style="margin:0"><button class="btn" type="button" id="am-save">Save my details</button></p>`;
    lede.after(box);
    document.getElementById('am-save').onclick = async () => {
      const v = id => document.getElementById(id).value.trim().replace(/\s+/g, ' '); const fn = v('am-fn'), ln = v('am-ln'), sch = v('am-sch'), pl = v('am-pl'); const err = document.getElementById('am-err');
      if (!fn || !ln || !sch || !pl) { err.textContent = 'Fill in all 4 boxes.'; err.hidden = false; return; }
      try {
        if (`${fn} ${ln}` !== (me.profile?.display_name || '')) { await api('profile', { method: 'POST', body: { display_name: `${fn} ${ln}` } }); me.profile = { ...(me.profile || {}), display_name: `${fn} ${ln}` }; }
        await api('responses', { method: 'POST', body: { item: 'lesson-11', fields: { certificate_school: sch, placement: pl } } });
        box.innerHTML = `<p style="margin:0"><strong>Saved.</strong> You can change these before your knowledge check.</p>`;
        const h1 = document.querySelector('.dash h1'); if (h1) h1.textContent = `Welcome, ${fn}`;
      } catch (_) { err.textContent = 'We could not save. Check your connection and try again.'; err.hidden = false; }
    };
  }

  async function completionView(st) {
    const name = me.profile?.display_name || '';
    let school = ''; try { school = ((await api('responses/lesson-11')).responses?.certificate_school || '').trim(); } catch (_) { /* none saved */ }
    app.innerHTML = `<section class="reading center fade" style="max-width:720px"><p class="eyebrow">Course completion</p><h1>You completed Paraprofessional Practice</h1>
      <p>11 lessons, 6 practice scenarios, and the knowledge check (best score ${Math.max(...st.attempts.filter(a => a.score != null).map(a => a.score), 0)} of ${st.total}). You now have a set of routines. The 5 questions, Before I Prompt, the adult disagreement routine, the family referral scripts, your professionalism routine, and a factual handoff note.</p>
      <h2>Next steps</h2><ul class="bullets"><li>Open <a href="#/tools">My tools</a> and print your Personal implementation plan and the tools you will use first.</li><li>Share your goal and sprint script with the teacher this week.</li><li>Put the review date on your calendar.</li></ul>
      <h2>Certificate of course completion</h2>
      <form id="nameform" class="surface stack"><p><strong>Your name as it should appear on the certificate</strong></p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px"><div class="field"><label for="fn">First name</label><input id="fn" type="text" maxlength="40" value="${esc(name.trim().split(/\s+/)[0] || '')}" autocomplete="given-name" required></div><div class="field"><label for="ln">Last name</label><input id="ln" type="text" maxlength="40" value="${esc(name.trim().split(/\s+/).slice(1).join(' '))}" autocomplete="family-name" required></div></div><div class="field"><label for="sch">School</label><input id="sch" type="text" maxlength="80" value="${esc(school)}" autocomplete="organization" required></div><span class="hint">Please write your name and school the way you want them printed on your certificate.</span>
      <div class="row"><button class="btn" type="submit">${me.completion ? 'Open printable certificate' : 'Save name and issue certificate'}</button>${me.completion ? `<span class="muted small">Certificate ${esc(me.completion.certificate_id)}, issued ${new Date(me.completion.completed_at).toLocaleDateString()}</span>` : ''}</div><p id="nerr" class="notice err" hidden></p></form>
      <p class="small muted" style="margin-top:18px">The certificate confirms completion of this non-accredited, self-paced course. It is not a license, state certification, or continuing education credit. Anyone can confirm a certificate code at this course’s verification page.</p>
      <p><a class="btn quiet" href="#/home">Back to course home</a></p></section>`;
    document.getElementById('nameform').onsubmit = async e => {
      e.preventDefault(); const fn = document.getElementById('fn').value.trim().replace(/\s+/g, ' '), ln = document.getElementById('ln').value.trim().replace(/\s+/g, ' '); const dn = `${fn} ${ln}`.trim(); const err = document.getElementById('nerr');
      const sch = document.getElementById('sch').value.trim().replace(/\s+/g, ' ');
      if (!fn || !ln || !sch) { err.textContent = 'Enter your first name, last name, and school for your certificate.'; err.hidden = false; return; }
      err.hidden = true;
      try {
        if (dn !== name) await api('profile', { method: 'POST', body: { display_name: dn } });
        if (sch !== school) await api('responses', { method: 'POST', body: { item: 'lesson-11', fields: { certificate_school: sch } } });
        if (!me.completion || dn !== name) { /* server issues or re-reads record */ }
        const hdr = { authorization: `Bearer ${session.access_token}` };
        const r0 = await fetch(`${BASE}/api/certificate`, { headers: hdr });
        if (!r0.ok) { const d = await r0.json().catch(() => ({})); throw new Error(d.error === 'name_required' ? 'Save your name first.' : `Could not issue the certificate (${d.error || r0.status}).`); }
        let html = '', sentTo = '', pdfUrl = '';
        try { // the Intentional Paraprofessional certificate, emailed 1 time when first issued
          const rc = await fetch(BASE.replace(/\/course$/, '/certificate-mail') + '?pdf=1', { method: 'POST', headers: hdr });
          if (rc.ok) { const d = await rc.json(); html = d.html || ''; if (d.emailed) sentTo = d.to; if (d.pdf) pdfUrl = URL.createObjectURL(new Blob([Uint8Array.from(atob(d.pdf), c => c.charCodeAt(0))], { type: 'application/pdf' })); }
        } catch (_) { /* fall back below */ }
        if (!html) { const r = await fetch(`${BASE}/api/certificate?format=html`, { headers: hdr }); if (!r.ok) throw new Error(`Could not open the certificate (${r.status}).`); html = await r.text(); }
        const blob = new Blob([html], { type: 'text/html' }); const url = URL.createObjectURL(blob);
        const w = window.open(url, '_blank'); if (!w) { location.href = url; }
        me = null; await loadMe(true);
        if (sentTo || pdfUrl) { const ok = document.createElement('p'); ok.className = 'notice ok'; ok.textContent = `Your certificate is open in a new tab${sentTo ? `, and a PDF copy is in your email at ${sentTo}` : ''}. Print it, then sign and date it. `;
          if (pdfUrl) { const a = document.createElement('a'); a.href = pdfUrl; a.download = 'Intentional_Paraprofessional_Certificate.pdf'; a.textContent = 'Download the PDF'; ok.appendChild(a); }
          const f = document.getElementById('nameform'); const old = document.getElementById('certok'); if (old) old.remove(); ok.id = 'certok'; if (f) f.after(ok); }
      } catch (ex) { err.textContent = ex.message; err.hidden = false; }
    };
  }
  async function certificatePage() { await loadMe(true); if (!me) { app.innerHTML = view.signin(); wire.signin(); return; } if (!me.entitled) { app.innerHTML = view.noAccess(); wire.noAccess(); return; } const st = await api('assessment/status'); if (!st.passed && !me.completion) { go('#/assessment'); return; } completionView(st); }

  // ---------- boot ----------
  (async () => {
    try {
      const r = await fetch(`${BASE}/api/public/config`); CONFIG = await r.json();
      if (session) { try { await loadMe(); } catch (e) { if (e.status === 401) setSession(null); } }
      render();
    } catch (e) { app.innerHTML = `<p class="notice err">The course could not load (${esc(e.message)}). Check your connection and reload.</p>`; }
  })();
})();
