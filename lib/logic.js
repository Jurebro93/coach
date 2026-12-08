import {
  addDays, addMinutes, dateOf, hoursBetween, minutesOf, hhmm, nowLocal,
  timeOf, toMs, weekStart, weekday,
} from './time.js';
import { newId } from './store.js';

export class AppError extends Error {}
const fail = (msg) => { throw new AppError(msg); };

// Statusi termina:
//  draft          – nacrt, vidi ga samo trener (prije objave tjedna)
//  scheduled      – objavljen, klijent ga vidi i ima ga u kalendaru
//  completed      – odrađen
//  cancelled      – otkazan na vrijeme (ne naplaćuje se, termin se oslobađa)
//  late_cancelled – otkazan prekasno (naplaćuje se po pravilima, termin se oslobađa)
//  no_show        – klijent nije došao (naplaćuje se)
export const OCCUPYING = new Set(['draft', 'scheduled', 'completed', 'no_show']);
export const VISIBLE_TO_CLIENT = new Set(['scheduled', 'completed', 'cancelled', 'late_cancelled', 'no_show']);

const DAY_NAMES = ['', 'Pon', 'Uto', 'Sri', 'Čet', 'Pet', 'Sub', 'Ned'];
export function fmt(start) {
  const [, m, d] = dateOf(start).split('-');
  return `${DAY_NAMES[weekday(dateOf(start))]} ${Number(d)}.${Number(m)}. u ${timeOf(start)}`;
}

export const now = (db) => nowLocal(db.settings.timezone);
export const clientById = (db, id) => db.clients.find((c) => c.id === id) || fail('Nepoznat klijent');
export const sessionById = (db, id) => db.sessions.find((s) => s.id === id) || fail('Nepoznat termin');
export const requestById = (db, id) => db.requests.find((r) => r.id === id) || fail('Nepoznat zahtjev');

export function notify(db, to, text, extra = {}) {
  db.notifications.push({ id: newId(), to, text, createdAt: now(db), read: false, ...extra });
}

const overlaps = (aStart, aDur, bStart, bDur) =>
  toMs(aStart) < toMs(bStart) + bDur * 60000 && toMs(bStart) < toMs(aStart) + aDur * 60000;

export function conflicts(db, start, duration, excludeId = null) {
  const cap = db.settings.capacityPerSlot || 1;
  const hits = db.sessions.filter((s) => s.id !== excludeId && OCCUPYING.has(s.status)
    && overlaps(start, duration, s.start, s.duration));
  return hits.length >= cap ? hits : [];
}

export function sessionsInWeek(db, week) {
  const from = toMs(week), to = toMs(addDays(week, 7));
  return db.sessions.filter((s) => toMs(s.start) >= from && toMs(s.start) < to);
}

/** Je li vrijeme unutar radnog vremena trenera. */
export function withinWorkingHours(db, start, duration) {
  const ranges = db.settings.workingHours[weekday(dateOf(start))] || [];
  const a = minutesOf(timeOf(start)), b = a + duration;
  return ranges.some(([s, e]) => a >= minutesOf(s) && b <= minutesOf(e));
}

/** Slobodni termini od datuma `from` kroz `days` dana. */
export function freeSlots(db, from, days = 7, { duration, excludeId = null, minNoticeHours } = {}) {
  const st = db.settings;
  const dur = duration || st.defaultDuration;
  const notice = minNoticeHours ?? st.minNoticeHours;
  const n = now(db);
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    if ((st.blockedDates || []).includes(date)) continue;
    for (const [s, e] of st.workingHours[weekday(date)] || []) {
      for (let m = minutesOf(s); m + dur <= minutesOf(e); m += st.slotStep) {
        const start = `${date}T${hhmm(m)}`;
        if (hoursBetween(n, start) < notice) continue;
        if (conflicts(db, start, dur, excludeId).length) continue;
        out.push(start);
      }
    }
  }
  return out;
}

// ---------- Planiranje tjedna ----------

