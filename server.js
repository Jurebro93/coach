import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, newId, newToken } from './lib/store.js';
import { seed, defaultLanding } from './lib/seed.js';
import { buildCalendar } from './lib/ics.js';
import { addDays, dateOf, weekStart } from './lib/time.js';
import * as L from './lib/logic.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const store = await createStore({ file: process.env.DB_FILE || path.join(ROOT, 'data', 'db.json'), databaseUrl: process.env.DATABASE_URL }, seed);
const db = () => store.db;

// ---------- mini router ----------
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new L.AppError('Neispravan JSON')); } });
  });
}

const requireTrainer = (req) => {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!t || t !== db().settings.trainerToken) { const e = new L.AppError('Nisi prijavljen'); e.status = 401; throw e; }
};
const clientByToken = (token) => {
  const c = db().clients.find((x) => x.token === token && x.active);
  if (!c) { const e = new L.AppError('Link nije važeći'); e.status = 404; throw e; }
  return c;
};
const isDateTime = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const check = (cond, msg) => { if (!cond) throw new L.AppError(msg); };

// ---------- javno: web stranica (landing) ----------
// Javno je samo ono što trener sam upiše za stranicu, paketi i odobrene recenzije.
// Nikakvi podaci o klijentima, terminima ni linkovi.
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const landingOf = (st) => ({ ...defaultLanding(), ...(st.landing || {}) });
const shortName = (name) => { const [f, l] = String(name).trim().split(/\s+/); return l ? `${f} ${l[0]}.` : f; };

route('GET', '/api/public', (req, res) => {
  const d = db();
  const st = d.settings;
  json(res, 200, {
    trainerName: st.trainerName,
    landing: landingOf(st),
    packages: (st.packages || []).map(({ name, sessions, price, validDays }) => ({ name, sessions, price, validDays })),
    rules: { lateCancelHours: st.lateCancelHours, lateCancelChargePct: st.lateCancelChargePct },
    reviews: (d.reviews || []).filter((r) => r.status === 'approved')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12)
      .map((r) => ({ name: r.name, rating: r.rating, text: r.text, date: r.createdAt.slice(0, 10) })),
  });
});

// Upit potencijalnog klijenta s web stranice
const leadHits = new Map(); // ip → [vremena]
route('POST', '/api/leads', async (req, res, p, b) => {
  if (b.website) return json(res, 201, { ok: true }); // zamka za botove
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const t = Date.now();
  const hits = (leadHits.get(ip) || []).filter((x) => t - x < 3600e3);
  check(hits.length < 5, 'Previše upita – pokušaj kasnije ili se javi izravno');
  const lead = { name: str(b.name, 80), contact: str(b.contact, 60), goal: str(b.goal, 200), times: str(b.times, 200), message: str(b.message, 1000) };
  check(lead.name.length >= 2, 'Upiši ime');
  check(lead.contact.length >= 6, 'Upiši broj mobitela ili e-mail');
  const d = db();
  d.leads ||= [];
  check(d.leads.filter((l) => l.status === 'new').length < 300, 'Trenutno nije moguće poslati upit');
  hits.push(t); leadHits.set(ip, hits);
  Object.assign(lead, { id: newId(), status: 'new', createdAt: L.now(d) });
  d.leads.push(lead);
  L.notify(d, 'trainer', `Novi upit s web stranice: ${lead.name} (${lead.contact})`, { leadId: lead.id });
  store.save();
  json(res, 201, { ok: true });
});

// ---------- prijedlozi (feedback) ----------
route('GET', '/api/feedback', (req, res) => {
  requireTrainer(req);
  json(res, 200, (db().feedback || []).slice().reverse());
});

route('POST', '/api/feedback', async (req, res, p, b) => {
  requireTrainer(req);
  const text = String(b.text || '').trim();
  check(text.length >= 3, 'Napiši prijedlog');
  check(text.length <= 5000, 'Prijedlog je predug');
  const d = db();
  d.feedback ||= [];
  const f = { id: newId(), text, createdAt: L.now(d) };
  d.feedback.push(f);
  store.save();
  console.log(`Novi prijedlog: ${text.slice(0, 200)}`);
  json(res, 201, f);
});

// ---------- auth ----------
route('POST', '/api/login', async (req, res, p, body) => {
  check(String(body.pin) === String(db().settings.trainerPin), 'Pogrešan PIN');
  json(res, 200, { token: db().settings.trainerToken });
});

