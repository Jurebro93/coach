export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function api(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `Greška ${res.status}`); e.status = res.status; throw e; }
  return data;
}

// ---- vrijeme (zidno vrijeme "YYYY-MM-DDTHH:mm") ----
const pad = (n) => String(n).padStart(2, '0');
export const toMs = (s) => { const [d, t = '00:00'] = s.split('T'); const [y, m, dd] = d.split('-').map(Number); const [hh, mi] = t.split(':').map(Number); return Date.UTC(y, m - 1, dd, hh, mi); };
export const fromMs = (ms) => new Date(ms).toISOString().slice(0, 16);
export const addDays = (d, n) => fromMs(toMs(d) + n * 864e5).slice(0, 10);
export const addMinutes = (s, n) => fromMs(toMs(s) + n * 6e4);
export const weekday = (d) => { const x = new Date(toMs(d)).getUTCDay(); return x === 0 ? 7 : x; };
export const weekStart = (d) => addDays(d.slice(0, 10), 1 - weekday(d.slice(0, 10)));
export const minutesOf = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
export const hhmm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

export const DAYS = ['', 'Ponedjeljak', 'Utorak', 'Srijeda', 'Četvrtak', 'Petak', 'Subota', 'Nedjelja'];
export const DAYS_SHORT = ['', 'Pon', 'Uto', 'Sri', 'Čet', 'Pet', 'Sub', 'Ned'];
export const MONTHS = ['siječnja', 'veljače', 'ožujka', 'travnja', 'svibnja', 'lipnja', 'srpnja', 'kolovoza', 'rujna', 'listopada', 'studenoga', 'prosinca'];
export const dmy = (d) => { const [, m, dd] = d.slice(0, 10).split('-').map(Number); return `${dd}.${m}.`; };
export const fmtSlot = (s) => `${DAYS_SHORT[weekday(s)]} ${dmy(s)} u ${s.slice(11, 16)}`;
export const fmtLong = (s) => { const [, m, dd] = s.slice(0, 10).split('-').map(Number); return `${DAYS[weekday(s)]}, ${dd}. ${MONTHS[m - 1]} u ${s.slice(11, 16)}`; };
export const money = (n) => `${(Math.round(n * 100) / 100).toLocaleString('hr-HR', { maximumFractionDigits: 2 })} €`;
export const pct = (x) => `${Math.round(x * 100)}%`;

export function relTime(from, to) {
  const min = Math.round((toMs(to) - toMs(from)) / 6e4);
  if (min < 0) return 'prošlo';
  if (min < 60) return `za ${min} min`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `za ${hrs} h`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'sutra' : `za ${days} dana`;
}

export const STATUS = {
  draft: ['Nacrt', 'draft'], scheduled: ['Zakazano', 'scheduled'], completed: ['Odrađeno', 'completed'],
  cancelled: ['Otkazano', 'cancelled'], late_cancelled: ['Kasno otkazano', 'late'], no_show: ['Nije došao/la', 'noshow'],
};
export const statusChip = (s) => `<span class="chip st-${STATUS[s][1]}">${STATUS[s][0]}</span>`;

export function hue(id) { let x = 0; for (const c of id) x = (x * 31 + c.charCodeAt(0)) % 360; return x; }

// ---- toast & modal ----
export function toast(msg, kind = 'ok') {
  let box = $('#toasts');
  if (!box) { box = h('<div id="toasts"></div>'); document.body.append(box); }
  const t = h(`<div class="toast ${kind}">${esc(msg)}</div>`);
  box.append(t);
  setTimeout(() => t.classList.add('out'), 3200);
  setTimeout(() => t.remove(), 3700);
}

export function modal(title, bodyHtml, { wide = false } = {}) {
  const el = h(`<div class="modal-bg"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
    <header><h3>${esc(title)}</h3><button class="icon close" aria-label="Zatvori">✕</button></header>
    <div class="modal-body">${bodyHtml}</div></div></div>`);
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  $('.close', el).onclick = close;
  document.body.append(el);
  return { el, close, body: $('.modal-body', el) };
}

export const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, 'err'); } };

/** Odabir slobodnih termina grupiranih po danu. Vraća element i getter odabranih. */
export function slotPicker(slots, { max = 3, single = false } = {}) {
  const chosen = new Set();
  const byDay = {};
  for (const s of slots) (byDay[s.slice(0, 10)] ||= []).push(s);
  const el = h(`<div class="slot-picker">${Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => `
    <div class="slot-day"><div class="slot-day-name">${DAYS_SHORT[weekday(d)]} ${dmy(d)}</div>
    <div class="slot-list">${list.map((s) => `<button type="button" class="slot" data-s="${s}">${s.slice(11, 16)}</button>`).join('')}</div></div>`).join('')
    : '<p class="muted">Nema slobodnih termina u ovom razdoblju.</p>'}</div>`);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.slot'); if (!b) return;
    const s = b.dataset.s;
    if (single) { chosen.clear(); $$('.slot.on', el).forEach((x) => x.classList.remove('on')); }
    if (chosen.has(s)) { chosen.delete(s); b.classList.remove('on'); }
    else if (chosen.size < max) { chosen.add(s); b.classList.add('on'); }
    else toast(`Najviše ${max} termina`, 'err');
  });
  return { el, get: () => [...chosen].sort() };
}

export function waLink(phone, text) {
  const p = (phone || '').replace(/[^\d]/g, '');
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}