export function generateWeek(db, week) {
  week = weekStart(week);
  const n = now(db);
  const created = [], skipped = [];
  const activeClients = new Set(db.clients.filter((c) => c.active).map((c) => c.id));
  const recs = db.recurring.filter((r) => activeClients.has(r.clientId))
    .sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time));
  for (const r of recs) {
    const start = `${addDays(week, r.weekday - 1)}T${r.time}`;
    const client = clientById(db, r.clientId);
    if (toMs(start) < toMs(n)) { skipped.push({ start, client: client.name, reason: 'u prošlosti' }); continue; }
    if ((db.settings.blockedDates || []).includes(dateOf(start))) { skipped.push({ start, client: client.name, reason: 'neradni dan' }); continue; }
    if (db.sessions.some((s) => s.clientId === r.clientId && s.start === start)) {
      skipped.push({ start, client: client.name, reason: 'već postoji' }); continue;
    }
    const clash = conflicts(db, start, r.duration);
    if (clash.length) {
      skipped.push({ start, client: client.name, reason: `preklapa se s: ${clash.map((c) => clientById(db, c.clientId).name).join(', ')}` });
      continue;
    }
    const s = makeSession(db, { clientId: r.clientId, start, duration: r.duration, status: 'draft', source: 'recurring' });
    created.push(s);
  }
  return { created, skipped };
}

export function makeSession(db, { clientId, start, duration, status = 'scheduled', source = 'manual', note = '' }) {
  const client = clientById(db, clientId);
  const s = {
    id: newId(), clientId, start, duration: duration || db.settings.defaultDuration,
    status, source, note, price: client.price, seq: 0, createdAt: now(db),
  };
  db.sessions.push(s);
  return s;
}

export function publishWeek(db, week) {
  week = weekStart(week);
  const drafts = sessionsInWeek(db, week).filter((s) => s.status === 'draft');
  const byClient = new Map();
  for (const s of drafts) {
    s.status = 'scheduled'; s.seq++;
    if (!byClient.has(s.clientId)) byClient.set(s.clientId, []);
    byClient.get(s.clientId).push(s);
  }
  for (const [clientId, list] of byClient) {
    list.sort((a, b) => a.start.localeCompare(b.start));
    notify(db, clientId, `Raspored za tjedan od ${fmt(week + 'T00:00').split(' u ')[0]}: ${list.map((s) => fmt(s.start)).join(', ')}`);
  }
  db.publishedWeeks = [...new Set([...(db.publishedWeeks || []), week])];
  return { published: drafts.length, clients: byClient.size };
}

export function completePast(db) {
  const n = toMs(now(db));
  let count = 0;
  for (const s of db.sessions) {
    if (s.status === 'scheduled' && toMs(s.start) + s.duration * 60000 <= n) { s.status = 'completed'; count++; }
  }
  return count;
}

// ---------- Otkazivanja i promjene ----------

function offerFreedSlot(db, session, exceptClientId) {
  if (toMs(session.start) < toMs(now(db))) return;
  for (const c of db.clients) {
    if (c.active && c.wantsExtra && c.id !== exceptClientId) {
      notify(db, c.id, `Oslobodio se termin ${fmt(session.start)} – možeš ga zatražiti.`, { slot: session.start });
    }
  }
}

export function cancelSession(db, session, { by, reason = '' }) {
  if (!['scheduled', 'draft'].includes(session.status)) fail('Termin se ne može otkazati');
  const st = db.settings;
  const hrs = hoursBetween(now(db), session.start);
  if (hrs < 0) fail('Termin je već prošao');
  const client = clientById(db, session.clientId);
  const late = by === 'client' && hrs < st.lateCancelHours;
  session.status = late ? 'late_cancelled' : 'cancelled';
  session.cancelReason = reason;
  session.cancelledBy = by;
  session.cancelledAt = now(db);
  session.seq++;
  for (const r of db.requests) {
    if (r.status === 'pending' && r.sessionId === session.id) r.status = 'withdrawn';
  }
  if (by === 'client') {
    notify(db, 'trainer', `${client.name} je otkazao/la ${fmt(session.start)}${late ? ` (kasno otkazivanje – naplata ${st.lateCancelChargePct}%)` : ''}${reason ? `: „${reason}”` : ''}`);
  } else {
    notify(db, client.id, `${st.trainerName} je otkazao trening ${fmt(session.start)}${reason ? `: „${reason}”` : ''}`);
  }
  offerFreedSlot(db, session, client.id);
  return { late, charge: late ? chargeOf(db, session) : 0 };
}

export function moveSession(db, session, start, { duration } = {}) {
  const dur = duration || session.duration;
  const clash = conflicts(db, start, dur, session.id);
  if (clash.length) fail(`Termin ${fmt(start)} je zauzet`);
  const old = session.start;
  session.start = start; session.duration = dur; session.seq++;
  for (const r of db.requests) {
    if (r.status === 'pending' && r.sessionId === session.id) r.status = 'withdrawn';
  }
  return old;
}