// ---------- trener ----------
route('GET', '/api/db', (req, res) => {
  requireTrainer(req);
  const d = db();
  json(res, 200, {
    now: L.now(d), settings: { ...d.settings, trainerPin: undefined },
    clients: d.clients.map((c) => {
      const pkg = L.activePackage(d, c.id);
      return { ...c, ...L.balanceOf(d, c.id), nextPayment: L.nextPayment(d, c.id), activePackage: pkg ? { ...pkg, ...L.packageUsage(d, pkg) } : null };
    }),
    clientPackages: d.clientPackages || [],
    leads: (d.leads || []).slice(-100).reverse(),
    reviews: (d.reviews || []).slice().reverse(),
    recurring: d.recurring, sessions: d.sessions, requests: d.requests, payments: d.payments,
    notifications: d.notifications.filter((n) => n.to === 'trainer').slice(-50).reverse(),
    publishedWeeks: d.publishedWeeks,
  });
});

route('GET', '/api/stats', (req, res, p, body, q) => {
  requireTrainer(req);
  json(res, 200, L.stats(db(), q.get('week') || undefined));
});

route('GET', '/api/free', (req, res, p, body, q) => {
  requireTrainer(req);
  const from = q.get('from') || dateOf(L.now(db()));
  check(isDate(from), 'Neispravan datum');
  json(res, 200, L.freeSlots(db(), from, Number(q.get('days')) || 7, {
    excludeId: q.get('exclude') || null, minNoticeHours: 0,
    duration: Number(q.get('duration')) || undefined,
  }));
});

route('POST', '/api/sessions', async (req, res, p, b) => {
  requireTrainer(req);
  check(isDateTime(b.start), 'Neispravno vrijeme');
  const d = db();
  const dur = Number(b.duration) || d.settings.defaultDuration;
  const clash = L.conflicts(d, b.start, dur);
  if (clash.length && !b.force) throw new L.AppError(`Preklapa se s: ${clash.map((s) => L.clientById(d, s.clientId).name).join(', ')}`);
  const week = weekStart(dateOf(b.start));
  const published = (d.publishedWeeks || []).includes(week);
  const s = L.makeSession(d, { clientId: b.clientId, start: b.start, duration: dur, status: published ? 'scheduled' : 'draft', source: b.source || 'manual', note: b.note || '' });
  if (b.price !== undefined) s.price = Number(b.price);
  if (published) L.notify(d, s.clientId, `Novi trening: ${L.fmt(s.start)}`);
  store.save();
  json(res, 201, s);
});

route('PATCH', '/api/sessions/:id', async (req, res, p, b) => {
  requireTrainer(req);
  const d = db();
  const s = L.sessionById(d, p.id);
  if (b.start && b.start !== s.start) {
    check(isDateTime(b.start), 'Neispravno vrijeme');
    const old = L.moveSession(d, s, b.start, { duration: Number(b.duration) || undefined });
    if (s.status !== 'draft') L.notify(d, s.clientId, `${d.settings.trainerName} je premjestio trening: ${L.fmt(old)} → ${L.fmt(s.start)}`);
  } else if (b.duration) { s.duration = Number(b.duration); s.seq++; }
  if (b.status) {
    if (b.status === 'cancelled' && ['scheduled', 'draft'].includes(s.status)) {
      L.cancelSession(d, s, { by: 'trainer', reason: b.reason || '' });
    } else {
      check(['scheduled', 'completed', 'cancelled', 'late_cancelled', 'no_show', 'draft'].includes(b.status), 'Neispravan status');
      s.status = b.status; s.seq++;
    }
  }
  if (b.note !== undefined) s.note = String(b.note);
  if (b.price !== undefined) s.price = Number(b.price);
  if (b.clientId && b.clientId !== s.clientId) { L.clientById(d, b.clientId); s.clientId = b.clientId; s.seq++; }
  store.save();
  json(res, 200, s);
});

route('DELETE', '/api/sessions/:id', (req, res, p) => {
  requireTrainer(req);
  const d = db();
  const s = L.sessionById(d, p.id);
  if (s.status === 'scheduled') L.notify(d, s.clientId, `Trening ${L.fmt(s.start)} je uklonjen iz rasporeda.`);
  d.sessions = d.sessions.filter((x) => x.id !== p.id);
  store.save();
  json(res, 200, { ok: true });
});

