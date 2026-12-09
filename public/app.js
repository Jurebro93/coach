import {
  $, $$, h, esc, api, toast, modal, guard, slotPicker, waLink,
  toMs, addDays, addMinutes, weekday, weekStart, minutesOf, hhmm,
  DAYS, DAYS_SHORT, dmy, fmtSlot, fmtLong, money, pct, STATUS, statusChip, hue,
} from './common.js';
import { mountGuide, track, renderLearn, guideProgress, refreshGuide } from './guide.js';

// Trener ulazi preko tajnog linka /trener/<token>; token se pamti u pregledniku.
const linkToken = location.pathname.match(/^\/trener\/([\w-]+)$/)?.[1];
if (linkToken) localStorage.setItem('coachToken', linkToken);
const S = {
  token: linkToken || localStorage.getItem('coachToken'),
  tab: localStorage.getItem('coachTab') || 'schedule',
  week: null,
  data: null,
  stats: null,
};
const call = (path, opts = {}) => api(path, { ...opts, token: S.token }).catch((e) => {
  if (e.status === 401) { localStorage.removeItem('coachToken'); S.token = null; renderLogin(); }
  throw e;
});

const client = (id) => S.data.clients.find((c) => c.id === id) || { name: '?', id: 'x' };
const origin = location.origin;
const clientLink = (c) => `${origin}/c/${c.token}`;
const feedLink = (c) => `${origin}/cal/c/${c.token}.ics`;

// ---------------- prijava ----------------
function renderLogin() {
  $('#app').innerHTML = `<div class="login">
    <div class="logo" style="font-size:28px;margin-bottom:6px">Coach<span>.</span></div>
    <p class="muted">Otvori svoj osobni trenerski link.<br>Ako si ga izgubio, uđi PIN-om:</p>
    <form class="card" id="loginForm">
      <label>PIN trenera<input name="pin" type="password" inputmode="numeric" autocomplete="current-password" autofocus required></label>
      <button class="primary" style="width:100%;justify-content:center">Prijava</button>
    </form></div>`;
  $('#loginForm').onsubmit = guard(async (e) => {
    e.preventDefault();
    const { token } = await api('/api/login', { method: 'POST', body: { pin: e.target.pin.value } });
    S.token = token; localStorage.setItem('coachToken', token);
    history.replaceState(null, '', `/trener/${token}`);
    boot();
  });
}

// ---------------- okvir ----------------
const TABS = [
  ['learn', '🎓 Nauči koristiti aplikaciju'], ['schedule', 'Raspored'], ['requests', 'Zahtjevi'], ['clients', 'Klijenti'], ['money', 'Zarada i ciljevi'], ['settings', 'Postavke'],
];

async function load() {
  S.data = await call('/api/db');
  if (!S.week) S.week = weekStart(S.data.now);
}

async function boot() {
  try { await load(); } catch { return; }
  // vodič nije obavezan: aplikacija se otvara na zadnjoj kartici (prvi put na rasporedu),
  // a vodič je mali panel u kutu koji se može smanjiti ili sakriti
  renderShell();
  render();
}

function renderShell() {
  $('#app').innerHTML = `
    <div class="topbar"><div class="inner">
      <div class="logo">Coach<span>.</span></div>
      <nav class="tabs">${TABS.map(([k, l]) => `<button data-tab="${k}">${l}<span class="badge hidden" data-badge="${k}"></span></button>`).join('')}</nav>
      <div class="spacer"></div>
      <button class="small" id="fbBtn" title="Predloži što dodati u aplikaciju">💡 Prijedlog</button>
      <button class="icon" id="bell" title="Obavijesti">🔔<span class="badge hidden" id="bellCount"></span></button>

    </div></div>
    <main id="view"></main>`;
  $$('nav.tabs button').forEach((b) => { b.onclick = () => { S.tab = b.dataset.tab; localStorage.setItem('coachTab', S.tab); render(); }; });
  $('#bell').onclick = showNotifications;
  $('#fbBtn').onclick = feedbackModal;
  const goTab = (t) => { S.tab = t; localStorage.setItem('coachTab', t); render(); };
  mountGuide({
    where: 'trainer', goTab, currentTab: () => S.tab,
    onLearnAction: (a) => (a === 'feedback' ? feedbackModal() : goTab(a)),
    onProgress: () => { if (S.tab === 'learn') render(); else updateLearnLabel(); },
  });
}

async function refresh() { await load(); render(); }

function updateLearnLabel() {
  const { done, total } = guideProgress();
  const b = $('[data-tab="learn"]');
  if (b) b.firstChild.textContent = done === total ? '🎓 Vodič' : `🎓 Nauči koristiti aplikaciju (${done}/${total})`;
}

