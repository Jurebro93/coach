// iCalendar (RFC 5545) feed. Klijent se jednom pretplati na URL i
// kalendar (Google, Apple, Outlook) sam povlači promjene.
import { addMinutes } from './time.js';

const VTIMEZONE = [
  'BEGIN:VTIMEZONE', 'TZID:Europe/Zagreb',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST',
  'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET',
  'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE',
];

const icsDate = (s) => s.replace(/[-:]/g, '') + '00';
const esc = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

function fold(line) {
  const out = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 73) {
    let i = 73;
    while (Buffer.byteLength(rest.slice(0, i)) > 73) i--;
    out.push(rest.slice(0, i));
    rest = ' ' + rest.slice(i);
  }
  out.push(rest);
  return out.join('\r\n');
}

/**
 * @param {object} o
 * @param {string} o.name   naziv kalendara
 * @param {Array<{id,start,duration,status,seq,summary,description?,location?}>} o.events
 */
export function buildCalendar({ name, events, stamp }) {
  const dtstamp = new Date(stamp || Date.now()).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//coach//trening raspored//HR', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`, 'X-WR-TIMEZONE:Europe/Zagreb',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
    ...VTIMEZONE,
  ];
  for (const e of events) {
    const cancelled = e.status === 'cancelled' || e.status === 'late_cancelled';
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@coach`,
      `DTSTAMP:${dtstamp}`,
      `SEQUENCE:${e.seq || 0}`,
      `DTSTART;TZID=Europe/Zagreb:${icsDate(e.start)}`,
      `DTEND;TZID=Europe/Zagreb:${icsDate(addMinutes(e.start, e.duration))}`,
      `SUMMARY:${esc((cancelled ? 'OTKAZANO: ' : '') + e.summary)}`,
      `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (!cancelled && e.alarmMinutes) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.summary)}`, `TRIGGER:-PT${e.alarmMinutes}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
