import {
  $, $$, esc, api, toast, modal, guard, slotPicker,
  toMs, addDays, weekday, weekStart, DAYS_SHORT, MONTHS, dmy, fmtSlot, fmtLong, money, relTime, statusChip,
} from './common.js';
import { mountGuide, track } from './guide.js';

const token = location.pathname.split('/').pop();
const base = `/api/c/${token}`;
let D = null;

const feedHttp = `${location.origin}/cal/c/${token}.ics`;
const feedWebcal = feedHttp.replace(/^https?:/, 'webcal:');

async function load() {
  try { D = await api(base); localStorage.setItem('coachLastClient', JSON.stringify({ name: D.client.name, token })); render(); }
  catch (e) { $('#app').innerHTML = `<div class="card" style="margin-top:20vh;text-align:center"><h2>Link nije važeći</h2><p class="muted">${esc(e.message)}. Zatraži novi link od trenera.</p></div>`; }
}

const hoursUntil = (s) => (toMs(s) - toMs(D.now)) / 36e5;

function sessRow(s, withActions) {
  const [, m, d] = s.start.slice(0, 10).split('-').map(Number);
  const active = s.status === 'scheduled' && toMs(s.start) > toMs(D.now);
  const pending = D.requests.find((r) => r.sessionId === s.id && r.status === 'pending');
  return `<div class="sess">
    <div class="d"><b>${d}</b><span>${MONTHS[m - 1].slice(0, 3)}</span></div>
    <div class="info"><b>${DAYS_SHORT[weekday(s.start)]} u ${s.start.slice(11)}</b> <span class="muted small">${s.duration} min</span>
      <div>${statusChip(s.status)} ${pending ? `<span class="chip st-draft">${pending.type === 'proposal' ? 'prijedlog trenera' : 'čeka potvrdu'}</span>` : ''}</div></div>
    ${withActions && active ? `<div class="row"><button class="small" data-move="${s.id}">Promijeni</button><button class="small ghost" data-cancel="${s.id}" aria-label="Otkaži">Otkaži</button></div>` : ''}
  </div>`;
}