function render() {
  $$('nav.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  updateLearnLabel();
  refreshGuide();
  const pending = S.data.requests.filter((r) => r.status === 'pending' && r.type !== 'proposal').length;
  const rb = $('[data-badge="requests"]'); rb.textContent = pending; rb.classList.toggle('hidden', !pending);
  const unread = S.data.notifications.filter((n) => !n.read).length;
  $('#bellCount').textContent = unread; $('#bellCount').classList.toggle('hidden', !unread);
  ({ learn: () => renderLearn($('#view')), schedule: renderSchedule, requests: renderRequests, clients: renderClients, money: renderMoney, settings: renderSettings }[S.tab])();
}

// ---------------- prijedlozi ----------------
const IDEAS = [
  'Bilježenje koji dio tijela je klijent radio na treningu (noge, leđa, prsa…)',
  'Popis vježbi koje je klijent radio na treningu',
  'Upis težina tijekom treninga, da aplikacija zapamti napredak',
  'Bilješke o problemima s mobilnošću i ozljedama klijenta',
];

async function feedbackModal() {
  const m = modal('💡 Što bi trebalo dodati?', `
    <p class="muted small">Napiši što ti fali ili što bi ti olakšalo posao. Prijedlozi idu izravno onome tko razvija aplikaciju.</p>
    <p class="small"><b>Primjeri ideja</b> <span class="muted">(ovo još ne postoji u aplikaciji – klikni da dodaš u prijedlog):</span></p>
    <div class="row" id="ideas" style="margin-bottom:10px">${IDEAS.map((i) => `<button type="button" class="small idea">+ ${esc(i)}</button>`).join('')}</div>
    <form id="fb"><textarea name="text" rows="5" placeholder="npr. Htio bih nakon treninga upisati koje vježbe smo radili i s kojim težinama…" required></textarea>
    <div class="actions"><button class="primary">Pošalji prijedlog</button></div></form>
    <div id="prev"></div>`, { wide: true });
  const ta = $('textarea', m.el);
  $$('.idea', m.el).forEach((b) => { b.onclick = () => { ta.value = (ta.value ? ta.value.trimEnd() + '\n' : '') + '• ' + b.textContent.replace(/^\+ /, ''); ta.focus(); }; });
  $('#fb', m.el).onsubmit = guard(async (e) => {
    e.preventDefault();
    await call('/api/feedback', { method: 'POST', body: { text: ta.value } });
    track('feedback');
    m.close(); toast('Hvala! Prijedlog je spremljen 💡');
  });
  const prev = await call('/api/feedback').catch(() => []);
  if (prev.length) $('#prev', m.el).innerHTML = `<h3 style="margin:18px 0 6px">Tvoji dosadašnji prijedlozi</h3><ul class="feed">${prev.map((f) => `<li style="white-space:pre-wrap">${esc(f.text)}<time>${fmtSlot(f.createdAt)}</time></li>`).join('')}</ul>`;
}

function showNotifications() {
  track('bell');
  const list = S.data.notifications;
  modal('Obavijesti', list.length ? `<ul class="feed">${list.map((n) => `<li class="${n.read ? '' : 'unread'}">${esc(n.text)}<time>${fmtSlot(n.createdAt)}</time></li>`).join('')}</ul>` : '<p class="muted">Nema obavijesti.</p>');
  call('/api/notifications/read', { method: 'POST' }).then(refresh).catch(() => {});
}

// ---------------- raspored ----------------
function weekSessions() {
  const a = toMs(S.week), b = toMs(addDays(S.week, 7));
  return S.data.sessions.filter((s) => toMs(s.start) >= a && toMs(s.start) < b);
}
const occupying = (s) => ['draft', 'scheduled', 'completed', 'no_show'].includes(s.status);

function renderSchedule() {
  const st = S.data.settings;
  const list = weekSessions();
  const drafts = list.filter((s) => s.status === 'draft');
  const active = list.filter(occupying);
  const published = (S.data.publishedWeeks || []).includes(S.week);
  const revenue = active.reduce((a, s) => a + s.price, 0) + list.filter((s) => s.status === 'late_cancelled').reduce((a, s) => a + s.price * st.lateCancelChargePct / 100, 0);
  const pendingBySession = new Set(S.data.requests.filter((r) => r.status === 'pending' && r.sessionId).map((r) => r.sessionId));
  const today = S.data.now.slice(0, 10);
  const pastUnmarked = S.data.sessions.filter((s) => s.status === 'scheduled' && toMs(s.start) + s.duration * 6e4 <= toMs(S.data.now)).length;

  // raspon sati
  let minH = 24, maxH = 0;
  for (const ranges of Object.values(st.workingHours)) for (const [a, b] of ranges) { minH = Math.min(minH, Math.floor(minutesOf(a) / 60)); maxH = Math.max(maxH, Math.ceil(minutesOf(b) / 60)); }
  for (const s of list) { const m = minutesOf(s.start.slice(11)); minH = Math.min(minH, Math.floor(m / 60)); maxH = Math.max(maxH, Math.ceil((m + s.duration) / 60)); }
  if (minH >= maxH) { minH = 7; maxH = 21; }
  const HOUR = 52;
  const y = (min) => ((min - minH * 60) / 60) * HOUR;

  let capacity = 0, freeCount = 0;
  const cols = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(S.week, i);
    const wd = i + 1;
    const blocked = (st.blockedDates || []).includes(date);
    const ranges = blocked ? [] : (st.workingHours[wd] || []);
    const dayS = list.filter((s) => s.start.startsWith(date));
    let inner = '';
    for (let hr = minH; hr < maxH; hr++) inner += '<div class="hr"></div>';
    if (!ranges.length) inner += '<div class="off"></div>';
    for (const [a, b] of ranges) {
      inner += `<div class="work" style="top:${y(minutesOf(a))}px;height:${y(minutesOf(b)) - y(minutesOf(a))}px"></div>`;
      for (let m = minutesOf(a); m + st.defaultDuration <= minutesOf(b); m += st.slotStep) {
        capacity++;
        const start = `${date}T${hhmm(m)}`;
        const busy = dayS.some((s) => occupying(s) && toMs(s.start) < toMs(start) + st.defaultDuration * 6e4 && toMs(start) < toMs(s.start) + s.duration * 6e4);
        if (busy) continue;
        if (toMs(start) > toMs(S.data.now)) freeCount++;
        inner += `<div class="free" data-start="${start}" style="top:${y(m) + 2}px;height:${(st.defaultDuration / 60) * HOUR - 4}px">+ ${hhmm(m)}</div>`;
      }
    }
    for (const s of dayS) {
      const c = client(s.clientId);
      const m = minutesOf(s.start.slice(11));
      inner += `<div class="ev ${s.status} ${pendingBySession.has(s.id) ? 'has-req' : ''}" data-id="${s.id}" style="--h:${hue(c.id)};top:${y(m) + 1}px;height:${(s.duration / 60) * HOUR - 2}px" title="${esc(c.name)} · ${STATUS[s.status][0]}">
        <b>${esc(c.name)}</b><span class="tag">${s.start.slice(11)}${s.source === 'extra' ? ' · dodatni' : ''}${s.status === 'draft' ? ' · nacrt' : ''}${pendingBySession.has(s.id) ? ' · zahtjev' : ''}</span></div>`;
    }
    if (date === today) {
      const nm = minutesOf(S.data.now.slice(11));
      if (nm >= minH * 60 && nm <= maxH * 60) inner += `<div class="now" style="top:${y(nm)}px"></div>`;
    }
    const cnt = dayS.filter(occupying).length;
    cols.push({ date, wd, inner, cnt, blocked });
  }

  const weekEnd = addDays(S.week, 6);
  $('#view').innerHTML = `
    <div class="toolbar">
      <button id="prev" aria-label="Prethodni tjedan">‹</button>
      <div class="week-title">${dmy(S.week)} – ${dmy(weekEnd)}${weekEnd.slice(0, 4)}.</div>
      <button id="next" aria-label="Sljedeći tjedan">›</button>
      <button id="today" class="ghost">Danas</button>
      ${published ? '<span class="chip st-completed">Objavljen</span>' : '<span class="chip st-draft">Nije objavljen</span>'}
      <div class="spacer"></div>
      <button id="gen" title="Napravi nacrte iz stalnih termina svih klijenata">⟳ Iz stalnih termina</button>
      <button id="copy" title="Kopiraj termine prošlog tjedna kao nacrte">⧉ Kopiraj prošli tjedan</button>
      <button id="pub" class="primary" ${drafts.length ? '' : 'disabled'}>Objavi tjedan${drafts.length ? ` (${drafts.length})` : ''}</button>
    </div>
    ${pastUnmarked ? `<div class="okbox row"><span>${pastUnmarked} prošlih termina još nije označeno kao odrađeno.</span><div class="spacer"></div><button id="complete" class="small">Označi sve kao odrađene</button></div>` : ''}
    <div class="kpis">
      <div class="kpi"><div class="l">Treninga</div><div class="v">${active.length}<span class="muted small"> / cilj ${st.goals.weeklySessions}</span></div></div>
      <div class="kpi"><div class="l">Popunjenost</div><div class="v">${capacity ? pct(active.length / capacity) : '–'}</div></div>
      <div class="kpi"><div class="l">Zarada (plan)</div><div class="v">${money(revenue)}</div></div>
      <div class="kpi"><div class="l">Slobodnih termina</div><div class="v">${freeCount}</div></div>
      <div class="kpi"><div class="l">Otkazano</div><div class="v">${list.filter((s) => s.status.includes('cancelled')).length}</div></div>
    </div>
    <div class="cal">
      <div class="cal-head"></div>
      ${cols.map((c) => `<div class="cal-head ${c.date === today ? 'today' : ''}">${DAYS_SHORT[c.wd]} ${dmy(c.date)}<span class="cnt">${c.blocked ? 'neradni dan' : `${c.cnt} tren.`}</span></div>`).join('')}
      <div class="cal-times">${Array.from({ length: maxH - minH }, (_, i) => `<div>${minH + i}:00</div>`).join('')}</div>
      ${cols.map((c) => `<div class="cal-col" data-date="${c.date}">${c.inner}</div>`).join('')}
    </div>
    <p class="muted small">Klikni prazan termin za dodavanje treninga, ili postojeći trening za promjenu/otkazivanje/prijedlog novog termina. Isprekidani rub = nacrt (klijent ga još ne vidi).</p>`;

  $('#prev').onclick = () => { S.week = addDays(S.week, -7); render(); };
  $('#next').onclick = () => { S.week = addDays(S.week, 7); track('nextWeek'); render(); };
  $('#today').onclick = () => { S.week = weekStart(S.data.now); render(); };
  $('#gen').onclick = guard(async () => {
    const r = await call('/api/week/generate', { method: 'POST', body: { week: S.week } });
    await refresh();
    const real = r.skipped.filter((x) => x.reason !== 'već postoji');
    toast(`Dodano ${r.created} nacrta`);
    track('generate');
    if (real.length) modal('Preskočeni termini', `<ul>${real.map((x) => `<li><b>${esc(x.client)}</b> ${fmtSlot(x.start)} – ${esc(x.reason)}</li>`).join('')}</ul>`);
  });
  $('#copy').onclick = guard(async () => {
    const r = await call('/api/week/copy', { method: 'POST', body: { week: S.week } });
    await refresh();
    toast(`Kopirano ${r.created} termina kao nacrt`);
  });
  $('#pub').onclick = guard(publishFlow);
  $('#complete')?.addEventListener('click', guard(async () => {
    const r = await call('/api/week/complete-past', { method: 'POST' });
    toast(`Označeno ${r.completed} treninga`); refresh();
  }));
  $$('.free', $('#view')).forEach((el) => { el.onclick = () => addSessionModal(el.dataset.start); });
  $$('.ev', $('#view')).forEach((el) => { el.onclick = () => sessionModal(S.data.sessions.find((s) => s.id === el.dataset.id)); });
}

async function publishFlow() {
  const drafts = weekSessions().filter((s) => s.status === 'draft');
  const m = modal('Objavi tjedan', `
    <p>Objavit ćeš <b>${drafts.length}</b> treninga za ${new Set(drafts.map((s) => s.clientId)).size} klijenata.
    Klijenti će ih vidjeti u aplikaciji, a pretplaćenima se automatski pojavljuju u kalendaru.</p>
    <div class="actions"><button class="primary" id="go">Objavi</button></div>`);
  $('#go', m.el).onclick = guard(async () => {
    await call('/api/week/publish', { method: 'POST', body: { week: S.week } });
    track('publish');
    await refresh();
    m.close();
    shareWeekModal();
  });
}