route('POST', '/api/week/generate', async (req, res, p, b) => {
  requireTrainer(req);
  check(isDate(b.week), 'Neispravan tjedan');
  const r = L.generateWeek(db(), b.week);
  store.save();
  json(res, 200, { created: r.created.length, skipped: r.skipped });
});

route('POST', '/api/week/publish', async (req, res, p, b) => {
  requireTrainer(req);
  check(isDate(b.week), 'Neispravan tjedan');
  const r = L.publishWeek(db(), b.week);
  store.save();
  json(res, 200, r);
});

route('POST', '/api/week/complete-past', (req, res) => {
  requireTrainer(req);
  const n = L.completePast(db());
  store.save();
  json(res, 200, { completed: n });
});

route('POST', '/api/week/copy', async (req, res, p, b) => {
  // kopira sve aktivne termine iz prethodnog tjedna kao nacrte (za klijente bez stalnog rasporeda)
  requireTrainer(req);
  check(isDate(b.week), 'Neispravan tjedan');
  const d = db();
  const to = weekStart(b.week), from = addDays(to, -7);
  let created = 0; const skipped = [];
  for (const s of L.sessionsInWeek(d, from)) {
    if (!['scheduled', 'completed', 'draft'].includes(s.status)) continue;
    const start = `${addDays(dateOf(s.start), 7)}T${s.start.slice(11)}`;
    if (d.sessions.some((x) => x.clientId === s.clientId && x.start === start)) continue;
    if (L.conflicts(d, start, s.duration).length) { skipped.push({ start, client: L.clientById(d, s.clientId).name, reason: 'zauzeto' }); continue; }
    L.makeSession(d, { clientId: s.clientId, start, duration: s.duration, status: 'draft', source: s.source });
    created++;
  }
  store.save();
  json(res, 200, { created, skipped });
});

route('POST', '/api/clients', async (req, res, p, b) => {
  requireTrainer(req);
  check(b.name && String(b.name).trim(), 'Upiši ime');
  const c = { id: newId(), name: String(b.name).trim(), price: Number(b.price) || 30, phone: b.phone || '', email: b.email || '',
    goal: b.goal || '', wantsExtra: !!b.wantsExtra, active: true, token: newToken(), createdAt: L.now(db()) };
  db().clients.push(c);
  store.save();
  json(res, 201, c);
});

route('PATCH', '/api/clients/:id', async (req, res, p, b) => {
  requireTrainer(req);
  const c = L.clientById(db(), p.id);
  for (const k of ['name', 'phone', 'email', 'goal']) if (b[k] !== undefined) c[k] = String(b[k]);
  if (b.price !== undefined) {
    check(Number(b.price) >= 0, 'Neispravna cijena');
    c.price = Number(b.price);
    // nova cijena vrijedi za sve buduće (još neodrađene) treninge tog klijenta
    const n = L.now(db());
    for (const s of db().sessions) if (s.clientId === c.id && ['scheduled', 'draft'].includes(s.status) && s.start > n) s.price = c.price;
  }
  if (b.paymentDay !== undefined) { const v = Number(b.paymentDay); check(v >= 1 && v <= 28, 'Dan uplate mora biti 1–28'); c.paymentDay = v; }
  if (b.wantsExtra !== undefined) c.wantsExtra = !!b.wantsExtra;
  if (b.active !== undefined) c.active = !!b.active;
  if (b.regenerateToken) c.token = newToken();
  store.save();
  json(res, 200, c);
});

route('POST', '/api/recurring', async (req, res, p, b) => {
  requireTrainer(req);
  L.clientById(db(), b.clientId);
  check(Number(b.weekday) >= 1 && Number(b.weekday) <= 7, 'Neispravan dan');
  check(/^\d{2}:\d{2}$/.test(b.time), 'Neispravno vrijeme');
  const r = { id: newId(), clientId: b.clientId, weekday: Number(b.weekday), time: b.time, duration: Number(b.duration) || db().settings.defaultDuration };
  db().recurring.push(r);
  store.save();
  json(res, 201, r);
});

route('DELETE', '/api/recurring/:id', (req, res, p) => {
  requireTrainer(req);
  db().recurring = db().recurring.filter((r) => r.id !== p.id);
  store.save();
  json(res, 200, { ok: true });
});

