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
  try { D = await api(base); render(); }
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
    <div class="row" style="margin-bottom:14px"><div class="logo">Coach<span>.</span></div><div class="spacer"></div><span class="muted small">trener: ${esc(t.name)}</span></div>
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

    ${billingCard()}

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

    ${D.stats.total ? reviewCard() : ''}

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
  $('#pkBtn')?.addEventListener('click', packagesModal);
  $('#pkWithdraw')?.addEventListener('click', guard(async () => {
    await api(`${base}/packages/${D.billing.requested.id}/withdraw`, { method: 'POST' }); toast('Zahtjev povučen'); load();
  }));
  wireReview();
  $('#wantsExtra').onchange = guard(async (e) => {
    await api(`${base}/prefs`, { method: 'PATCH', body: { wantsExtra: e.target.checked } });
    toast(e.target.checked ? 'Javit ćemo ti kad se oslobodi termin' : 'Isključeno');
  });
}

// ---------- naplata i paketi ----------
const dmyY = (d) => `${dmy(d)}${d.slice(0, 4)}.`;

function billingCard() {
  const b = D.billing;
  const np = b.nextPayment;
  const a = b.activePackage;
  return `<div class="card" id="billCard"><h3>Uplate i paketi</h3>
    <div class="bill-grid">
      <div><div class="muted small">Cijena treninga</div><b>${money(b.price)}</b>${a ? ` <span class="muted small">· u paketu ${money(a.price / a.sessions)}</span>` : ''}</div>
      ${np ? `<div><div class="muted small">Sljedeća uplata</div><b>${dmyY(np.date)}</b> · <b>${money(np.amount)}</b><div class="small muted">${esc(np.reason)}</div></div>` : ''}
    </div>
    ${a ? `<div class="pkg-box"><b>📦 ${esc(a.name)}</b> <span class="muted small">vrijedi do ${dmyY(a.end)}</span>
      <div class="pkg-meter">${Array.from({ length: a.sessions }, (_, i) => `<i class="${i < a.used ? 'u' : i < a.used + a.planned ? 'p' : ''}"></i>`).join('')}</div>
      <div class="small muted">Iskorišteno ${a.used} · zakazano ${a.planned} · <b>preostalo ${a.left}</b></div></div>` : ''}
    ${b.requested ? `<div class="okbox" style="margin-top:10px">Zatražio/la si <b>${esc(b.requested.name)}</b> (${money(b.requested.price)}) – čeka potvrdu trenera. <button class="small ghost" id="pkWithdraw">Povuci</button></div>` : ''}
    ${b.packages.length && !b.requested ? `<div class="row" style="margin-top:10px"><button class="primary" id="pkBtn">Paketi – plati unaprijed i uštedi</button>
      <span class="small muted">već od ${money(Math.min(...b.packages.map((p) => p.perSession)))} po treningu</span></div>` : ''}
  </div>`;
}

function packagesModal() {
  track('c_billing');
  const b = D.billing;
  const m = modal('Paketi treninga', `
    <p class="small muted">Plati više treninga unaprijed i uštedi. ${esc(D.trainer.name)} potvrđuje paket, a uplatu dogovarate kao i do sada. Paket kreće kad ga trener potvrdi${b.activePackage ? ' (nakon što istekne trenutni)' : ''}.</p>
    <div class="pkg-list">${b.packages.map((p) => `<div class="pkg-offer">
      <div><b>${esc(p.name)}</b><div class="small muted">${p.sessions} treninga · vrijedi ${p.validDays} dana</div></div>
      <div class="pkg-price"><b>${money(p.price)}</b><div class="small">${money(p.perSession)}/trening</div><div class="small pos">uštedi ${money(p.saving)}</div></div>
      <button class="primary" data-pk="${p.id}">Odaberi</button></div>`).join('')}</div>`);
  $$('[data-pk]', m.el).forEach((btn) => { btn.onclick = guard(async () => {
    await api(`${base}/packages`, { method: 'POST', body: { packageId: btn.dataset.pk } });
    m.close(); toast('Zahtjev poslan treneru'); load();
  }); });
}

// ---------- recenzija ----------
function reviewCard() {
  const r = D.review;
  const st = { pending: 'čeka odobrenje trenera', approved: 'objavljena na stranici trenera', hidden: 'nije objavljena' };
  return `<div class="card" id="revCard"><h3>Kako ti se sviđaju treninzi?</h3>
    <p class="small muted" style="margin-top:4px">Napiši kratku recenziju za stranicu trenera – pomaže drugima da se odluče. Prikazuje se samo tvoje ime i prvo slovo prezimena.${r ? ` Tvoja recenzija: <b>${st[r.status]}</b>.` : ''}</p>
    <form id="revForm">
      <div class="stars-input" role="radiogroup" aria-label="Ocjena">${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-star="${i}" class="${r && i <= r.rating ? 'on' : ''}" aria-label="${i} od 5">★</button>`).join('')}</div>
      <textarea name="text" rows="3" maxlength="600" placeholder="npr. Treninzi su zabavni, napokon me ne bole leđa…">${r ? esc(r.text) : ''}</textarea>
      <div class="actions"><button class="primary">${r ? 'Ažuriraj recenziju' : 'Pošalji recenziju'}</button></div>
    </form></div>`;
}

function wireReview() {
  const f = $('#revForm');
  if (!f) return;
  let rating = D.review?.rating || 0;
  $$('[data-star]', f).forEach((b) => { b.onclick = () => { rating = +b.dataset.star; $$('[data-star]', f).forEach((x) => x.classList.toggle('on', +x.dataset.star <= rating)); }; });
  f.onsubmit = guard(async (e) => {
    e.preventDefault();
    await api(`${base}/review`, { method: 'POST', body: { rating, text: f.text.value } });
    toast('Hvala! Trener će pregledati recenziju'); load();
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