function weekMessage(c) {
  const mine = weekSessions().filter((s) => s.clientId === c.id && s.status === 'scheduled').sort((a, b) => a.start.localeCompare(b.start));
  return `Bok ${c.name.split(' ')[0]}! Tvoji treninzi ovaj tjedan:\n${mine.map((s) => `• ${fmtSlot(s.start)}`).join('\n')}\n\nPromjene i otkazivanje: ${clientLink(c)}`;
}

function shareWeekModal() {
  const ids = [...new Set(weekSessions().filter((s) => s.status === 'scheduled').map((s) => s.clientId))];
  const list = ids.map(client).sort((a, b) => a.name.localeCompare(b.name));
  modal('Tjedan je objavljen ✅', `
    <p class="muted">Klijenti koji su se pretplatili na kalendar već vide termine. Ostalima možeš poslati poruku jednim klikom:</p>
    <table>${list.map((c) => `<tr><td><span class="dot" style="--h:${hue(c.id)}"></span>${esc(c.name)}</td>
      <td style="text-align:right"><a class="btn small" target="_blank" rel="noopener" href="${waLink(c.phone, weekMessage(c))}">WhatsApp</a></td></tr>`).join('')}</table>`);
}

function addSessionModal(start) {
  const st = S.data.settings;
  const clients = S.data.clients.filter((c) => c.active).sort((a, b) => a.name.localeCompare(b.name));
  const m = modal(`Novi trening – ${fmtLong(start)}`, `
    <form id="f">
      <label>Klijent<select name="clientId" required>${clients.map((c) => `<option value="${c.id}">${esc(c.name)}${c.wantsExtra ? ' ★' : ''}</option>`).join('')}</select></label>
      <div class="row"><label style="flex:1">Datum i vrijeme<input name="start" type="datetime-local" value="${start}" step="900" required></label>
      <label style="width:110px">Trajanje (min)<input name="duration" type="number" value="${st.defaultDuration}" min="15" step="15"></label></div>
      <label>Bilješka<input name="note" placeholder="npr. testiranje, noge…"></label>
      <p class="muted small">★ = klijent želi dodatne termine</p>
      <div class="actions"><button class="primary">Dodaj</button><button type="button" id="recur">Dodaj kao stalni termin</button></div>
    </form>`);
  const f = $('#f', m.el);
  f.onsubmit = guard(async (e) => {
    e.preventDefault();
    await call('/api/sessions', { method: 'POST', body: { clientId: f.clientId.value, start: f.start.value, duration: +f.duration.value, note: f.note.value, source: 'extra' } });
    m.close(); toast('Trening dodan'); track('addSession'); refresh();
  });
  $('#recur', m.el).onclick = guard(async () => {
    const s = f.start.value;
    await call('/api/recurring', { method: 'POST', body: { clientId: f.clientId.value, weekday: weekday(s), time: s.slice(11), duration: +f.duration.value } });
    await call('/api/sessions', { method: 'POST', body: { clientId: f.clientId.value, start: s, duration: +f.duration.value, source: 'recurring' } });
    track('addSession'); track('addRecurring');
    m.close(); toast(`Stalni termin: svaki ${DAYS[weekday(s)].toLowerCase()} u ${s.slice(11)}`); refresh();
  });
}

function sessionModal(s) {
  const c = client(s.clientId);
  const st = S.data.settings;
  const future = toMs(s.start) > toMs(S.data.now);
  const canCancel = ['scheduled', 'draft'].includes(s.status) && future;
  const reqs = S.data.requests.filter((r) => r.sessionId === s.id && r.status === 'pending');
  const m = modal(c.name, `
    <div class="row" style="margin-bottom:12px">${statusChip(s.status)}<span class="muted small">${s.source === 'recurring' ? 'stalni termin' : s.source === 'extra' ? 'dodatni termin' : 'ručno dodan'} · ${money(s.price)}</span></div>
    ${reqs.length ? `<div class="warnbox">Otvoren zahtjev: ${reqs.map((r) => (r.type === 'proposal' ? 'tvoj prijedlog ' : 'klijent traži ') + r.slots.map(fmtSlot).join(' / ')).join('; ')}</div>` : ''}
    <form id="f">
      <div class="row"><label style="flex:1">Termin<input name="start" type="datetime-local" value="${s.start}" step="900"></label>
      <label style="width:110px">Trajanje<input name="duration" type="number" value="${s.duration}" min="15" step="15"></label></div>
      <div class="row"><label style="flex:1">Bilješka<input name="note" value="${esc(s.note || '')}"></label>
      <label style="width:110px">Cijena €<input name="price" type="number" value="${s.price}" min="0" step="1"></label></div>
      <div class="actions"><button class="primary">Spremi</button>
        ${future && ['scheduled', 'draft'].includes(s.status) ? '<button type="button" id="propose">Predloži klijentu drugi termin</button>' : ''}
      </div>
    </form>
    <hr style="border:none;border-top:1px solid var(--line);margin:16px 0">
    <div class="actions">
      ${!future && s.status !== 'completed' ? '<button data-st="completed">✓ Odrađen</button>' : ''}
      ${!future && s.status !== 'no_show' ? '<button data-st="no_show">Nije došao/la</button>' : ''}
      ${canCancel ? '<button data-st="cancelled">Otkaži (bez naplate)</button>' : ''}
      ${['scheduled'].includes(s.status) ? '<button data-st="late_cancelled">Kasno otkazivanje</button>' : ''}
      ${['cancelled', 'late_cancelled', 'no_show'].includes(s.status) ? `<button data-st="${future ? 'scheduled' : 'completed'}">Vrati</button>` : ''}
      <a class="btn" target="_blank" rel="noopener" href="${waLink(c.phone, `Bok ${c.name.split(' ')[0]}, vezano za trening ${fmtSlot(s.start)}: `)}">WhatsApp</a>
      <div class="spacer"></div>
      <button class="danger" id="del">Obriši</button>
    </div>
    <p class="muted small">Pravilo: otkazivanje manje od ${st.lateCancelHours} h prije naplaćuje se ${st.lateCancelChargePct}%.</p>`);
  const f = $('#f', m.el);
  f.onsubmit = guard(async (e) => {
    e.preventDefault();
    await call(`/api/sessions/${s.id}`, { method: 'PATCH', body: { start: f.start.value, duration: +f.duration.value, note: f.note.value, price: +f.price.value } });
    m.close(); toast('Spremljeno'); track('editSession'); refresh();
  });
  $$('[data-st]', m.el).forEach((b) => {
    b.onclick = guard(async () => {
      let reason = '';
      if (b.dataset.st === 'cancelled') { reason = prompt('Razlog (klijent će ga vidjeti, nije obavezno):') ?? null; if (reason === null) return; }
      await call(`/api/sessions/${s.id}`, { method: 'PATCH', body: { status: b.dataset.st, reason } });
      m.close(); toast(STATUS[b.dataset.st][0]); track('status'); refresh();
    });
  });
  $('#del', m.el).onclick = guard(async () => {
    if (!confirm('Obrisati trening? (Za otkazivanje koristi „Otkaži” – tako ostaje u statistici.)')) return;
    await call(`/api/sessions/${s.id}`, { method: 'DELETE' });
    m.close(); toast('Obrisano'); refresh();
  });
  $('#propose', m.el)?.addEventListener('click', guard(async () => { m.close(); await proposeModal(s); }));
}

async function proposeModal(s) {
  const c = client(s.clientId);
  const today = S.data.now.slice(0, 10);
  const wk = weekStart(s.start);
  const from = wk > today ? wk : today;
  const slots = await call(`/api/free?from=${from}&days=14&exclude=${s.id}&duration=${s.duration}`);
  const picker = slotPicker(slots.filter((x) => toMs(x) > toMs(S.data.now) && x !== s.start), { max: 3 });
  const m = modal(`Predloži novi termin – ${c.name}`, `
    <p class="muted">Sadašnji termin: <b>${fmtLong(s.start)}</b>. Odaberi do 3 slobodna termina, klijent bira jedan.</p>
    <div id="pk"></div>
    <label>Poruka<input id="note" placeholder="npr. Taj dan sam na edukaciji, može li ovako?"></label>
    <div class="actions"><button class="primary" id="send">Pošalji prijedlog</button></div>`, { wide: true });
  $('#pk', m.el).append(picker.el);
  $('#send', m.el).onclick = guard(async () => {
    const chosen = picker.get();
    if (!chosen.length) return toast('Odaberi barem jedan termin', 'err');
    const note = $('#note', m.el).value;
    await call('/api/requests', { method: 'POST', body: { sessionId: s.id, slots: chosen, note } });
    m.close(); toast('Prijedlog poslan'); track('propose'); refresh();
    const text = `Bok ${c.name.split(' ')[0]}, možemo li trening ${fmtSlot(s.start)} premjestiti na: ${chosen.map(fmtSlot).join(' / ')}? ${note}\nOdaberi ovdje: ${clientLink(c)}`;
    if (c.phone) modal('Javi klijentu', `<p>Prijedlog je u klijentovoj aplikaciji. Želiš li poslati i poruku?</p><a class="btn primary" target="_blank" rel="noopener" href="${waLink(c.phone, text)}">Pošalji na WhatsApp</a>`);
  });
}