route('POST', '/api/requests', async (req, res, p, b) => {
  requireTrainer(req);
  const d = db();
  const s = L.sessionById(d, b.sessionId);
  const r = L.createRequest(d, { type: 'proposal', clientId: s.clientId, sessionId: s.id, slots: b.slots, note: b.note || '' });
  store.save();
  json(res, 201, r);
});

route('POST', '/api/requests/:id/resolve', async (req, res, p, b) => {
  requireTrainer(req);
  const r = L.resolveRequest(db(), L.requestById(db(), p.id), { actor: 'trainer', action: b.action, slot: b.slot, message: b.message });
  store.save();
  json(res, 200, r);
});

route('POST', '/api/clients/:id/packages', async (req, res, p, b) => {
  requireTrainer(req);
  const d = db();
  const c = L.clientById(d, p.id);
  if (b.start) check(isDate(b.start), 'Neispravan datum');
  const pk = L.assignPackage(d, c.id, b);
  L.notify(d, c.id, `Aktiviran paket: ${pk.name} – ${pk.sessions} treninga (${pk.price} €), vrijedi do ${pk.end.split('-').reverse().join('.')}.`);
  store.save();
  json(res, 201, pk);
});

route('POST', '/api/client-packages/:id/resolve', async (req, res, p, b) => {
  requireTrainer(req);
  const d = db();
  const pk = (d.clientPackages || []).find((x) => x.id === p.id);
  check(pk, 'Nepoznat paket');
  L.resolvePackage(d, pk, { action: b.action, price: b.price });
  store.save();
  json(res, 200, pk);
});

route('POST', '/api/client-packages/:id/cancel', (req, res, p) => {
  requireTrainer(req);
  const pk = (db().clientPackages || []).find((x) => x.id === p.id);
  check(pk && pk.status === 'active', 'Paket nije aktivan');
  pk.status = 'cancelled'; pk.cancelledAt = L.now(db());
  store.save();
  json(res, 200, pk);
});

route('POST', '/api/leads/:id/convert', (req, res, p) => {
  requireTrainer(req);
  const d = db();
  const l = (d.leads || []).find((x) => x.id === p.id);
  check(l && l.status === 'new', 'Upit nije pronađen');
  const phone = /^[+\d\s()/-]{6,}$/.test(l.contact) ? l.contact : '';
  const email = !phone && l.contact.includes('@') ? l.contact : '';
  const c = { id: newId(), name: l.name, price: landingOf(d.settings).singlePrice || 30, phone, email,
    goal: l.goal, wantsExtra: false, active: true, token: newToken(), createdAt: L.now(d) };
  d.clients.push(c);
  l.status = 'converted'; l.clientId = c.id;
  store.save();
  json(res, 201, c);
});

route('POST', '/api/leads/:id/archive', (req, res, p) => {
  requireTrainer(req);
  const l = (db().leads || []).find((x) => x.id === p.id);
  check(l, 'Upit nije pronađen');
  l.status = 'archived';
  store.save();
  json(res, 200, l);
});

route('POST', '/api/reviews/:id/resolve', (req, res, p, b) => {
  requireTrainer(req);
  const r = (db().reviews || []).find((x) => x.id === p.id);
  check(r, 'Recenzija nije pronađena');
  check(['approve', 'hide'].includes(b.action), 'Nepoznata akcija');
  r.status = b.action === 'approve' ? 'approved' : 'hidden';
  store.save();
  json(res, 200, r);
});

route('POST', '/api/payments', async (req, res, p, b) => {
  requireTrainer(req);
  L.clientById(db(), b.clientId);
  check(Number(b.amount) > 0, 'Iznos mora biti veći od 0');
  const pay = { id: newId(), clientId: b.clientId, amount: Number(b.amount), date: dateOf(L.now(db())), note: b.note || '' };
  db().payments.push(pay);
  store.save();
  json(res, 201, pay);
});