function render() {
  const t = D.trainer;
  const upcoming = D.upcoming.filter((s) => toMs(s.start) + s.duration * 6e4 > toMs(D.now));
  const next = upcoming.find((s) => s.status === 'scheduled');
  const proposals = D.requests.filter((r) => r.type === 'proposal' && r.status === 'pending');
  const myReqs = D.requests.filter((r) => r.type !== 'proposal').slice(0, 5);
  const unread = D.notifications.filter((n) => !n.read);
  const first = D.client.name.split(' ')[0];
  const bal = D.stats.balance;

  $('#app').innerHTML = `
    <div class="row" style="margin-bottom:14px"><div class="logo">Coach<span>.</span></div><div class="spacer"></div><a class="muted small" href="/" title="Nisi ${esc(first)}? Odaberi svoje ime">⇄ Promijeni</a></div>
    <h1 style="font-size:24px;margin-bottom:14px">Bok, ${esc(first)} 👋</h1>

    ${next ? `<div class="hero">
      <div class="label">Sljedeći trening · ${relTime(D.now, next.start)}</div>
      <div class="when">${fmtLong(next.start)}</div>
      <div class="label">${esc(t.location)} · ${next.duration} min</div>
      <div class="row" style="margin-top:12px"><button data-move="${next.id}">Zatraži promjenu</button><button data-cancel="${next.id}">Otkaži</button></div>
    </div>` : `<div class="hero"><div class="when">Nemaš zakazanih treninga</div><div class="label">Pogledaj slobodne termine ispod i zatraži trening.</div></div>`}

    ${proposals.map((r) => {
      const s = D.upcoming.find((x) => x.id === r.sessionId);
      return `<div class="card proposal" data-req="${r.id}">
        <b>${esc(t.name)} predlaže premještanje</b>
        <p class="small" style="margin:6px 0">Trening <b>${s ? fmtLong(s.start) : ''}</b> premjestiti na:</p>
        ${r.note ? `<p class="small" style="font-style:italic">„${esc(r.note)}”</p>` : ''}
        <div class="row">${r.slots.map((x) => `<button class="primary" data-accept="${x}">✓ ${fmtSlot(x)}</button>`).join('')}<button data-decline>Ne odgovara mi</button></div>
      </div>`;
    }).join('')}

    ${unread.length ? `<div class="card"><div class="row"><h3>Obavijesti</h3><div class="spacer"></div><button class="small ghost" id="readAll">Označi pročitano</button></div>
      <ul class="feed">${unread.map((n) => `<li>${esc(n.text)}${n.slot && toMs(n.slot) > toMs(D.now) ? ` <button class="small" data-grab="${n.slot}">Zatraži</button>` : ''}<time>${fmtSlot(n.createdAt)}</time></li>`).join('')}</ul></div>` : ''}

    <div class="stats3">
      <div class="kpi"><div class="l">Ovaj mjesec</div><div class="v">${D.stats.thisMonth}</div></div>
      <div class="kpi"><div class="l">Niz dolazaka</div><div class="v">${D.stats.streak}🔥</div></div>
      <div class="kpi"><div class="l">Stanje</div><div class="v ${bal < 0 ? 'neg' : ''}" style="font-size:16px;padding-top:4px">${bal < 0 ? `−${money(-bal)}` : money(bal)}</div></div>
    </div>

    <div class="card"><h3>Nadolazeći treninzi</h3>
      ${upcoming.map((s) => sessRow(s, true)).join('') || '<p class="muted">Nema zakazanih treninga.</p>'}
    </div>

    <div class="card" id="calCard"><h3>Dodaj u kalendar</h3>
      <p class="small muted" style="margin-top:4px">Pretplati se jednom – svi treninzi (i promjene) automatski se pojavljuju u tvom kalendaru, s podsjetnikom.</p>
      <div class="row">
        <a class="btn primary" href="${feedWebcal}">iPhone / Apple</a>
        <a class="btn" target="_blank" rel="noopener" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feedWebcal)}">Google Calendar</a>
        <button id="copyFeed">Kopiraj link</button>
      </div>
      <p class="small muted" style="margin-bottom:0">Google kalendar osvježava pretplate svakih nekoliko sati; Apple obično u roku od sat vremena.</p>
    </div>

    <div class="card"><div class="row"><h3>Želiš dodatni trening?</h3></div>
      <p class="small muted" style="margin-top:4px">Pogledaj slobodne termine i zatraži jedan ili više – ${esc(t.name)} potvrđuje.</p>
      <div class="row"><button class="primary" id="extra">Slobodni termini</button></div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="wantsExtra" ${D.client.wantsExtra ? 'checked' : ''}> Javi mi kad se oslobodi termin</label>
    </div>

    ${myReqs.length ? `<div class="card"><h3>Moji zahtjevi</h3><ul class="feed">${myReqs.map((r) => `<li>${r.type === 'extra' ? 'Dodatni trening' : 'Promjena termina'}: ${r.slots.map(fmtSlot).join(' / ')}
      <span class="chip ${{ pending: 'st-draft', accepted: 'st-completed', declined: 'st-late', withdrawn: '' }[r.status]}">${{ pending: 'čeka', accepted: 'potvrđeno', declined: 'odbijeno', withdrawn: 'povučeno' }[r.status]}</span>
      ${r.status === 'pending' ? `<button class="small ghost" data-withdraw="${r.id}">Povuci</button>` : ''}${r.response ? `<div class="small muted">„${esc(r.response)}”</div>` : ''}</li>`).join('')}</ul></div>` : ''}

    ${D.past.length ? `<div class="card"><h3>Prošli treninzi</h3>${D.past.slice(0, 6).map((s) => sessRow(s, false)).join('')}</div>` : ''}

    <div class="rules">Pravila: otkazivanje do <b>${t.lateCancelHours} h</b> prije treninga je besplatno.
      Kasnije otkazivanje naplaćuje se <b>${t.lateCancelChargePct}%</b> cijene. Termin možeš zatražiti najkasnije ${t.minNoticeHours} h unaprijed.</div>`;

  $$('[data-move]').forEach((b) => { b.onclick = () => moveModal(D.upcoming.find((s) => s.id === b.dataset.move)); });
  $$('[data-cancel]').forEach((b) => { b.onclick = () => cancelModal(D.upcoming.find((s) => s.id === b.dataset.cancel)); });
  $$('[data-withdraw]').forEach((b) => { b.onclick = guard(async () => {
    await api(`${base}/requests/${b.dataset.withdraw}/resolve`, { method: 'POST', body: { action: 'withdraw' } }); toast('Zahtjev povučen'); load();
  }); });
  $$('[data-grab]').forEach((b) => { b.onclick = guard(async () => {
    await api(`${base}/requests`, { method: 'POST', body: { type: 'extra', slots: [b.dataset.grab] } }); toast('Zahtjev poslan'); load();
  }); });
  $$('.proposal').forEach((el) => {
    const id = el.dataset.req;
    $$('[data-accept]', el).forEach((b) => { b.onclick = guard(async () => {
      await api(`${base}/requests/${id}/resolve`, { method: 'POST', body: { action: 'accept', slot: b.dataset.accept } });
      toast('Termin promijenjen ✓'); track('c_proposal'); load();
    }); });
    $('[data-decline]', el).onclick = guard(async () => {
      const message = prompt('Poruka treneru (nije obavezno):'); if (message === null) return;
      await api(`${base}/requests/${id}/resolve`, { method: 'POST', body: { action: 'decline', message } });
      toast('Javljeno treneru'); load();
    });
  });
  $('#readAll')?.addEventListener('click', guard(async () => { await api(`${base}/notifications/read`, { method: 'POST' }); load(); }));
  $('#copyFeed').onclick = () => { navigator.clipboard.writeText(feedHttp); toast('Link kopiran'); track('c_calendar'); };
  $$('#calCard a').forEach((a) => a.addEventListener('click', () => track('c_calendar')));
  $('#extra').onclick = () => extraModal();
  $('#wantsExtra').onchange = guard(async (e) => {
    await api(`${base}/prefs`, { method: 'PATCH', body: { wantsExtra: e.target.checked } });
    toast(e.target.checked ? 'Javit ćemo ti kad se oslobodi termin' : 'Isključeno');
  });
}