// ---------------- zahtjevi ----------------
const REQ_LABEL = { reschedule: 'Premještanje termina', extra: 'Dodatni trening', proposal: 'Tvoj prijedlog' };

function slotTaken(slot, excludeId) {
  return S.data.sessions.some((s) => s.id !== excludeId && occupying(s) && toMs(s.start) < toMs(slot) + 60 * 6e4 && toMs(slot) < toMs(s.start) + s.duration * 6e4);
}

function renderRequests() {
  const reqs = S.data.requests;
  const incoming = reqs.filter((r) => r.status === 'pending' && r.type !== 'proposal');
  const outgoing = reqs.filter((r) => r.status === 'pending' && r.type === 'proposal');
  const done = reqs.filter((r) => r.status !== 'pending').slice(-15).reverse();
  const pkReqs = S.data.clientPackages.filter((p) => p.status === 'requested');
  const leads = (S.data.leads || []).filter((l) => l.status === 'new');
  const reviews = (S.data.reviews || []).filter((r) => r.status === 'pending');
  const card = (r, actions) => {
    const c = client(r.clientId);
    const s = r.sessionId ? S.data.sessions.find((x) => x.id === r.sessionId) : null;
    return `<div class="req" data-id="${r.id}">
      <div class="row"><span class="dot" style="--h:${hue(c.id)}"></span><b>${esc(c.name)}</b><span class="chip">${REQ_LABEL[r.type]}</span><div class="spacer"></div><span class="meta">${fmtSlot(r.createdAt)}</span></div>
      ${s ? `<div class="meta" style="margin-top:6px">Sadašnji termin: <b>${fmtLong(s.start)}</b></div>` : ''}
      ${r.note ? `<div class="note">„${esc(r.note)}”</div>` : ''}
      ${actions ? `<div class="slots">${r.slots.map((x) => { const t = slotTaken(x, r.sessionId); return `<button class="${t ? 'taken' : 'primary'}" data-accept="${x}" ${t ? 'disabled title="Termin je u međuvremenu zauzet"' : ''}>✓ ${fmtSlot(x)}</button>`; }).join('')}
        <button class="danger" data-decline>Odbij</button></div>`
        : `<div class="meta" style="margin-top:6px">Ponuđeno: ${r.slots.map(fmtSlot).join(' / ')} <button class="small ghost" data-withdraw>Povuci</button></div>`}
    </div>`;
  };
  $('#view').innerHTML = `
    <div class="grid2">
      <div>
        ${leads.length ? `<h2>Novi upiti s web stranice <span class="badge">${leads.length}</span></h2>
        ${leads.map((l) => `<div class="req lead" data-lead="${l.id}">
          <div class="row"><b>${esc(l.name)}</b>${l.demo ? ' <span class="chip">demo</span>' : ''}<span class="chip">potencijalni klijent</span><div class="spacer"></div><span class="meta">${fmtSlot(l.createdAt)}</span></div>
          <div class="meta" style="margin-top:6px">📞 ${esc(l.contact)}${l.goal ? ` · 🎯 ${esc(l.goal)}` : ''}${l.times ? ` · 🕒 ${esc(l.times)}` : ''}</div>
          ${l.message ? `<div class="note">„${esc(l.message)}”</div>` : ''}
          <div class="slots"><button class="primary" data-convert>+ Dodaj kao klijenta</button>
          ${/^[+\d\s()/-]{6,}$/.test(l.contact) ? `<a class="btn" target="_blank" rel="noopener" href="${waLink(l.contact, `Bok ${l.name.split(' ')[0]}! Ovdje ${S.data.settings.trainerName}, hvala na upitu. `)}">WhatsApp</a>` : ''}
          <button class="ghost" data-archive>Arhiviraj</button></div></div>`).join('')}` : ''}
        <h2${leads.length ? ' style="margin-top:24px"' : ''}>Zahtjevi klijenata ${incoming.length + pkReqs.length ? `<span class="badge">${incoming.length + pkReqs.length}</span>` : ''}</h2>
        ${pkReqs.map((p) => { const c = client(p.clientId); return `<div class="req pkreq">
          <div class="row"><span class="dot" style="--h:${hue(c.id)}"></span><b>${esc(c.name)}</b><span class="chip">Paket</span><div class="spacer"></div><span class="meta">${fmtSlot(p.createdAt)}</span></div>
          <div class="meta" style="margin-top:6px">Želi <b>${pkgLine(p)}</b> – plaća unaprijed ${p.sessions} × ${money(p.price / p.sessions)}</div>
          <div class="slots"><button class="primary" data-pkaccept="${p.id}">✓ Potvrdi paket</button><button class="danger" data-pkdecline="${p.id}">Odbij</button></div></div>`; }).join('')}
        ${incoming.map((r) => card(r, true)).join('') || (pkReqs.length ? '' : '<p class="muted">Nema novih zahtjeva. 🎉</p>')}
        <h2 style="margin-top:24px">Tvoji prijedlozi koji čekaju odgovor</h2>
        ${outgoing.map((r) => card(r, false)).join('') || '<p class="muted">Nema.</p>'}
      </div>
      <div>
        ${reviews.length ? `<div class="card"><h3 style="margin-bottom:8px">Recenzije za web stranicu <span class="badge">${reviews.length}</span></h3>
          ${reviews.map((r) => `<div class="review-item" data-rev="${r.id}"><div><b>${esc(r.name)}</b> <span class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span></div>
          <div class="small" style="white-space:pre-wrap;margin:4px 0">„${esc(r.text)}”</div>
          <div class="row"><button class="small primary" data-rv="approve">Objavi na stranici</button><button class="small ghost" data-rv="hide">Ne objavljuj</button></div></div>`).join('')}
          <p class="small muted" style="margin-bottom:0">Recenzije pišu tvoji klijenti na svom linku. Na stranici se prikazuju samo one koje odobriš.</p></div>` : ''}
        <div class="card"><h3 style="margin-bottom:8px">Nedavno riješeno</h3>
          <ul class="feed">${done.map((r) => `<li>${esc(client(r.clientId).name)} · ${REQ_LABEL[r.type]} · <span class="chip">${{ accepted: 'prihvaćeno', declined: 'odbijeno', withdrawn: 'povučeno' }[r.status]}</span>${r.chosenSlot ? ` → ${fmtSlot(r.chosenSlot)}` : ''}<time>${fmtSlot(r.createdAt)}</time></li>`).join('') || '<li class="muted">Ništa još.</li>'}</ul>
        </div>
      </div>
    </div>`;
  $$('.req', $('#view')).forEach((el) => {
    const id = el.dataset.id;
    $$('[data-accept]', el).forEach((b) => { b.onclick = guard(async () => {
      await call(`/api/requests/${id}/resolve`, { method: 'POST', body: { action: 'accept', slot: b.dataset.accept } });
      toast('Prihvaćeno – klijent je obaviješten'); track('resolveRequest'); refresh();
    }); });
    $('[data-decline]', el)?.addEventListener('click', guard(async () => {
      const message = prompt('Poruka klijentu (nije obavezno):'); if (message === null) return;
      await call(`/api/requests/${id}/resolve`, { method: 'POST', body: { action: 'decline', message } });
      toast('Odbijeno'); track('resolveRequest'); refresh();
    }));
    $('[data-withdraw]', el)?.addEventListener('click', guard(async () => {
      await call(`/api/requests/${id}/resolve`, { method: 'POST', body: { action: 'withdraw' } });
      toast('Prijedlog povučen'); refresh();
    }));
  });
  wirePackageButtons($('#view'), refresh);
  $$('.lead', $('#view')).forEach((el) => {
    const l = S.data.leads.find((x) => x.id === el.dataset.lead);
    $('[data-convert]', el).onclick = guard(async () => {
      const nc = await call(`/api/leads/${l.id}/convert`, { method: 'POST' });
      track('lead'); await refresh();
      toast(`${l.name} je dodan/a kao klijent – pošalji mu/joj osobni link`);
      clientModal(S.data.clients.find((x) => x.id === nc.id));
    });
    $('[data-archive]', el).onclick = guard(async () => { await call(`/api/leads/${l.id}/archive`, { method: 'POST' }); toast('Upit arhiviran'); refresh(); });
  });
  $$('[data-rev]', $('#view')).forEach((el) => {
    $$('[data-rv]', el).forEach((b) => { b.onclick = guard(async () => {
      await call(`/api/reviews/${el.dataset.rev}/resolve`, { method: 'POST', body: { action: b.dataset.rv } });
      toast(b.dataset.rv === 'approve' ? 'Recenzija je objavljena na stranici' : 'Recenzija se neće prikazati'); refresh();
    }); });
  });
}