route('PATCH', '/api/settings', async (req, res, p, b) => {
  requireTrainer(req);
  const st = db().settings;
  for (const k of ['trainerName', 'location']) if (b[k] !== undefined) st[k] = String(b[k]);
  for (const k of ['lateCancelHours', 'lateCancelChargePct', 'noShowChargePct', 'minNoticeHours', 'defaultDuration', 'slotStep', 'reminderMinutes', 'capacityPerSlot']) {
    if (b[k] !== undefined) { check(Number(b[k]) >= 0, `Neispravno: ${k}`); st[k] = Number(b[k]); }
  }
  if (b.goals) for (const k of ['weeklyRevenue', 'monthlyRevenue', 'weeklySessions']) if (b.goals[k] !== undefined) st.goals[k] = Number(b.goals[k]);
  if (b.workingHours) st.workingHours = b.workingHours;
  if (b.paymentDay !== undefined) { const v = Number(b.paymentDay); check(v >= 1 && v <= 28, 'Dan uplate mora biti 1–28'); st.paymentDay = v; }
  if (b.packages) {
    check(Array.isArray(b.packages), 'Neispravni paketi');
    st.packages = b.packages.map((x) => {
      // bez popusta: cijena paketa = broj treninga × cijena treninga
      const unit = landingOf(st).singlePrice || 30;
      const pk = { id: x.id || newId(), name: String(x.name || '').trim(), sessions: Number(x.sessions), validDays: Number(x.validDays) || 30 };
      pk.price = pk.sessions * unit;
      check(pk.name && pk.sessions > 0 && pk.price >= 0, 'Paket treba naziv, broj treninga i cijenu');
      return pk;
    });
  }
  if (b.landing) {
    const l = b.landing, cur = landingOf(st);
    st.landing = {
      ...cur,
      ...Object.fromEntries(['headline', 'about', 'phone', 'location', 'instagram'].filter((k) => l[k] !== undefined)
        .map((k) => [k, str(l[k], k === 'about' ? 1500 : 120)])),
    };
    if (l.singlePrice !== undefined) { check(Number(l.singlePrice) >= 0, 'Neispravna cijena'); st.landing.singlePrice = Number(l.singlePrice); }
    if (Array.isArray(l.services)) st.landing.services = l.services.slice(0, 12).map((x) => ({ name: str(x.name, 80), desc: str(x.desc, 300) })).filter((x) => x.name);
  }
  if (b.blockedDates) st.blockedDates = b.blockedDates.filter(isDate);
  if (b.pin) st.trainerPin = String(b.pin);
  store.save();
  json(res, 200, { ...st, trainerPin: undefined });
});

route('POST', '/api/reset', async (req, res, p, b) => {
  // demo: vrati demo podatke; empty: zadrži postavke, obriši klijente i termine (početak prave upotrebe)
  requireTrainer(req);
  const d = db();
  check(['demo', 'empty'].includes(b.mode), 'Nepoznat način');
  const keep = { trainerPin: d.settings.trainerPin, trainerToken: d.settings.trainerToken, calendarToken: d.settings.calendarToken };
  const next = b.mode === 'demo' ? seed() : { ...d, clients: [], recurring: [], sessions: [], requests: [], payments: [], notifications: [], publishedWeeks: [], clientPackages: [] };
  Object.assign(next.settings, keep);
  next.feedback = d.feedback || []; // prijedlozi se nikad ne brišu
  next.settings.landing = d.settings.landing; // tekst web stranice ostaje
  next.leads = [...(b.mode === 'demo' ? next.leads || [] : []), ...(d.leads || []).filter((l) => !l.demo)]; // pravi upiti ostaju
  next.reviews = b.mode === 'demo' ? [] : (d.reviews || []).filter((r) => next.clients.some((c) => c.id === r.clientId));
  store.replace(next);
  json(res, 200, { ok: true });
});

route('POST', '/api/trainer-link/regenerate', (req, res) => {
  // novi tajni trenerski link; stari prestaje raditi
  requireTrainer(req);
  db().settings.trainerToken = newToken();
  store.save();
  json(res, 200, { token: db().settings.trainerToken });
});

route('POST', '/api/notifications/read', (req, res) => {
  requireTrainer(req);
  for (const n of db().notifications) if (n.to === 'trainer') n.read = true;
  store.save();
  json(res, 200, { ok: true });
});