async function pickerFor(from, exclude) {
  const slots = await api(`${base}/free?from=${from}&days=14${exclude ? `&exclude=${exclude}` : ''}`);
  const current = exclude ? D.upcoming.find((x) => x.id === exclude)?.start : null;
  return slotPicker(slots.filter((x) => x !== current), { max: 3 });
}

async function moveModal(s) {
  const from = D.now.slice(0, 10);
  const picker = await pickerFor(from, s.id);
  const m = modal('Promjena termina', `
    <p class="small">Sadašnji termin: <b>${fmtLong(s.start)}</b></p>
    <p class="small muted">Odaberi do 3 termina koji ti odgovaraju – trener potvrđuje jedan. Dok ne potvrdi, ostaje stari termin.</p>
    <div id="pk"></div>
    <label>Poruka (nije obavezno)<input id="note" placeholder="npr. Imam sastanak do 18h"></label>
    <div class="actions"><button class="primary" id="send">Pošalji zahtjev</button></div>`);
  $('#pk', m.el).append(picker.el);
  $('#send', m.el).onclick = guard(async () => {
    const slots = picker.get();
    if (!slots.length) return toast('Odaberi barem jedan termin', 'err');
    await api(`${base}/requests`, { method: 'POST', body: { type: 'reschedule', sessionId: s.id, slots, note: $('#note', m.el).value } });
    m.close(); toast('Zahtjev poslan treneru'); track('c_request'); load();
  });
}

async function extraModal() {
  const picker = await pickerFor(D.now.slice(0, 10));
  const m = modal('Dodatni trening', `
    <p class="small muted">Slobodni termini u sljedeća 2 tjedna. Odaberi do 3 – trener potvrđuje.</p>
    <div id="pk"></div>
    <label>Poruka (nije obavezno)<input id="note"></label>
    <div class="actions"><button class="primary" id="send">Zatraži</button></div>`);
  $('#pk', m.el).append(picker.el);
  $('#send', m.el).onclick = guard(async () => {
    const slots = picker.get();
    if (!slots.length) return toast('Odaberi barem jedan termin', 'err');
    await api(`${base}/requests`, { method: 'POST', body: { type: 'extra', slots, note: $('#note', m.el).value } });
    m.close(); toast('Zahtjev poslan'); track('c_extra'); load();
  });
}

function cancelModal(s) {
  const t = D.trainer;
  const late = hoursUntil(s.start) < t.lateCancelHours;
  const m = modal('Otkazivanje treninga', `
    <p><b>${fmtLong(s.start)}</b></p>
    ${late ? `<div class="warnbox">Do treninga je manje od ${t.lateCancelHours} h – kasno otkazivanje naplaćuje se <b>${t.lateCancelChargePct}%</b> (${money(D.client.price * t.lateCancelChargePct / 100)}). Možda radije <a href="#" id="toMove">zatražiš drugi termin</a>?</div>`
      : `<div class="okbox">Otkazivanje je besplatno.</div>`}
    <label>Razlog (vidi ga samo trener)<input id="reason" placeholder="npr. bolestan/na sam"></label>
    <div class="actions"><button class="danger" id="go">Otkaži trening</button><button id="keep">Ipak dolazim</button></div>`);
  $('#keep', m.el).onclick = m.close;
  $('#toMove', m.el)?.addEventListener('click', (e) => { e.preventDefault(); m.close(); moveModal(s); });
  $('#go', m.el).onclick = guard(async () => {
    await api(`${base}/sessions/${s.id}/cancel`, { method: 'POST', body: { reason: $('#reason', m.el).value } });
    m.close(); toast('Trening otkazan'); track('c_cancel'); load();
  });
}

load().then(() => mountGuide({ where: 'client' }));
setInterval(() => { if (!document.querySelector('.modal-bg') && document.visibilityState === 'visible') load(); }, 60000);