// ---------------- klijenti ----------------
async function ensureStats() { S.stats = await call(`/api/stats?week=${S.week}`); return S.stats; }

async function renderClients() {
  $('#view').innerHTML = '<p class="muted">Učitavam…</p>';
  const stats = await ensureStats();
  const byId = Object.fromEntries(stats.clients.map((c) => [c.clientId, c]));
  const list = [...S.data.clients].sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
  $('#view').innerHTML = `
    <div class="toolbar"><h2 style="margin:0">Klijenti</h2><div class="spacer"></div><button id="links">🔗 Linkovi klijenata</button><button class="primary" id="add">+ Novi klijent</button></div>
    <p class="small muted" style="margin-top:-6px">Svaki klijent ima <b>svoj osobni link</b> preko kojeg ulazi u aplikaciju i vidi samo svoje treninge, uplate i napredak – bez lozinke. Pošalji ga jednom (🔗 Linkovi klijenata).</p>
    <div class="card" style="padding:0;overflow-x:auto"><table>
      <thead><tr><th>Ime</th><th>Stalni termini</th><th class="hide-sm">Dolaznost (8 tj.)</th><th class="hide-sm">Otkazivanja</th><th>Cijena / paket</th><th class="hide-sm">Sljedeća uplata</th><th>Stanje</th></tr></thead>
      <tbody>${list.map((c) => {
        const x = byId[c.id] || {};
        const rec = S.data.recurring.filter((r) => r.clientId === c.id).sort((a, b) => a.weekday - b.weekday);
        return `<tr class="click" data-id="${c.id}" style="${c.active ? '' : 'opacity:.5'}">
          <td><span class="dot" style="--h:${hue(c.id)}"></span><b>${esc(c.name)}</b>${c.wantsExtra ? ' <span class="chip" title="Želi dodatne termine">★ dodatni</span>' : ''}<div class="muted small">${esc(c.goal || '')}</div></td>
          <td>${rec.map((r) => `<span class="chip">${DAYS_SHORT[r.weekday]} ${r.time}</span>`).join(' ') || '<span class="muted small">fleksibilno</span>'}</td>
          <td class="hide-sm">${x.attendance == null ? '–' : pct(x.attendance)}</td>
          <td class="hide-sm ${x.cancelRate >= 0.25 ? 'neg' : ''}">${x.booked ? pct(x.cancelRate) : '–'}${x.lateCancelled ? ` <span class="muted small">(${x.lateCancelled} kasno)</span>` : ''}</td>
          <td>${money(c.price)}${c.activePackage ? `<div class="small muted">📦 još ${c.activePackage.left} od ${c.activePackage.sessions}</div>` : ''}</td>
          <td class="hide-sm small">${c.nextPayment ? `${dmy(c.nextPayment.date)} · <b>${money(c.nextPayment.amount)}</b>` : '–'}</td>
          <td class="${c.balance < 0 ? 'neg' : 'pos'}">${c.balance < 0 ? `duguje ${money(-c.balance)}` : c.balance > 0 ? `+${money(c.balance)}` : '0 €'}</td>
        </tr>`;
      }).join('')}</tbody></table></div>`;
  $('#add').onclick = () => clientModal(null);
  $('#links').onclick = linksModal;
  $$('tr.click').forEach((tr) => { tr.onclick = () => clientModal(S.data.clients.find((c) => c.id === tr.dataset.id)); });
}