export function createRequest(db, { type, clientId, sessionId = null, slots, note = '' }) {
  if (!['reschedule', 'extra', 'proposal'].includes(type)) fail('Nepoznata vrsta zahtjeva');
  if (!Array.isArray(slots) || !slots.length) fail('Odaberi barem jedan termin');
  const client = clientById(db, clientId);
  let session = null;
  if (type !== 'extra') {
    session = sessionById(db, sessionId);
    if (session.clientId !== clientId) fail('Termin ne pripada klijentu');
    if (!['scheduled', 'draft'].includes(session.status)) fail('Termin nije aktivan');
  }
  if (session && slots.includes(session.start)) fail('Odaberi termin različit od sadašnjeg');
  const dur = session ? session.duration : db.settings.defaultDuration;
  for (const s of slots) if (conflicts(db, s, dur, session?.id).length) fail(`Termin ${fmt(s)} više nije slobodan`);
  const r = { id: newId(), type, clientId, sessionId, slots: [...new Set(slots)].sort(), note, status: 'pending', createdAt: now(db) };
  db.requests.push(r);
  if (type === 'proposal') {
    notify(db, clientId, `${db.settings.trainerName} predlaže premještanje treninga ${fmt(session.start)} na: ${r.slots.map(fmt).join(' / ')}`, { requestId: r.id });
  } else if (type === 'reschedule') {
    notify(db, 'trainer', `${client.name} traži premještanje ${fmt(session.start)} → ${r.slots.map(fmt).join(' / ')}`, { requestId: r.id });
  } else {
    notify(db, 'trainer', `${client.name} traži dodatni trening: ${r.slots.map(fmt).join(' / ')}`, { requestId: r.id });
  }
  return r;
}

/** actor: 'trainer' | 'client'. action: accept | decline | withdraw */
export function resolveRequest(db, req, { actor, action, slot, message = '' }) {
  if (req.status !== 'pending') fail('Zahtjev je već riješen');
  const client = clientById(db, req.clientId);
  const isOwner = (req.type === 'proposal') === (actor === 'trainer');
  if (action === 'withdraw') {
    if (!isOwner) fail('Samo autor može povući zahtjev');
    req.status = 'withdrawn';
    return req;
  }
  if (isOwner) fail('Na ovaj zahtjev odgovara druga strana');
  if (action === 'decline') {
    req.status = 'declined'; req.response = message;
    const who = actor === 'trainer' ? db.settings.trainerName : client.name;
    notify(db, actor === 'trainer' ? client.id : 'trainer', `${who} je odbio/la zahtjev${message ? `: „${message}”` : ''}`);
    return req;
  }
  if (action !== 'accept') fail('Nepoznata akcija');
  slot = slot || (req.slots.length === 1 ? req.slots[0] : null);
  if (!slot || !req.slots.includes(slot)) fail('Odaberi jedan od ponuđenih termina');
  if (req.type === 'extra') {
    if (conflicts(db, slot, db.settings.defaultDuration).length) fail(`Termin ${fmt(slot)} više nije slobodan`);
    const s = makeSession(db, { clientId: client.id, start: slot, status: 'scheduled', source: 'extra' });
    req.resultSessionId = s.id;
    notify(db, client.id, `Potvrđen dodatni trening ${fmt(slot)} 💪`);
  } else {
    const s = sessionById(db, req.sessionId);
    const old = moveSession(db, s, slot);
    if (req.type === 'reschedule') notify(db, client.id, `Trening premješten: ${fmt(old)} → ${fmt(slot)}`);
    else notify(db, 'trainer', `${client.name} je prihvatio/la premještanje ${fmt(old)} → ${fmt(slot)}`);
    offerFreedSlot(db, { start: old }, client.id);
  }
  req.status = 'accepted'; req.chosenSlot = slot; req.resolvedAt = now(db);
  // ostali zahtjevi koji traže isti termin postaju neizvedivi – trener ih vidi kao konflikt
  return req;
}

// ---------- Novac i statistika ----------

export function chargeOf(db, s) {
  const st = db.settings;
  switch (s.status) {
    case 'completed': return s.price;
    case 'late_cancelled': return Math.round(s.price * st.lateCancelChargePct) / 100;
    case 'no_show': return Math.round(s.price * st.noShowChargePct) / 100;
    default: return 0;
  }
}

export function balanceOf(db, clientId) {
  const n = toMs(now(db));
  const charged = db.sessions.filter((s) => s.clientId === clientId && toMs(s.start) <= n)
    .reduce((a, s) => a + chargeOf(db, s) + (s.status === 'scheduled' ? s.price : 0), 0);
  const paid = db.payments.filter((p) => p.clientId === clientId).reduce((a, p) => a + p.amount, 0);
  return { charged, paid, balance: Math.round((paid - charged) * 100) / 100 };
}

