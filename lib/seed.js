// Demo podaci: Antonio i 8 klijenata, 6 tjedana povijesti, tekući tjedan objavljen.
import { newId, newToken } from './store.js';
import { addDays, dateOf, nowLocal, toMs, weekStart } from './time.js';

export function seed() {
  const n = nowLocal();
  const thisWeek = weekStart(dateOf(n));
  const twoBlocks = [['07:00', '12:00'], ['16:00', '21:00']];
  const db = {
    version: 1,
    settings: {
      trainerName: 'Antonio',
      trainerPin: process.env.TRAINER_PIN || '1234',
      requirePin: !!process.env.TRAINER_PIN,
      trainerToken: newToken(),
      calendarToken: newToken(),
      timezone: 'Europe/Zagreb',
      location: 'Teretana',
      currency: 'EUR',
      workingHours: { 1: twoBlocks, 2: twoBlocks, 3: twoBlocks, 4: twoBlocks, 5: twoBlocks, 6: [['08:00', '12:00']], 7: [] },
      blockedDates: [],
      slotStep: 60,
      defaultDuration: 60,
      capacityPerSlot: 1,
      lateCancelHours: 24,
      lateCancelChargePct: 50,
      noShowChargePct: 100,
      minNoticeHours: 3,
      reminderMinutes: 120,
      goals: { weeklyRevenue: 900, monthlyRevenue: 3600, weeklySessions: 32 },
    },
    clients: [], recurring: [], sessions: [], requests: [], payments: [], notifications: [],
    publishedWeeks: [],
    feedback: [],
  };

  const people = [
    ['Ivana Horvat', 30, [[1, '07:00'], [3, '07:00'], [5, '07:00']], false, 0.03, 'Mršavljenje, -6 kg do ljeta'],
    ['Marko Kovačević', 30, [[2, '18:00'], [4, '18:00']], false, 0.05, 'Snaga – čučanj 140 kg'],
    ['Petra Babić', 28, [[1, '17:00'], [4, '17:00']], false, 0.08, 'Rehabilitacija koljena'],
    ['Luka Marić', 35, [[1, '19:00'], [3, '19:00'], [5, '19:00']], false, 0.35, 'Polumaraton u travnju'],
    ['Ana Jurić', 30, [[2, '08:00'], [6, '09:00']], false, 0.06, 'Opća kondicija'],
    ['Josip Novak', 30, [[3, '18:00']], true, 0.1, 'Mobilnost, leđa'],
    ['Maja Knežević', 25, [], true, 0.1, 'Fleksibilan raspored (smjene)'],
    ['Filip Vuković', 30, [[2, '20:00'], [4, '20:00']], false, 0.15, 'Masa +4 kg'],
  ];
  let rnd = 42;
  const rand = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648; };

  for (const [name, price, slots, wantsExtra] of people) {
    const c = {
      id: newId(), name, price, wantsExtra, active: true, token: newToken(),
      phone: '+38591' + String(1000000 + Math.floor(rand() * 8999999)), email: '',
      goal: people.find((p) => p[0] === name)[5], createdAt: addDays(thisWeek, -60),
    };
    db.clients.push(c);
    for (const [wd, time] of slots) db.recurring.push({ id: newId(), clientId: c.id, weekday: wd, time, duration: 60 });
  }

  const mk = (clientId, start, status, source = 'recurring') => {
    const c = db.clients.find((x) => x.id === clientId);
    db.sessions.push({ id: newId(), clientId, start, duration: 60, status, source, note: '', price: c.price, seq: 0, createdAt: start });
  };

  for (let w = -6; w <= 0; w++) {
    const week = addDays(thisWeek, w * 7);
    db.publishedWeeks.push(week);
    for (const r of db.recurring) {
      const start = `${addDays(week, r.weekday - 1)}T${r.time}`;
      const cancelP = people.find((p) => p[0] === db.clients.find((c) => c.id === r.clientId).name)[4];
      const past = toMs(start) < toMs(n);
      let status = past ? 'completed' : 'scheduled';
      const x = rand();
      if (past && x < cancelP) status = rand() < 0.4 ? 'late_cancelled' : 'cancelled';
      else if (past && x < cancelP + 0.01) status = 'no_show';
      mk(r.clientId, start, status);
    }
    // Maja i Josip povremeno dodatni termini
    const maja = db.clients[6], josip = db.clients[5];
    for (const [cl, wd, t] of [[maja, 2, '10:00'], [maja, 5, '17:00'], [josip, 6, '10:00']]) {
      if (rand() < 0.7) {
        const start = `${addDays(week, wd - 1)}T${t}`;
        mk(cl.id, start, toMs(start) < toMs(n) ? 'completed' : 'scheduled', 'extra');
      }
    }
  }

  // Uplate – većina plaća mjesečno, neki kasne
  for (const c of db.clients) {
    const owed = db.sessions.filter((s) => s.clientId === c.id && toMs(s.start) < toMs(n))
      .reduce((a, s) => a + (s.status === 'completed' || s.status === 'no_show' ? s.price : s.status === 'late_cancelled' ? s.price / 2 : 0), 0);
    const ratio = ['Luka Marić', 'Filip Vuković'].includes(c.name) ? 0.7 : 1;
    const amount = Math.round((owed * ratio) / 10) * 10;
    if (amount > 0) db.payments.push({ id: newId(), clientId: c.id, amount, date: addDays(thisWeek, -14), note: 'Uplata' });
  }

  // Otvoreni zahtjevi za demo
  const future = (name) => db.sessions.filter((s) => s.clientId === db.clients.find((c) => c.name === name).id
    && s.status === 'scheduled').sort((a, b) => a.start.localeCompare(b.start));
  const luka = future('Luka Marić')[0];
  if (luka) {
    db.requests.push({ id: newId(), type: 'reschedule', clientId: luka.clientId, sessionId: luka.id,
      slots: [`${dateOf(luka.start)}T20:00`, `${addDays(dateOf(luka.start), 1)}T19:00`].filter((s) => s > n),
      note: 'Imam sastanak do 19h, može kasnije?', status: 'pending', createdAt: n });
  }
  const maja = db.clients[6];
  const extraDay = addDays(dateOf(n), 2);
  db.requests.push({ id: newId(), type: 'extra', clientId: maja.id, sessionId: null,
    slots: [`${extraDay}T11:00`, `${extraDay}T16:00`], note: 'Ovaj tjedan imam slobodno prijepodne 🙂', status: 'pending', createdAt: n });
  db.requests = db.requests.filter((r) => r.slots.length);

  db.notifications.push({ id: newId(), to: 'trainer', text: 'Dobrodošao u Coach! Ovo su demo podaci – resetiraj ih s „npm run reset”.', createdAt: n, read: false });
  return db;
}