function clientModal(c) {
  const isNew = !c;
  c = c || { name: '', price: 30, phone: '', email: '', goal: '', wantsExtra: false, active: true };
  const rec = isNew ? [] : S.data.recurring.filter((r) => r.clientId === c.id).sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time));
  const pays = isNew ? [] : S.data.payments.filter((p) => p.clientId === c.id).slice(-5).reverse();
  const m = modal(isNew ? 'Novi klijent' : c.name, `
    <form id="f">
      <div class="row"><label style="flex:2">Ime i prezime<input name="name" value="${esc(c.name)}" required></label>
      <label style="flex:1">Cijena treninga €<input name="price" type="number" min="0" value="${c.price}"></label>
      <label style="flex:1">Dan uplate<input name="paymentDay" type="number" min="1" max="28" value="${c.paymentDay || ''}" placeholder="${S.data.settings.paymentDay || 1}. u mj."></label></div>
      <p class="small muted" style="margin-top:-6px">Cijena je osobna za svakog klijenta i vrijedi i za njegove već zakazane buduće treninge.</p>
      <div class="row"><label style="flex:1">Mobitel (WhatsApp)<input name="phone" value="${esc(c.phone)}" placeholder="+385…"></label>
      <label style="flex:1">E-mail<input name="email" type="email" value="${esc(c.email)}"></label></div>
      <label>Cilj<input name="goal" value="${esc(c.goal)}" placeholder="npr. -5 kg, polumaraton, rehabilitacija…"></label>
      <label class="check"><input type="checkbox" name="wantsExtra" ${c.wantsExtra ? 'checked' : ''}> Želi dodatne termine (javi kad se oslobodi termin)</label>
      <div class="actions"><button class="primary">${isNew ? 'Dodaj klijenta' : 'Spremi'}</button>
      ${!isNew ? `<button type="button" id="toggle" class="${c.active ? 'danger' : ''}">${c.active ? 'Deaktiviraj' : 'Aktiviraj'}</button>` : ''}</div>
    </form>
    ${isNew ? '' : `
    <h3 style="margin:20px 0 8px">Stalni termini</h3>
    <div class="row" id="recs">${rec.map((r) => `<span class="chip" style="font-size:13px">${DAYS[r.weekday]} ${r.time} <button class="icon small" data-del="${r.id}" title="Ukloni">✕</button></span>`).join('') || '<span class="muted small">Nema – klijent je fleksibilan.</span>'}</div>
    <form id="rf" class="row" style="margin-top:8px">
      <select name="weekday" style="width:auto">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<option value="${d}">${DAYS[d]}</option>`).join('')}</select>
      <input name="time" type="time" value="18:00" step="900" style="width:auto">
      <button>+ Dodaj</button>
    </form>
    <p class="muted small">Stalni termini se koriste za „Iz stalnih termina” pri izradi tjednog rasporeda.</p>

    <h3 style="margin:20px 0 8px">Pristup i kalendar</h3>
    <p class="small">Osobni link (bez lozinke): <a id="clientLink" href="${clientLink(c)}" target="_blank">${clientLink(c)}</a></p>
    <div class="row">
      <button type="button" id="copyLink">Kopiraj link</button>
      <a class="btn" target="_blank" rel="noopener" href="${waLink(c.phone, `Bok ${c.name.split(' ')[0]}! Ovdje vidiš svoje treninge, možeš zatražiti promjenu i dodati ih u kalendar: ${clientLink(c)}`)}">Pošalji na WhatsApp</a>
      <button type="button" id="regen" class="ghost small" title="Stari link prestaje raditi">Novi link</button>
    </div>

    <h3 style="margin:20px 0 8px">Naplata i paket</h3>
    ${billingHtml(c)}
    <h3 style="margin:20px 0 8px">Plaćanja</h3>
    <p>Stanje: <b class="${c.balance < 0 ? 'neg' : 'pos'}">${c.balance < 0 ? `duguje ${money(-c.balance)}` : money(c.balance)}</b>
      <span class="muted small">(naplativo ${money(c.charged)}, uplaćeno ${money(c.paid)})</span></p>
    <form id="pf" class="row"><input name="amount" type="number" min="1" step="1" placeholder="Iznos €" style="width:120px" value="${c.balance < 0 ? Math.ceil(-c.balance) : ''}"><input name="note" placeholder="Napomena (npr. gotovina, prosinac)" style="flex:1;width:auto"><button>Evidentiraj uplatu</button></form>
    <ul class="feed">${pays.map((p) => `<li>${money(p.amount)} ${esc(p.note)}<time>${dmy(p.date)}${p.date.slice(0, 4)}.</time></li>`).join('')}</ul>`}
  `, { wide: !isNew });
  const f = $('#f', m.el);
  f.onsubmit = guard(async (e) => {
    e.preventDefault();
    const body = { name: f.name.value, price: +f.price.value, phone: f.phone.value, email: f.email.value, goal: f.goal.value, wantsExtra: f.wantsExtra.checked };
    if (f.paymentDay.value) body.paymentDay = +f.paymentDay.value;
    if (isNew) { const nc = await call('/api/clients', { method: 'POST', body }); track('addClient'); await refresh(); m.close(); clientModal(S.data.clients.find((x) => x.id === nc.id)); }
    else { await call(`/api/clients/${c.id}`, { method: 'PATCH', body }); m.close(); refresh(); }
    toast('Spremljeno');
  });
  if (isNew) return;
  const reopen = async () => { await refresh(); m.close(); clientModal(S.data.clients.find((x) => x.id === c.id)); };
  $('#toggle', m.el).onclick = guard(async () => { await call(`/api/clients/${c.id}`, { method: 'PATCH', body: { active: !c.active } }); m.close(); refresh(); });
  $$('[data-del]', m.el).forEach((b) => { b.onclick = guard(async () => { await call(`/api/recurring/${b.dataset.del}`, { method: 'DELETE' }); reopen(); }); });
  $('#rf', m.el).onsubmit = guard(async (e) => {
    e.preventDefault();
    await call('/api/recurring', { method: 'POST', body: { clientId: c.id, weekday: +e.target.weekday.value, time: e.target.time.value } });
    track('addRecurring');
    reopen();
  });
  $('#clientLink', m.el).onclick = () => track('openClient');
  $('#copyLink', m.el).onclick = () => { navigator.clipboard.writeText(clientLink(c)); toast('Link kopiran'); };
  $('#regen', m.el).onclick = guard(async () => {
    if (!confirm('Stari link i pretplata na kalendar prestat će raditi. Nastaviti?')) return;
    await call(`/api/clients/${c.id}`, { method: 'PATCH', body: { regenerateToken: true } }); reopen();
  });
  wireBilling(m.el, c, reopen);
  $('#pf', m.el).onsubmit = guard(async (e) => {
    e.preventDefault();
    await call('/api/payments', { method: 'POST', body: { clientId: c.id, amount: +e.target.amount.value, note: e.target.note.value } });
    toast('Uplata evidentirana'); track('payment'); reopen();
  });
}

function linksModal() {
  const list = S.data.clients.filter((c) => c.active).sort((a, b) => a.name.localeCompare(b.name));
  const msg = (c) => `Bok ${c.name.split(' ')[0]}! Ovo je tvoj osobni link za treninge – tu vidiš svoje termine, možeš zatražiti promjenu ili otkazati, pratiš uplate i napredak, a treninge dodaš u kalendar mobitela: ${clientLink(c)}`;
  const m = modal('🔗 Osobni linkovi klijenata', `
    <p class="small muted">Svaki klijent ulazi u aplikaciju preko <b>svog linka</b> i vidi samo svoje: treninge, zahtjeve, uplate, paket i napredak. Link ne dijeli s drugima; ako ga netko proslijedi, u kartici klijenta klikni „Novi link”.</p>
    <table class="links"><tbody>${list.map((c) => `<tr><td><span class="dot" style="--h:${hue(c.id)}"></span><b>${esc(c.name)}</b><div class="small muted link-url">${clientLink(c)}</div></td>
      <td style="text-align:right;white-space:nowrap"><button class="small" data-copy="${c.id}">Kopiraj</button>
      <a class="btn small" target="_blank" rel="noopener" href="${waLink(c.phone, msg(c))}">WhatsApp</a>
      <a class="btn small ghost" target="_blank" href="${clientLink(c)}">Otvori</a></td></tr>`).join('') || '<tr><td class="muted">Još nema klijenata.</td></tr>'}</tbody></table>`, { wide: true });
  $$('[data-copy]', m.el).forEach((b) => { b.onclick = () => { navigator.clipboard.writeText(clientLink(S.data.clients.find((c) => c.id === b.dataset.copy))); toast('Link kopiran'); }; });
}

// ---------------- paketi i naplata ----------------
const pkgLine = (p) => `${esc(p.name)} · ${p.sessions} treninga · ${money(p.price)}`;

function billingHtml(c) {
  const np = c.nextPayment;
  const a = c.activePackage;
  const req = S.data.clientPackages.find((p) => p.clientId === c.id && p.status === 'requested');
  const tpls = S.data.settings.packages || [];
  const today = S.data.now.slice(0, 10);
  return `
    ${np ? `<p>Sljedeća uplata: <b>${dmy(np.date)}${np.date.slice(0, 4)}.</b> · <b>${money(np.amount)}</b> <span class="muted small">(${esc(np.reason)})</span></p>` : ''}
    ${a ? `<div class="pkg-box"><div class="row"><b>📦 ${esc(a.name)}</b><span class="muted small">${dmy(a.start)} – ${dmy(a.end)}${a.end.slice(0, 4)}.</span><div class="spacer"></div>
        <button type="button" class="small ghost" data-pkcancel="${a.id}">Prekini paket</button></div>
        <div class="pkg-meter">${Array.from({ length: a.sessions }, (_, i) => `<i class="${i < a.used ? 'u' : i < a.used + a.planned ? 'p' : ''}"></i>`).join('')}</div>
        <div class="small muted">Iskorišteno ${a.used} · zakazano ${a.planned} · <b>preostalo ${a.left}</b> od ${a.sessions} · plaćeno ${money(a.price)} (${money(a.price / a.sessions)}/trening)</div></div>`
      : '<p class="small muted">Klijent plaća po treningu.</p>'}
    ${req ? `<div class="req pkreq"><b>Klijent traži:</b> ${pkgLine(req)}
        <div class="row" style="margin-top:8px"><button type="button" class="primary" data-pkaccept="${req.id}">✓ Potvrdi paket</button><button type="button" class="danger" data-pkdecline="${req.id}">Odbij</button></div></div>` : ''}
    ${tpls.length ? `<form id="pkf" class="row" style="margin-top:8px">
      <select name="tpl" style="width:auto">${tpls.map((t) => `<option value="${t.id}">${esc(t.name)} – ${t.sessions} × ${money(c.price)} = ${money(t.sessions * c.price)}</option>`).join('')}</select>
      <input name="start" type="date" value="${today}" style="width:auto" title="Početak paketa">
      <button>+ Dodijeli paket</button></form>
      <p class="small muted">Paket je plaćanje unaprijed, bez popusta: broj treninga × cijena treninga. Treninzi iz paketa ne naplaćuju se ponovno. Pakete uređuješ u Postavkama.</p>` : ''}`;
}

function wireBilling(el, c, after) {
  const pkf = $('#pkf', el);
  if (pkf) {
    pkf.onsubmit = guard(async (e) => {
      e.preventDefault();
      await call(`/api/clients/${c.id}/packages`, { method: 'POST', body: { packageId: pkf.tpl.value, start: pkf.start.value } });
      toast('Paket dodijeljen – klijent je obaviješten'); track('package'); after();
    });
  }
  wirePackageButtons(el, after);
}

function wirePackageButtons(el, after) {
  $$('[data-pkaccept]', el).forEach((b) => { b.onclick = guard(async () => {
    await call(`/api/client-packages/${b.dataset.pkaccept}/resolve`, { method: 'POST', body: { action: 'accept' } });
    toast('Paket potvrđen – klijent je obaviješten'); track('package'); after();
  }); });
  $$('[data-pkdecline]', el).forEach((b) => { b.onclick = guard(async () => {
    await call(`/api/client-packages/${b.dataset.pkdecline}/resolve`, { method: 'POST', body: { action: 'decline' } });
    toast('Zahtjev za paket odbijen'); after();
  }); });
  $$('[data-pkcancel]', el).forEach((b) => { b.onclick = guard(async () => {
    if (!confirm('Prekinuti paket? Preostali treninzi naplaćivat će se pojedinačno.')) return;
    await call(`/api/client-packages/${b.dataset.pkcancel}/cancel`, { method: 'POST' });
    toast('Paket prekinut'); after();
  }); });
}

// ---------------- zarada i ciljevi ----------------
async function renderMoney() {
  $('#view').innerHTML = '<p class="muted">Učitavam…</p>';
  const x = await ensureStats();
  const w = x.weekTotals, mo = x.monthTotals, g = x.goals;
  const goalBar = (label, earned, planned, goal, unit = '€') => {
    const fmtv = (v) => unit === '€' ? money(v) : `${v}`;
    return `<div class="goal"><div class="row"><b>${label}</b><span>${fmtv(earned)}${planned ? ` <span class="muted">+ ${fmtv(planned)} plan</span>` : ''} / ${fmtv(goal)}</span></div>
    <div class="bar"><i class="plan" style="width:${Math.min(100, ((earned + planned) / goal) * 100)}%"></i><i style="width:${Math.min(100, (earned / goal) * 100)}%"></i></div></div>`;
  };
  const maxV = Math.max(1, ...x.history.map((h) => h.earned + h.planned + h.lost));
  track('money');
  const freeSlots = await call(`/api/free?from=${S.data.now.slice(0, 10)}&days=7`);
  const wantsExtra = S.data.clients.filter((c) => c.active && c.wantsExtra);
  $('#view').innerHTML = `
    <div class="toolbar"><button id="prev">‹</button><div class="week-title">Tjedan ${dmy(x.week)} – ${dmy(addDays(x.week, 6))}</div><button id="next">›</button></div>
    <div class="grid2">
      <div class="card">
        <h2>Ciljevi</h2>
        ${goalBar('Tjedna zarada', w.earned, w.planned, g.weeklyRevenue)}
        ${goalBar('Tjedni broj treninga', w.completed, w.sessions - w.completed, g.weeklySessions, '')}
        ${goalBar(`Mjesečna zarada (${x.month})`, mo.earned, mo.planned, g.monthlyRevenue)}
        <p class="muted small">Tamno = zarađeno, svijetlo = zakazano. Ciljeve mijenjaš u Postavkama.</p>
      </div>
      <div class="card">
        <h2>Savjeti za ovaj tjedan</h2>
        <ul class="insights">${x.insights.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
        ${freeSlots.length && wantsExtra.length ? '<button id="offer" class="primary">Ponudi slobodne termine</button>' : ''}
      </div>
    </div>
    <div class="kpis" style="margin-top:16px">
      <div class="kpi"><div class="l">Zarađeno (tjedan)</div><div class="v">${money(w.earned)}</div></div>
      <div class="kpi"><div class="l">Prognoza (tjedan)</div><div class="v">${money(w.forecast)}</div></div>
      <div class="kpi"><div class="l">Izgubljeno otkazivanjem</div><div class="v neg">${money(w.lost)}</div></div>
      <div class="kpi"><div class="l">Popunjenost</div><div class="v">${pct(w.utilization)}</div></div>
      <div class="kpi"><div class="l">Sati rada</div><div class="v">${w.hours}</div></div>
      <div class="kpi"><div class="l">Prognoza (mjesec)</div><div class="v">${money(mo.forecast)}</div></div>
    </div>
    <div class="card">
      <h2>Zadnjih 8 tjedana</h2>
      <div class="chart">${x.history.map((hh) => `<div class="col ${hh.week === x.week ? 'cur' : ''}" title="Zarađeno ${money(hh.earned)}, plan ${money(hh.planned)}, izgubljeno ${money(hh.lost)}">
        <span>${money(hh.earned + hh.planned)}</span>
        <div class="stack"><div class="e" style="height:${(hh.earned / maxV) * 130}px"></div><div class="p" style="height:${(hh.planned / maxV) * 130}px"></div><div class="x" style="height:${(hh.lost / maxV) * 130}px"></div></div>
        <span>${dmy(hh.week)}</span></div>`).join('')}</div>
      <div class="legend"><span><i style="background:var(--accent)"></i>zarađeno</span><span><i style="background:#a7e3d3"></i>zakazano</span><span><i style="background:#f3b5b5"></i>izgubljeno (otkazano)</span></div>
    </div>
    <div class="card" style="padding:0;overflow-x:auto"><table>
      <thead><tr><th>Klijent (8 tj.)</th><th>Odrađeno</th><th class="hide-sm">Otkazano</th><th class="hide-sm">Kasno / nije došao</th><th>Prihod</th><th>Stanje</th></tr></thead>
      <tbody>${[...x.clients].sort((a, b) => b.earned - a.earned).map((c) => `<tr><td>${esc(c.name)}</td><td>${c.completed}</td><td class="hide-sm">${c.cancelled}</td><td class="hide-sm">${c.lateCancelled} / ${c.noShow}</td><td>${money(c.earned)}</td><td class="${c.balance < 0 ? 'neg' : ''}">${money(c.balance)}</td></tr>`).join('')}</tbody>
    </table></div>`;
  $('#prev').onclick = () => { S.week = addDays(S.week, -7); renderMoney(); };
  $('#next').onclick = () => { S.week = addDays(S.week, 7); renderMoney(); };
  $('#offer')?.addEventListener('click', () => offerFreeModal(freeSlots, wantsExtra));
}

function offerFreeModal(slots, clients) {
  const byDay = {};
  for (const s of slots.slice(0, 30)) (byDay[s.slice(0, 10)] ||= []).push(s.slice(11));
  const list = Object.entries(byDay).map(([d, t]) => `${DAYS_SHORT[weekday(d)]} ${dmy(d)}: ${t.join(', ')}`).join('\n');
  modal('Ponudi slobodne termine', `
    <p class="muted">Ovi klijenti su označili da žele dodatne termine. Mogu ih i sami zatražiti preko svog linka.</p>
    <pre style="white-space:pre-wrap;background:#f7f8fa;padding:10px;border-radius:8px;font-size:13px">${esc(list)}</pre>
    <table>${clients.map((c) => `<tr><td>${esc(c.name)}</td><td style="text-align:right"><a class="btn small" target="_blank" rel="noopener" href="${waLink(c.phone, `Bok ${c.name.split(' ')[0]}! Imam slobodne termine ovaj tjedan:\n${list}\n\nRezerviraj ovdje: ${clientLink(c)}`)}">WhatsApp</a></td></tr>`).join('')}</table>`);
}

// ---------------- postavke ----------------
function renderSettings() {
  const st = S.data.settings;
  const L_ = st.landing;
  const wh = (d) => (st.workingHours[d] || []).map(([a, b]) => `${a}-${b}`).join(', ');
  const trainerFeed = `${origin}/cal/trainer/${st.calendarToken}.ics`;
  $('#view').innerHTML = `
    <form id="f" class="grid2">
      <div class="card">
        <h2>Općenito</h2>
        <label>Ime trenera<input name="trainerName" value="${esc(st.trainerName)}"></label>
        <label>Lokacija (ide u kalendar)<input name="location" value="${esc(st.location)}"></label>
        <div class="row"><label style="flex:1">Trajanje treninga (min)<input name="defaultDuration" type="number" value="${st.defaultDuration}"></label>
        <label style="flex:1">Korak termina (min)<input name="slotStep" type="number" value="${st.slotStep}"></label></div>
        <label>Podsjetnik u kalendaru (min prije)<input name="reminderMinutes" type="number" value="${st.reminderMinutes}"></label>
        <label>Rezervni PIN – za ulaz ako izgubiš link (prazno = bez promjene)<input name="pin" type="password" inputmode="numeric"></label>
      </div>
      <div class="card">
        <h2>Pravila otkazivanja</h2>
        <label>Besplatno otkazivanje do (sati prije)<input name="lateCancelHours" type="number" value="${st.lateCancelHours}"></label>
        <label>Naplata kasnog otkazivanja (%)<input name="lateCancelChargePct" type="number" value="${st.lateCancelChargePct}"></label>
        <label>Naplata kad klijent ne dođe (%)<input name="noShowChargePct" type="number" value="${st.noShowChargePct}"></label>
        <label>Klijent može zatražiti termin najkasnije (sati prije)<input name="minNoticeHours" type="number" value="${st.minNoticeHours}"></label>
      </div>
      <div class="card">
        <h2>Radno vrijeme</h2>
        ${[1, 2, 3, 4, 5, 6, 7].map((d) => `<label>${DAYS[d]}<input name="wh${d}" value="${wh(d)}" placeholder="npr. 07:00-12:00, 16:00-21:00 (prazno = ne radim)"></label>`).join('')}
        <label>Neradni dani / godišnji (YYYY-MM-DD, odvojeno zarezom)<input name="blocked" value="${(st.blockedDates || []).join(', ')}"></label>
      </div>
      <div class="card">
        <h2>Paketi i uplate</h2>
        <p class="small muted">Paket = više treninga plaćenih unaprijed, <b>bez popusta</b> (broj treninga × cijena treninga). Klijenti ih vide na svom linku i mogu ih zatražiti; ti potvrđuješ. Prikazuju se i na web stranici.</p>
        <div id="pkRows">${(st.packages || []).map(pkRow).join('')}</div>
        <button type="button" class="small" id="pkAdd">+ Dodaj paket</button>
        <label style="margin-top:12px">Zadani dan uplate u mjesecu (za klijente koji plaćaju po treningu)<input name="paymentDay" type="number" min="1" max="28" value="${st.paymentDay || 1}"></label>
      </div>
      <div class="card">
        <h2>Tvoja web stranica</h2>
        <p class="small muted">Javna stranica za nove klijente: <a id="landingLink" href="/" target="_blank">${origin}/</a> – usluge, paketi, lokacija, recenzije i obrazac za upit. Upiti stižu u <b>Zahtjeve</b>.</p>
        <label>Naslov<input name="lHeadline" maxlength="120" value="${esc(L_.headline)}"></label>
        <label>O meni<textarea name="lAbout" rows="4" maxlength="1500">${esc(L_.about)}</textarea></label>
        <label>Usluge (jedna po retku: naziv | opis)<textarea name="lServices" rows="5" maxlength="2000">${esc(L_.services.map((x) => `${x.name} | ${x.desc}`).join('\n'))}</textarea></label>
        <div class="row"><label style="flex:1">Cijena treninga (€)<input name="lPrice" type="number" min="0" value="${L_.singlePrice}"></label>
        <label style="flex:1">Kontakt (mobitel)<input name="lPhone" maxlength="40" value="${esc(L_.phone)}" placeholder="+385…"></label></div>
        <div class="row"><label style="flex:2">Lokacija<input name="lLocation" maxlength="120" value="${esc(L_.location)}"></label>
        <label style="flex:1">Instagram<input name="lInstagram" maxlength="60" value="${esc(L_.instagram)}" placeholder="korisnicko_ime"></label></div>
      </div>
      <div class="card">
        <h2>Ciljevi</h2>
        <label>Tjedna zarada (€)<input name="weeklyRevenue" type="number" value="${st.goals.weeklyRevenue}"></label>
        <label>Mjesečna zarada (€)<input name="monthlyRevenue" type="number" value="${st.goals.monthlyRevenue}"></label>
        <label>Broj treninga tjedno<input name="weeklySessions" type="number" value="${st.goals.weeklySessions}"></label>
        <h2 style="margin-top:20px">Tvoj kalendar</h2>
        <p class="small muted">Pretplati se na ovaj link u Google/Apple kalendaru i svi objavljeni treninzi bit će ti na mobitelu.</p>
        <input readonly value="${trainerFeed}" onclick="this.select()">
        <div class="row" id="trainerCal" style="margin-top:8px"><a class="btn" href="${trainerFeed.replace(/^https?:/, 'webcal:')}">Apple / iPhone</a>
        <a class="btn" target="_blank" rel="noopener" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(trainerFeed.replace(/^https?:/, 'webcal:'))}">Google Calendar</a></div>
      </div>
      <div><button class="primary">Spremi postavke</button></div>
      <div class="card">
        <h2>Tvoj trenerski link</h2>
        <p class="small muted">Samo preko ovog linka se ulazi u trenerski dio. Spremi ga (npr. na početni zaslon mobitela) i <b>ne dijeli ga</b>. Klijenti imaju svaki svoj link i vide samo svoje treninge.</p>
        <input readonly id="myLink" value="${origin}/trener/${S.token}" onclick="this.select()">
        <div class="row" style="margin-top:8px"><button type="button" id="copyMyLink">Kopiraj</button><button type="button" class="ghost" id="newMyLink">Novi link (stari prestaje raditi)</button></div>
      </div>
      <div class="card">
        <h2>Podaci</h2>
        <p class="small muted">Isprobavaš s demo klijentima? Kad budeš spreman, kreni s pravim podacima – postavke ostaju, demo klijenti i treninzi se brišu.</p>
        <div class="row"><button type="button" class="danger" id="resetEmpty">Kreni s pravim podacima</button><button type="button" id="resetDemo">Vrati demo podatke</button>
        <a class="btn ghost" href="/vodic" target="_blank">📖 Priručnik</a></div>
      </div>
    </form>`;
  const f = $('#f');
  f.onsubmit = guard(async (e) => {
    e.preventDefault();
    const workingHours = {};
    for (let d = 1; d <= 7; d++) {
      const v = f[`wh${d}`].value.trim();
      workingHours[d] = v ? v.split(',').map((p) => {
        const m = p.trim().match(/^(\d{1,2}):?(\d{2})?\s*-\s*(\d{1,2}):?(\d{2})?$/);
        if (!m) throw new Error(`Neispravno radno vrijeme: ${DAYS[d]} „${p.trim()}”`);
        return [`${m[1].padStart(2, '0')}:${m[2] || '00'}`, `${m[3].padStart(2, '0')}:${m[4] || '00'}`];
      }) : [];
    }
    const body = {
      trainerName: f.trainerName.value, location: f.location.value,
      defaultDuration: +f.defaultDuration.value, slotStep: +f.slotStep.value, reminderMinutes: +f.reminderMinutes.value,
      lateCancelHours: +f.lateCancelHours.value, lateCancelChargePct: +f.lateCancelChargePct.value,
      noShowChargePct: +f.noShowChargePct.value, minNoticeHours: +f.minNoticeHours.value,
      goals: { weeklyRevenue: +f.weeklyRevenue.value, monthlyRevenue: +f.monthlyRevenue.value, weeklySessions: +f.weeklySessions.value },
      paymentDay: +f.paymentDay.value,
      packages: $$('#pkRows .pk-row').map((r) => ({ id: r.dataset.id || undefined, name: $('[data-k=name]', r).value, sessions: +$('[data-k=sessions]', r).value, validDays: +$('[data-k=validDays]', r).value })),
      landing: {
        headline: f.lHeadline.value, about: f.lAbout.value, singlePrice: +f.lPrice.value, phone: f.lPhone.value, location: f.lLocation.value, instagram: f.lInstagram.value,
        services: f.lServices.value.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => { const [name, ...rest] = x.split('|'); return { name: name.trim(), desc: rest.join('|').trim() }; }),
      },
      workingHours, blockedDates: f.blocked.value.split(',').map((s) => s.trim()).filter(Boolean),
    };
    if (f.pin.value) body.pin = f.pin.value;
    await call('/api/settings', { method: 'PATCH', body });
    toast('Postavke spremljene'); track('settings'); refresh();
  });
  $$('#trainerCal a').forEach((a) => a.addEventListener('click', () => track('trainerFeed')));
  $('#landingLink').addEventListener('click', () => track('landing'));
  const wirePk = () => $$('#pkRows [data-pkdel]').forEach((b) => { b.onclick = () => b.closest('.pk-row').remove(); });
  $('#pkAdd').onclick = () => { $('#pkRows').insertAdjacentHTML('beforeend', pkRow({ name: '', sessions: 10, price: 0, validDays: 35 })); wirePk(); };
  wirePk();
  $('#resetDemo').onclick = guard(() => resetData('demo'));
  $('#copyMyLink').onclick = () => { navigator.clipboard.writeText($('#myLink').value); toast('Link kopiran'); };
  $('#newMyLink').onclick = guard(async () => {
    if (!confirm('Napraviti novi trenerski link? Stari link prestaje raditi na svim uređajima.')) return;
    const { token } = await call('/api/trainer-link/regenerate', { method: 'POST' });
    S.token = token; localStorage.setItem('coachToken', token);
    history.replaceState(null, '', `/trener/${token}`);
    toast('Novi link je spreman – spremi ga'); renderSettings();
  });
  $('#resetEmpty').onclick = guard(() => resetData('empty'));
}

function pkRow(p) {
  return `<div class="row pk-row" data-id="${p.id || ''}">
    <input data-k="name" placeholder="Naziv" value="${esc(p.name)}" style="flex:2;width:auto">
    <input data-k="sessions" type="number" min="1" value="${p.sessions}" title="Broj treninga" style="width:70px"> ×
    <span class="small muted" style="min-width:60px">${p.price ? `= ${money(p.price)}` : ''}</span>
    <input data-k="validDays" type="number" min="1" value="${p.validDays}" title="Vrijedi dana" style="width:64px"> dana
    <button type="button" class="icon small" data-pkdel title="Ukloni">✕</button></div>`;
}

async function resetData(mode) {
  const msg = mode === 'demo' ? 'Vratiti demo podatke? Sve trenutne promjene se brišu.' : 'Obrisati SVE klijente, treninge, uplate i zahtjeve? Postavke (radno vrijeme, pravila, ciljevi, PIN) ostaju. Ovo se ne može poništiti.';
  if (!confirm(msg)) return;
  await call('/api/reset', { method: 'POST', body: { mode } });
  S.week = null; await load(); render();
  toast(mode === 'demo' ? 'Demo podaci vraćeni' : 'Spremno za prave klijente – dodaj ih u kartici Klijenti');
}

// ---------------- start ----------------
boot();
setInterval(() => { if (S.token && !document.querySelector('.modal-bg') && document.visibilityState === 'visible') refresh().catch(() => {}); }, 60000);
