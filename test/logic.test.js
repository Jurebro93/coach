import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../lib/logic.js';
import { addDays, addMinutes, dateOf, nowLocal, weekStart } from '../lib/time.js';
import { buildCalendar } from '../lib/ics.js';
import { seed } from '../lib/seed.js';

const all = [['07:00', '21:00']];
function freshDb() {
  return {
    settings: {
      trainerName: 'Antonio', timezone: 'Europe/Zagreb', location: 'X',
      workingHours: { 1: all, 2: all, 3: all, 4: all, 5: all, 6: [], 7: [] }, blockedDates: [],
      slotStep: 60, defaultDuration: 60, capacityPerSlot: 1, lateCancelHours: 24, lateCancelChargePct: 50,
      noShowChargePct: 100, minNoticeHours: 0, goals: { weeklyRevenue: 900, monthlyRevenue: 3600, weeklySessions: 30 },
    },
    clients: [
      { id: 'a', name: 'Ana', price: 30, active: true, wantsExtra: false },
      { id: 'b', name: 'Bruno', price: 40, active: true, wantsExtra: true },
    ],
    recurring: [{ id: 'r1', clientId: 'a', weekday: 1, time: '18:00', duration: 60 }, { id: 'r2', clientId: 'b', weekday: 1, time: '18:00', duration: 60 }],
    sessions: [], requests: [], payments: [], notifications: [], publishedWeeks: [],
  };
}
const nextWeek = () => addDays(weekStart(dateOf(nowLocal())), 7);

test('generiranje tjedna iz stalnih termina preskače preklapanja i duplikate', () => {
  const db = freshDb();
  const w = nextWeek();
  const r = L.generateWeek(db, w);
  assert.equal(r.created.length, 1);
  assert.equal(r.skipped.length, 1);
  assert.match(r.skipped[0].reason, /preklapa/);
  assert.equal(db.sessions[0].status, 'draft');
  const again = L.generateWeek(db, w);
  assert.equal(again.created.length, 0);
});

test('objava tjedna pretvara nacrte u zakazane i obavještava klijente', () => {
  const db = freshDb();
  const w = nextWeek();
  L.generateWeek(db, w);
  const r = L.publishWeek(db, w);
  assert.equal(r.published, 1);
  assert.equal(db.sessions[0].status, 'scheduled');
  assert.ok(db.notifications.some((n) => n.to === 'a'));
});

test('kasno otkazivanje se naplaćuje, rano ne; oslobođeni termin ide listi čekanja', () => {
  const db = freshDb();
  const soon = addMinutes(nowLocal(), 120);
  const later = `${addDays(dateOf(nowLocal()), 5)}T10:00`;
  const s1 = L.makeSession(db, { clientId: 'a', start: soon });
  const s2 = L.makeSession(db, { clientId: 'a', start: later });
  const r1 = L.cancelSession(db, s1, { by: 'client' });
  assert.equal(r1.late, true);
  assert.equal(s1.status, 'late_cancelled');
  assert.equal(L.chargeOf(db, s1), 15);
  const r2 = L.cancelSession(db, s2, { by: 'client' });
  assert.equal(r2.late, false);
  assert.equal(L.chargeOf(db, s2), 0);
  assert.ok(db.notifications.some((n) => n.to === 'b' && n.slot === later));
});

test('slobodni termini ne uključuju zauzete i poštuju radno vrijeme', () => {
  const db = freshDb();
  const w = nextWeek();
  L.makeSession(db, { clientId: 'a', start: `${w}T07:00` });
  const free = L.freeSlots(db, w, 7);
  assert.ok(!free.includes(`${w}T07:00`));
  assert.ok(free.includes(`${w}T08:00`));
  assert.ok(free.every((s) => !s.includes('T21:00')));
  assert.equal(free.filter((s) => s.startsWith(addDays(w, 5))).length, 0); // subota ne radi
});

test('zahtjev za premještanje: trener prihvaća, termin se miče; zauzet termin se odbija', () => {
  const db = freshDb();
  const w = nextWeek();
  const s = L.makeSession(db, { clientId: 'a', start: `${w}T09:00` });
  const req = L.createRequest(db, { type: 'reschedule', clientId: 'a', sessionId: s.id, slots: [`${w}T11:00`, `${w}T12:00`] });
  assert.throws(() => L.createRequest(db, { type: 'reschedule', clientId: 'a', sessionId: s.id, slots: [s.start] }), /različit/);
  assert.throws(() => L.resolveRequest(db, req, { actor: 'client', action: 'accept', slot: `${w}T11:00` }));
  L.resolveRequest(db, req, { actor: 'trainer', action: 'accept', slot: `${w}T12:00` });
  assert.equal(s.start, `${w}T12:00`);
  assert.equal(s.seq, 1);
  L.makeSession(db, { clientId: 'b', start: `${w}T15:00` });
  assert.throws(() => L.createRequest(db, { type: 'extra', clientId: 'a', slots: [`${w}T15:00`] }), /nije slobodan/);
});

test('prijedlog trenera: klijent bira termin', () => {
  const db = freshDb();
  const w = nextWeek();
  const s = L.makeSession(db, { clientId: 'b', start: `${w}T09:00` });
  const req = L.createRequest(db, { type: 'proposal', clientId: 'b', sessionId: s.id, slots: [`${w}T10:00`] });
  L.resolveRequest(db, req, { actor: 'client', action: 'accept' });
  assert.equal(s.start, `${w}T10:00`);
  assert.equal(req.status, 'accepted');
});

