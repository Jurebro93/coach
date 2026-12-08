// Sva vremena čuvamo kao "zidno" lokalno vrijeme trenera (Europe/Zagreb)
// u obliku "YYYY-MM-DDTHH:mm". Aritmetika ide preko Date.UTC kako bi
// ljetno/zimsko računanje vremena ne bi pomicalo termine.

export const TZ = 'Europe/Zagreb';

const pad = (n) => String(n).padStart(2, '0');

export function nowLocal(tz = TZ, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const g = (t) => parts.find((p) => p.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
}

export function toMs(s) {
  const [d, t = '00:00'] = s.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return Date.UTC(y, m - 1, day, h, mi);
}

export function fromMs(ms) {
  return new Date(ms).toISOString().slice(0, 16);
}

export const addMinutes = (s, n) => fromMs(toMs(s) + n * 60000);
export const addDays = (date, n) => fromMs(toMs(date) + n * 86400000).slice(0, 10);
export const dateOf = (s) => s.slice(0, 10);
export const timeOf = (s) => s.slice(11, 16);
export const minutesOf = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const hhmm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export const hoursBetween = (a, b) => (toMs(b) - toMs(a)) / 3600000;

/** 1 = ponedjeljak ... 7 = nedjelja */
export function weekday(date) {
  const d = new Date(toMs(date)).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Ponedjeljak tjedna kojem datum pripada. */
export function weekStart(date) {
  return addDays(date.slice(0, 10), 1 - weekday(date.slice(0, 10)));
}