function totals(db, list) {
  const t = { earned: 0, planned: 0, lost: 0, sessions: 0, completed: 0, cancelled: 0, lateCancelled: 0, noShow: 0, hours: 0 };
  for (const s of list) {
    const c = chargeOf(db, s);
    t.earned += c;
    if (s.status === 'scheduled' || s.status === 'draft') { t.planned += s.price; t.sessions++; t.hours += s.duration / 60; }
    if (s.status === 'completed') { t.completed++; t.sessions++; t.hours += s.duration / 60; }
    if (s.status === 'cancelled') { t.cancelled++; t.lost += s.price; }
    if (s.status === 'late_cancelled') { t.lateCancelled++; t.lost += s.price - c; }
    if (s.status === 'no_show') { t.noShow++; }
  }
  t.forecast = t.earned + t.planned;
  return t;
}

export function capacitySlots(db, week) {
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(week, i);
    if ((db.settings.blockedDates || []).includes(date)) continue;
    for (const [s, e] of db.settings.workingHours[weekday(date)] || []) {
      n += Math.floor((minutesOf(e) - minutesOf(s)) / db.settings.defaultDuration);
    }
  }
  return n;
}

export function stats(db, week) {
  week = weekStart(week || dateOf(now(db)));
  const st = db.settings;
  const w = totals(db, sessionsInWeek(db, week));
  const cap = capacitySlots(db, week);
  w.capacity = cap;
  w.utilization = cap ? w.sessions / cap : 0;

  const month = week.slice(0, 7);
  const m = totals(db, db.sessions.filter((s) => s.start.startsWith(month)));

  const history = [];
  for (let i = -7; i <= 1; i++) {
    const wk = addDays(week, i * 7);
    const t = totals(db, sessionsInWeek(db, wk));
    history.push({ week: wk, earned: t.earned, planned: t.planned, lost: t.lost, sessions: t.sessions });
  }

  const since = toMs(addDays(week, -56));
  const clients = db.clients.map((c) => {
    const list = db.sessions.filter((s) => s.clientId === c.id && toMs(s.start) >= since && s.status !== 'draft');
    const t = totals(db, list);
    const booked = list.length;
    const cancels = t.cancelled + t.lateCancelled + t.noShow;
    return {
      clientId: c.id, name: c.name, booked, ...t,
      cancelRate: booked ? cancels / booked : 0,
      attendance: t.completed + cancels ? t.completed / (t.completed + cancels) : null,
      ...balanceOf(db, c.id),
    };
  });

  const gap = Math.max(0, st.goals.weeklyRevenue - w.forecast);
  const avgPrice = db.clients.length ? db.clients.reduce((a, c) => a + c.price, 0) / db.clients.length : 30;
  return {
    week, weekTotals: w, monthTotals: m, month, history, clients,
    goals: st.goals,
    insights: insights(db, week, w, clients, gap, avgPrice),
  };
}

function insights(db, week, w, clients, gap, avgPrice) {
  const out = [];
  const free = freeSlots(db, week, 7, { minNoticeHours: 0 });
  if (gap > 0) {
    out.push(`Do tjednog cilja fali ${gap.toFixed(0)} € ≈ ${Math.ceil(gap / avgPrice)} treninga. Slobodnih termina ovaj tjedan: ${free.length}.`);
  } else {
    out.push('Tjedni cilj zarade je dostignut ili planiran. 🎯');
  }
  const flaky = clients.filter((c) => c.booked >= 4 && c.cancelRate >= 0.25).sort((a, b) => b.cancelRate - a.cancelRate);
  for (const c of flaky.slice(0, 3)) {
    out.push(`${c.name} otkazuje ${(c.cancelRate * 100).toFixed(0)}% termina u zadnjih 8 tjedana – razmisli o fleksibilnom rasporedu ili strožim pravilima.`);
  }
  const debt = clients.filter((c) => c.balance < 0).sort((a, b) => a.balance - b.balance);
  if (debt.length) out.push(`Neplaćeno: ${debt.slice(0, 4).map((c) => `${c.name} ${(-c.balance).toFixed(0)} €`).join(', ')}.`);
  const extra = db.clients.filter((c) => c.active && c.wantsExtra).length;
  if (free.length && extra) out.push(`${extra} klijent(a) želi dodatne termine – pošalji im slobodne termine.`);
  return out;
}