// ---------- klijent (pristup preko osobnog linka) ----------
function clientView(c) {
  const d = db();
  const n = L.now(d);
  const sessions = d.sessions.filter((s) => s.clientId === c.id && L.VISIBLE_TO_CLIENT.has(s.status))
    .sort((a, b) => a.start.localeCompare(b.start));
  const monthStr = n.slice(0, 7);
  const thisMonth = sessions.filter((s) => s.start.startsWith(monthStr) && s.status === 'completed').length;
  let streak = 0;
  for (const s of sessions.filter((x) => x.start < n).reverse()) {
    if (s.status === 'completed') streak++; else if (s.status !== 'cancelled') break;
  }
  const st = d.settings;
  return {
    now: n,
    client: { id: c.id, name: c.name, goal: c.goal, wantsExtra: c.wantsExtra, price: c.price },
    trainer: { name: st.trainerName, location: st.location, lateCancelHours: st.lateCancelHours,
      lateCancelChargePct: st.lateCancelChargePct, minNoticeHours: st.minNoticeHours, defaultDuration: st.defaultDuration },
    upcoming: sessions.filter((s) => s.start >= n.slice(0, 10)),
    past: sessions.filter((s) => s.start < n.slice(0, 10)).slice(-12).reverse(),
    requests: d.requests.filter((r) => r.clientId === c.id).slice(-20).reverse(),
    notifications: d.notifications.filter((x) => x.to === c.id).slice(-20).reverse(),
    stats: { thisMonth, streak, ...L.balanceOf(d, c.id), total: sessions.filter((s) => s.status === 'completed').length },
    review: (() => { const r = (d.reviews || []).find((x) => x.clientId === c.id); return r ? { rating: r.rating, text: r.text, status: r.status } : null; })(),
    billing: (() => {
      const pkg = L.activePackage(d, c.id);
      return {
        price: c.price,
        nextPayment: L.nextPayment(d, c.id),
        activePackage: pkg ? { ...pkg, ...L.packageUsage(d, pkg) } : null,
        requested: L.packagesOf(d, c.id).find((x) => x.status === 'requested') || null,
        // ponuda paketa s cijenom za ovog klijenta
        packages: (st.packages || []).map((t) => {
          const price = L.priceForClient(d, c, t);
          return { ...t, price, perSession: c.price };
        }),
      };
    })(),
  };
}

route('GET', '/api/c/:token', (req, res, p) => json(res, 200, clientView(clientByToken(p.token))));

route('GET', '/api/c/:token/free', (req, res, p, b, q) => {
  clientByToken(p.token);
  const from = q.get('from') || dateOf(L.now(db()));
  check(isDate(from), 'Neispravan datum');
  json(res, 200, L.freeSlots(db(), from, Math.min(Number(q.get('days')) || 7, 21), { excludeId: q.get('exclude') || null }));
});

route('POST', '/api/c/:token/sessions/:id/cancel', async (req, res, p, b) => {
  const c = clientByToken(p.token);
  const s = L.sessionById(db(), p.id);
  check(s.clientId === c.id && s.status === 'scheduled', 'Termin se ne može otkazati');
  const r = L.cancelSession(db(), s, { by: 'client', reason: b.reason || '' });
  store.save();
  json(res, 200, r);
});

route('POST', '/api/c/:token/requests', async (req, res, p, b) => {
  const c = clientByToken(p.token);
  check(['reschedule', 'extra'].includes(b.type), 'Neispravan zahtjev');
  if (b.sessionId) check(L.sessionById(db(), b.sessionId).status === 'scheduled', 'Termin nije aktivan');
  for (const s of b.slots || []) check(isDateTime(s), 'Neispravno vrijeme');
  const r = L.createRequest(db(), { type: b.type, clientId: c.id, sessionId: b.sessionId || null, slots: b.slots, note: b.note || '' });
  store.save();
  json(res, 201, r);
});

route('POST', '/api/c/:token/requests/:id/resolve', async (req, res, p, b) => {
  const c = clientByToken(p.token);
  const r = L.requestById(db(), p.id);
  check(r.clientId === c.id, 'Nepoznat zahtjev');
  L.resolveRequest(db(), r, { actor: 'client', action: b.action, slot: b.slot, message: b.message });
  store.save();
  json(res, 200, r);
});

route('POST', '/api/c/:token/packages', async (req, res, p, b) => {
  const c = clientByToken(p.token);
  const pk = L.requestPackage(db(), c.id, b.packageId);
  store.save();
  json(res, 201, pk);
});

route('POST', '/api/c/:token/packages/:id/withdraw', (req, res, p) => {
  const c = clientByToken(p.token);
  const pk = (db().clientPackages || []).find((x) => x.id === p.id && x.clientId === c.id);
  check(pk && pk.status === 'requested', 'Zahtjev se ne može povući');
  pk.status = 'withdrawn';
  store.save();
  json(res, 200, pk);
});