test('dodatni trening kroz zahtjev stvara novi termin', () => {
  const db = freshDb();
  const w = nextWeek();
  const req = L.createRequest(db, { type: 'extra', clientId: 'b', slots: [`${w}T13:00`] });
  L.resolveRequest(db, req, { actor: 'trainer', action: 'accept' });
  assert.equal(db.sessions.length, 1);
  assert.equal(db.sessions[0].source, 'extra');
});

test('stanje računa: naplaćeno minus uplaćeno', () => {
  const db = freshDb();
  const past = `${addDays(dateOf(nowLocal()), -3)}T10:00`;
  const s = L.makeSession(db, { clientId: 'a', start: past, status: 'completed' });
  L.makeSession(db, { clientId: 'a', start: `${addDays(dateOf(nowLocal()), -2)}T10:00`, status: 'late_cancelled' });
  db.payments.push({ clientId: 'a', amount: 30 });
  assert.equal(s.price, 30);
  assert.deepEqual(L.balanceOf(db, 'a'), { charged: 45, paid: 30, balance: -15 });
});

test('iCal feed sadrži vremensku zonu, otkazane označava kao CANCELLED', () => {
  const ics = buildCalendar({ name: 'T', events: [
    { id: 'x1', start: '2026-12-14T18:00', duration: 60, status: 'scheduled', seq: 0, summary: 'Trening', alarmMinutes: 60 },
    { id: 'x2', start: '2026-12-15T18:00', duration: 60, status: 'cancelled', seq: 2, summary: 'Trening' },
  ] });
  assert.match(ics, /DTSTART;TZID=Europe\/Zagreb:20261214T180000/);
  assert.match(ics, /DTEND;TZID=Europe\/Zagreb:20261214T190000/);
  assert.match(ics, /STATUS:CANCELLED/);
  assert.match(ics, /SEQUENCE:2/);
  assert.match(ics, /TRIGGER:-PT60M/);
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
});

test('demo podaci i statistika se izračunavaju bez grešaka', () => {
  const db = seed();
  const st = L.stats(db);
  assert.equal(st.history.length, 9);
  assert.ok(st.weekTotals.capacity > 0);
  assert.ok(st.insights.length > 0);
  assert.equal(st.clients.length, 8);
});

test('paket: treninzi u paketu se ne naplaćuju pojedinačno, prati se potrošnja', () => {
  const db = freshDb();
  db.settings.packages = [{ id: 'p4', name: 'Paket 4', sessions: 4, price: 100, validDays: 30 }];
  const today = dateOf(nowLocal());
  const start = addDays(today, -5);
  L.assignPackage(db, 'a', { packageId: 'p4', start });
  for (let i = 1; i <= 3; i++) L.makeSession(db, { clientId: 'a', start: `${addDays(today, -i)}T10:00`, status: 'completed' });
  const pkg = L.activePackage(db, 'a');
  assert.deepEqual(L.packageUsage(db, pkg), { used: 3, planned: 0, left: 1 });
  // bez popusta: paket = 4 × 30 €, naplaćuje se jednom (ne još i po treningu)
  assert.equal(pkg.price, 120);
  assert.equal(L.balanceOf(db, 'a').charged, 120);
  db.payments.push({ clientId: 'a', amount: 120 });
  const np = L.nextPayment(db, 'a');
  assert.equal(np.mode, 'package');
  assert.equal(np.amount, 120);
  // 5. trening izvan paketa naplaćuje se po osobnoj cijeni
  L.makeSession(db, { clientId: 'a', start: `${today}T07:00`, status: 'completed' });
  L.makeSession(db, { clientId: 'a', start: `${addDays(today, -4)}T07:00`, status: 'completed' });
  assert.equal(L.balanceOf(db, 'a').charged, 150);
});

test('zahtjev za paket: klijent traži, trener potvrđuje; cijena = broj treninga × cijena treninga', () => {
  const db = freshDb();
  db.settings.packages = [{ id: 'p8', name: 'Paket 8', sessions: 8, price: 220, validDays: 35 }];
  const p = L.requestPackage(db, 'a', 'p8');
  assert.equal(p.status, 'requested');
  assert.throws(() => L.requestPackage(db, 'a', 'p8'), /čeka potvrdu/);
  assert.ok(db.notifications.some((n) => n.to === 'trainer' && /Paket 8/.test(n.text)));
  assert.equal(p.price, 240); // 8 × 30 €, bez popusta
  L.resolvePackage(db, p, { action: 'accept' });
  assert.equal(p.status, 'active');
  assert.equal(p.price, 240);
  assert.equal(L.activePackage(db, 'a').id, p.id);
  // paket uvijek = broj treninga × osobna cijena treninga
  assert.equal(L.priceForClient(db, { price: 25 }, db.settings.packages[0]), 200);
});

test('sljedeća uplata po treningu: dan uplate klijenta i zakazani treninzi do tada', () => {
  const db = freshDb();
  db.clients[0].paymentDay = 28;
  const np = L.nextPayment(db, 'a');
  assert.equal(np.mode, 'per_session');
  assert.equal(np.date.slice(8), '28');
  assert.ok(np.date >= dateOf(nowLocal()));
});