route('POST', '/api/c/:token/review', async (req, res, p, b) => {
  const c = clientByToken(p.token);
  const rating = Number(b.rating);
  const text = str(b.text, 600);
  check(rating >= 1 && rating <= 5, 'Odaberi ocjenu');
  check(text.length >= 10, 'Napiši barem jednu rečenicu');
  const d = db();
  d.reviews ||= [];
  let r = d.reviews.find((x) => x.clientId === c.id);
  if (!r) { r = { id: newId(), clientId: c.id }; d.reviews.push(r); }
  Object.assign(r, { name: shortName(c.name), rating, text, status: 'pending', createdAt: L.now(d) });
  L.notify(d, 'trainer', `${c.name} je napisao/la recenziju (${'★'.repeat(rating)}) – odobri je u Zahtjevima`);
  store.save();
  json(res, 201, r);
});

route('PATCH', '/api/c/:token/prefs', async (req, res, p, b) => {
  const c = clientByToken(p.token);
  if (b.wantsExtra !== undefined) c.wantsExtra = !!b.wantsExtra;
  store.save();
  json(res, 200, { wantsExtra: c.wantsExtra });
});

route('POST', '/api/c/:token/notifications/read', (req, res, p) => {
  const c = clientByToken(p.token);
  for (const n of db().notifications) if (n.to === c.id) n.read = true;
  store.save();
  json(res, 200, { ok: true });
});

// ---------- iCal feedovi ----------
function sendIcs(res, body, filename) {
  res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `inline; filename="${filename}"`, 'cache-control': 'no-cache' });
  res.end(body);
}

route('GET', '/cal/c/:token', (req, res, p) => {
  const c = clientByToken(p.token.replace(/\.ics$/, ''));
  const d = db();
  const events = d.sessions.filter((s) => s.clientId === c.id && L.VISIBLE_TO_CLIENT.has(s.status) && s.status !== 'no_show')
    .map((s) => ({ ...s, summary: `Trening – ${d.settings.trainerName}`, location: d.settings.location,
      description: `Otkazivanje/promjena: ${baseUrl(req)}/c/${c.token}`, alarmMinutes: d.settings.reminderMinutes }));
  sendIcs(res, buildCalendar({ name: `Treninzi – ${d.settings.trainerName}`, events }), 'treninzi.ics');
});

route('GET', '/cal/trainer/:token', (req, res, p) => {
  const d = db();
  if (p.token.replace(/\.ics$/, '') !== d.settings.calendarToken) return json(res, 404, { error: 'Nepoznat kalendar' });
  const events = d.sessions.filter((s) => s.status !== 'draft').map((s) => {
    const c = d.clients.find((x) => x.id === s.clientId);
    return { ...s, summary: `${c?.name || '?'}${s.source === 'extra' ? ' (dodatni)' : ''}`, location: d.settings.location, description: c?.goal || '' };
  });
  sendIcs(res, buildCalendar({ name: 'Coach – svi treninzi', events }), 'coach.ics');
});

function baseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}

// ---------- statika ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function serveStatic(res, pathname) {
  let file = pathname === '/' ? '/home.html' : /^\/trener(\/[\w-]+)?$/.test(pathname) ? '/index.html' : pathname;
  if (/^\/c\/[\w-]+$/.test(pathname)) file = '/client.html';
  if (pathname === '/vodic') file = '/vodic.html';
  const full = path.join(ROOT, 'public', path.normalize(file).replace(/^(\.\.[/\\])+/, ''));
  if (!full.startsWith(path.join(ROOT, 'public')) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Nije pronađeno');
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = url.pathname.match(r.re);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : {};
      return await r.handler(req, res, params, body, url.searchParams);
    }
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'Nepoznata ruta' });
    serveStatic(res, url.pathname);
  } catch (e) {
    if (e instanceof L.AppError) return json(res, e.status || 400, { error: e.message });
    console.error(e);
    json(res, 500, { error: 'Greška na serveru' });
  }
});

server.listen(PORT, () => {
  const d = db();
  console.log(`Coach radi na http://localhost:${PORT}  (trenerski link: /trener/<tajni-token>, vidi Postavke)`);
  console.log(`Primjer klijentskog linka: http://localhost:${PORT}/c/${d.clients[0]?.token}`);
});
