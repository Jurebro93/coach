// Javna web stranica trenera: usluge, primjer aplikacije, anatomija, cijene,
// recenzije (samo odobrene, od pravih klijenata), lokacija i obrazac za upit.
import { $, $$, esc, api, money, toast, guard } from './common.js';

// ---------- mišići (hrvatski + latinski naziv) ----------
const MUSCLES = {
  pectoralis: { hr: 'Veliki prsni mišić', la: 'm. pectoralis major', fn: 'Primiče ruku tijelu i gura ispred sebe.', ex: 'sklekovi, potisak s klupe' },
  deltoideus: { hr: 'Deltoidni mišić', la: 'm. deltoideus', fn: 'Podiže ruku u svim smjerovima i daje oblik ramenu.', ex: 'potisak iznad glave, odručenje' },
  biceps: { hr: 'Dvoglavi mišić nadlaktice', la: 'm. biceps brachii', fn: 'Savija lakat i okreće podlakticu.', ex: 'pregib s bučicama, zgibovi pothvatom' },
  triceps: { hr: 'Troglavi mišić nadlaktice', la: 'm. triceps brachii', fn: 'Ispruža lakat.', ex: 'propadanja, ekstenzije iznad glave' },
  rectus: { hr: 'Ravni trbušni mišić', la: 'm. rectus abdominis', fn: 'Savija trup i štiti kralježnicu.', ex: 'plank, podizanje nogu' },
  obliquus: { hr: 'Vanjski kosi trbušni mišić', la: 'm. obliquus externus abdominis', fn: 'Rotira i bočno savija trup.', ex: 'bočni plank, Pallof potisak' },
  quadriceps: { hr: 'Četveroglavi mišić natkoljenice', la: 'm. quadriceps femoris', fn: 'Ispruža koljeno – ključan za čučanj, stepenice i skok.', ex: 'čučanj, iskorak' },
  tibialis: { hr: 'Prednji goljenični mišić', la: 'm. tibialis anterior', fn: 'Podiže stopalo; važan za hod i ravnotežu.', ex: 'hod na petama' },
  trapezius: { hr: 'Trapezasti mišić', la: 'm. trapezius', fn: 'Pokreće i učvršćuje lopatice – važan za držanje.', ex: 'veslanje, slijeganje ramenima' },
  latissimus: { hr: 'Najširi leđni mišić', la: 'm. latissimus dorsi', fn: 'Povlači ruku prema dolje i unatrag.', ex: 'zgibovi, povlačenje na lat-spravi' },
  erector: { hr: 'Uspravljač kralježnice', la: 'm. erector spinae', fn: 'Uspravlja i štiti kralježnicu.', ex: 'mrtvo dizanje, hiperekstenzije' },
  gluteus: { hr: 'Veliki stražnjični mišić', la: 'm. gluteus maximus', fn: 'Ispruža kuk – najveći mišić tijela.', ex: 'hip thrust, čučanj' },
  hamstrings: { hr: 'Dvoglavi mišić natkoljenice', la: 'm. biceps femoris', fn: 'Savija koljeno i ispruža kuk.', ex: 'rumunjsko mrtvo dizanje, pregib nogu' },
  gastrocnemius: { hr: 'Dvoglavi mišić lista', la: 'm. gastrocnemius', fn: 'Podiže petu – odraz pri hodu, trčanju i skoku.', ex: 'podizanje na prste' },
};

// Lijeva polovica tijela (zrcali se za desnu). viewBox 220×480.
const BASE = [
  'M84 86 C68 90 60 100 58 118 L72 132 L76 236 C74 250 72 258 74 266 L110 268 L110 86 Z', // trup
  'M58 112 C48 140 48 168 52 186 C48 212 48 236 52 252 L64 254 C72 230 74 206 72 186 C76 166 76 140 72 124 Z', // ruka
  'M74 262 C66 300 66 340 72 372 C68 400 68 436 74 462 L92 462 C96 436 98 404 96 376 C104 340 108 300 108 266 Z', // noga
];
const FRONT = [
  ['rectus', 'M108 140 L93 142 C91 170 91 200 95 232 C100 240 106 242 108 242 Z'],
  ['obliquus', 'M90 144 C80 146 77 156 77 170 C77 196 81 220 92 236 C89 206 88 176 90 144 Z'],
  ['pectoralis', 'M108 98 L88 98 C76 104 72 118 76 132 C86 142 104 140 108 134 Z'],
  ['deltoideus', 'M84 90 C66 90 57 102 57 122 C60 128 66 126 70 120 C72 108 78 100 88 97 Z'],
  ['biceps', 'M58 128 C53 146 53 166 58 180 C64 183 70 179 71 170 C73 152 72 137 68 127 Z'],
  ['quadriceps', 'M80 270 C71 296 69 330 75 358 C81 370 94 370 99 360 C105 330 105 298 103 272 Z'],
  ['tibialis', 'M79 386 C74 408 74 434 78 452 L87 452 C90 432 91 408 90 386 Z'],
];
const BACK = [
  ['latissimus', 'M106 118 L82 104 C74 120 74 140 78 160 C86 190 98 210 108 222 Z'],
  ['erector', 'M108 150 L100 150 C98 180 98 212 101 244 L108 244 Z'],
  ['trapezius', 'M110 68 L98 78 L80 92 L100 100 L110 152 Z'],
  ['deltoideus', 'M84 90 C66 90 57 102 57 122 C60 128 66 126 70 120 C72 108 78 100 88 97 Z'],
  ['triceps', 'M58 128 C53 146 53 166 58 180 C64 183 70 179 71 170 C73 152 72 137 68 127 Z'],
  ['gluteus', 'M108 248 L88 246 C76 254 74 272 80 286 C92 296 104 294 108 288 Z'],
  ['hamstrings', 'M79 298 C73 322 73 346 78 364 C86 370 96 368 100 360 C104 340 104 316 102 298 Z'],
  ['gastrocnemius', 'M77 384 C69 400 71 424 80 438 C86 440 92 436 94 426 C98 408 96 392 92 384 Z'],
];

function figure(muscles, label) {
  const half = (extra) => `${BASE.map((d) => `<path class="body" d="${d}"/>`).join('')}
    <ellipse class="body" cx="58" cy="266" rx="8" ry="12"/><ellipse class="body" cx="84" cy="468" rx="13" ry="6"/>
    ${muscles.map(([m, d]) => `<path class="mus" data-m="${m}" d="${d}"><title>${MUSCLES[m].hr} – ${MUSCLES[m].la}</title></path>`).join('')}${extra || ''}`;
  return `<figure class="anat-fig"><svg viewBox="0 0 220 480" role="img" aria-label="${label}">
    <ellipse class="body" cx="110" cy="40" rx="22" ry="27"/><rect class="body" x="100" y="62" width="20" height="24" rx="6"/>
    <g>${half()}</g><g transform="translate(220,0) scale(-1,1)">${half()}</g>
  </svg><figcaption>${label}</figcaption></figure>`;
}

// ---------- primjeri aplikacije (statični, s primjer podacima) ----------
const phone = (title, body) => `<div class="phone"><div class="phone-notch"></div><div class="phone-screen">
  <div class="row" style="margin-bottom:10px"><div class="logo" style="font-size:16px">Coach<span>.</span></div><div class="spacer"></div><span class="muted small">${title}</span></div>${body}</div></div>`;

const sessMock = (d, mon, day, time, chip) => `<div class="sess"><div class="d"><b>${d}</b><span>${mon}</span></div>
  <div class="info"><b>${day} u ${time}</b> <span class="muted small">60 min</span><div>${chip}</div></div></div>`;

function appExamples(trainer, location) {
  const ok = '<span class="chip st-scheduled">zakazan</span>';
  return `
    ${phone('Moji treninzi', `
      <div class="hero" style="padding:14px"><div class="label">Sljedeći trening · sutra</div><div class="when" style="font-size:18px">Utorak u 18:00</div>
      <div class="label">${esc(location)} · 60 min</div>
      <div class="row" style="margin-top:8px"><button class="small">Zatraži promjenu</button><button class="small">Otkaži</button></div></div>
      ${sessMock(10, 'pro', 'Uto', '18:00', ok)}${sessMock(12, 'pro', 'Čet', '18:00', ok)}${sessMock(15, 'pro', 'Pon', '07:30', ok)}
      <div class="mock-cal">📅 Svi treninzi automatski u kalendaru mobitela</div>`)}
    ${phone('Promjena termina', `
      <p class="small" style="margin-top:0"><b>Čet 12.12. u 18:00</b> → odaberi do 3 termina:</p>
      <div class="mock-slots"><div class="slot-day-name small muted">Čet 12.12.</div><span class="ch">07:00</span><span class="ch on">19:00</span><span class="ch">20:00</span>
      <div class="slot-day-name small muted">Pet 13.12.</div><span class="ch on">17:00</span><span class="ch">18:00</span></div>
      <button class="primary" style="width:100%;justify-content:center;margin-top:10px">Pošalji zahtjev</button>
      <div class="okbox small" style="margin-top:12px">✓ ${esc(trainer)} je potvrdio: <b>Pet 13.12. u 17:00</b></div>
      <div class="mock-note small">Otkazivanje je besplatno do 24 h prije treninga.</div>`)}
    ${phone('Napredak i paket', `
      <div class="stats3"><div class="kpi"><div class="l">Ovaj mjesec</div><div class="v">9</div></div><div class="kpi"><div class="l">Niz</div><div class="v">14🔥</div></div><div class="kpi"><div class="l">Ukupno</div><div class="v">52</div></div></div>
      <div class="pkg-box" style="margin-top:0"><b>📦 Paket 12 treninga</b><div class="pkg-meter">${Array.from({ length: 12 }, (_, i) => `<i class="${i < 7 ? 'u' : i < 9 ? 'p' : ''}"></i>`).join('')}</div>
      <div class="small muted">Iskorišteno 7 · zakazano 2 · <b>preostalo 3</b></div></div>
      <div class="bill-grid small" style="margin-top:12px"><div><div class="muted">Sljedeća uplata</div><b>15.1.</b></div><div><div class="muted">Iznos</div><b>obnova paketa</b></div></div>`)}`;
}

const FEATURES = [
  ['📅', 'Rezerviraj trening', 'Vidiš slobodne termine i zatražiš trening u par klikova – trener potvrđuje.'],
  ['🔁', 'Promijeni ili otkaži', 'Iskrsnulo nešto? Zatraži drugi termin ili otkaži na vrijeme, bez poruka i poziva.'],
  ['💳', 'Plati unaprijed', 'Paketi treninga uz popust. Uvijek znaš koliko ti je treninga ostalo i kad je sljedeća uplata.'],
  ['📈', 'Prati svoj napredak', 'Broj treninga ovaj mjesec, niz dolazaka i sve prošle treninge na jednom mjestu.'],
  ['🔔', 'Podsjetnici u kalendaru', 'Treninzi se sami upišu u kalendar tvog mobitela (iPhone ili Google), s podsjetnikom.'],
  ['🔒', 'Samo tvoje', 'Dobiješ osobni link – bez lozinke i registracije. Vidiš samo svoje treninge.'],
];

let P = null;

function render() {
  const L = P.landing;
  const t = P.trainerName;
  const mapsQ = encodeURIComponent(`Gyms for You Dalmare Šibenik`);
  const pkgs = P.packages;
  const reviews = P.reviews;
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : 0;
  document.title = `${t} – osobni trener · Šibenik`;

  $('#lp').innerHTML = `
  <header class="lp-nav"><div class="lp-in row">
    <a class="lp-brand" href="#top">${esc(t)}<span>.</span> <small>osobni trener</small></a>
    <nav class="lp-links"><a href="#aplikacija">Aplikacija</a><a href="#usluge">Usluge</a><a href="#anatomija">Anatomija</a><a href="#cijene">Cijene</a><a href="#lokacija">Lokacija</a></nav>
    <div class="spacer"></div>
    <a class="btn ghost small" href="/trener" id="trainerLogin" title="Prijava za trenera">🔑 <span class="lp-hide-xs">Prijava za trenera</span></a>
    <a class="btn primary small" href="#upit" data-book>Bukiraj trening</a>
  </div></header>

  <section class="lp-hero" id="top"><div class="lp-in lp-hero-grid">
    <div>
      <div class="lp-kicker">📍 ${esc(L.location)}</div>
      <h1>${esc(L.headline)}</h1>
      <p class="lp-lead">${esc(L.about)}</p>
      <div class="row" style="gap:10px;margin-top:18px">
        <a class="btn primary lg" href="#upit" data-book>Bukiraj trening</a>
        <a class="btn lg" href="#upit" data-ask>Pošalji upit</a>
      </div>
      <div class="lp-trust row">${reviews.length ? `<span><b class="stars">★</b> ${avg.toFixed(1)} · ${reviews.length} ${reviews.length === 1 ? 'recenzija' : 'recenzija'}</span>` : ''}
        <span>💪 trening 1 na 1</span><span>📱 aplikacija za klijente</span>${L.singlePrice ? `<span>od ${money(L.singlePrice)} / trening</span>` : ''}</div>
    </div>
    <div class="lp-hero-art">${phone('Moji treninzi', `
      <h3 style="margin:0 0 10px">Bok, Ana 👋</h3>
      <div class="hero" style="padding:14px"><div class="label">Sljedeći trening · danas</div><div class="when" style="font-size:18px">Danas u 18:00</div><div class="label">${esc(L.location)}</div></div>
      <div class="stats3"><div class="kpi"><div class="l">Mjesec</div><div class="v">8</div></div><div class="kpi"><div class="l">Niz</div><div class="v">6🔥</div></div><div class="kpi"><div class="l">Paket</div><div class="v">4</div></div></div>
      ${sessMock(11, 'pro', 'Čet', '18:00', '<span class="chip st-scheduled">zakazan</span>')}${sessMock(14, 'pro', 'Ned', '10:00', '<span class="chip st-scheduled">zakazan</span>')}`)}
      <div class="lp-badge">Primjer aplikacije</div></div>
  </div></section>

  <section class="lp-sec" id="aplikacija"><div class="lp-in">
    <h2 class="lp-h">Sve o treninzima – u aplikaciji na mobitelu</h2>
    <p class="lp-sub">Svaki klijent dobije svoju aplikaciju. Bez instalacije i bez lozinke – samo otvoriš svoj osobni link.</p>
    <div class="lp-features">${FEATURES.map(([i, h, p]) => `<div class="lp-feat"><div class="lp-ico">${i}</div><h3>${h}</h3><p>${p}</p></div>`).join('')}</div>
    <h3 class="lp-h3">Ovako izgleda <span class="muted">(primjer)</span></h3>
    <div class="lp-phones">${appExamples(t, L.location)}</div>
  </div></section>

  <section class="lp-sec alt" id="usluge"><div class="lp-in">
    <h2 class="lp-h">Usluge</h2>
    <div class="lp-services">${L.services.map((s, i) => `<div class="lp-service"><span class="lp-num">${String(i + 1).padStart(2, '0')}</span><div><h3>${esc(s.name)}</h3>${s.desc ? `<p>${esc(s.desc)}</p>` : ''}</div></div>`).join('')}</div>
    <div class="lp-steps">
      <div><b>1. Upit</b><p>Pošalji upit ispod ili se javi izravno.</p></div>
      <div><b>2. Prvi trening</b><p>Procjena kretanja, snage i dogovor cilja.</p></div>
      <div><b>3. Tvoj raspored</b><p>Dobiješ link – treninzi su ti u kalendaru.</p></div>
    </div>
  </div></section>

  <section class="lp-sec" id="anatomija"><div class="lp-in">
    <h2 class="lp-h">Znaš li koje mišiće treniraš?</h2>
    <p class="lp-sub">Dodirni mišić i pogledaj njegov hrvatski i latinski naziv, čemu služi i kojom vježbom ga jačamo.</p>
    <div class="anat">
      <div class="anat-figs">${figure(FRONT, 'Sprijeda')}${figure(BACK, 'Straga')}</div>
      <div class="anat-info card" id="anatInfo"></div>
    </div>
    <div class="anat-list">${Object.entries(MUSCLES).map(([k, m]) => `<button class="anat-chip" data-pick="${k}"><b>${m.hr}</b><i>${m.la}</i></button>`).join('')}</div>
  </div></section>

  <section class="lp-sec alt" id="cijene"><div class="lp-in">
    <h2 class="lp-h">Cijene</h2>
    <div class="lp-prices">
      ${L.singlePrice ? `<div class="lp-price"><h3>Pojedinačni trening</h3><div class="lp-amount">${money(L.singlePrice)}</div><p class="muted small">60 min · plaćanje po treningu</p><a class="btn" href="#upit" data-book>Bukiraj trening</a></div>` : ''}
      ${pkgs.map((p, i) => { const per = p.price / p.sessions; const save = L.singlePrice ? L.singlePrice * p.sessions - p.price : 0; return `
        <div class="lp-price ${i === Math.min(1, pkgs.length - 1) ? 'best' : ''}">${i === Math.min(1, pkgs.length - 1) ? '<div class="lp-tag">Najpopularnije</div>' : ''}<h3>${esc(p.name)}</h3>
        <div class="lp-amount">${money(p.price)}</div><p class="muted small">${p.sessions} treninga · ${money(Math.round(per * 100) / 100)} po treningu · vrijedi ${p.validDays} dana</p>
        ${save > 0 ? `<p class="pos small" style="margin-top:-6px">uštedi ${money(save)}</p>` : ''}
        <a class="btn ${i === Math.min(1, pkgs.length - 1) ? 'primary' : ''}" href="#upit" data-pkg="${esc(p.name)}">Želim ovaj paket</a></div>`; }).join('')}
    </div>
    <p class="small muted" style="text-align:center;margin-top:14px">Plati unaprijed paket i uštedi. Otkazivanje do ${P.rules.lateCancelHours} h prije treninga je besplatno.</p>
  </div></section>

  <section class="lp-sec" id="recenzije"><div class="lp-in">
    <h2 class="lp-h">Što kažu klijenti</h2>
    ${reviews.length ? `<div class="lp-reviews">${reviews.map((r) => `<blockquote class="lp-review"><div class="stars">${'★'.repeat(r.rating)}<span class="off">${'★'.repeat(5 - r.rating)}</span></div>
      <p>„${esc(r.text)}”</p><cite>— ${esc(r.name)}</cite></blockquote>`).join('')}</div>
      <p class="small muted" style="text-align:center">Recenzije pišu klijenti u svojoj aplikaciji nakon treninga.</p>`
      : `<div class="card" style="text-align:center;max-width:560px;margin:0 auto"><p style="margin:0">Recenzije pišu klijenti u svojoj aplikaciji nakon treninga – uskoro ovdje. ⭐</p></div>`}
  </div></section>

  <section class="lp-sec alt" id="lokacija"><div class="lp-in lp-loc">
    <div>
      <h2 class="lp-h" style="text-align:left">Lokacija</h2>
      <p class="lp-lead" style="margin-top:0"><b>${esc(L.location)}</b></p>
      <p class="muted">Treninzi se održavaju u teretani Gyms for You (Dalmare, Šibenik).</p>
      <div class="row" style="gap:10px"><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${mapsQ}">🗺️ Otvori u Google kartama</a>
      ${L.phone ? `<a class="btn" href="tel:${esc(L.phone.replace(/\s/g, ''))}">📞 ${esc(L.phone)}</a>` : ''}
      ${L.instagram ? `<a class="btn" target="_blank" rel="noopener" href="https://instagram.com/${esc(L.instagram.replace(/^@/, ''))}">📷 @${esc(L.instagram.replace(/^@/, ''))}</a>` : ''}</div>
    </div>
    <div class="lp-map" id="map"><button class="btn" id="loadMap">Prikaži kartu</button></div>
  </div></section>

  <section class="lp-sec" id="upit"><div class="lp-in lp-form-wrap">
    <div>
      <h2 class="lp-h" style="text-align:left">Bukiraj trening</h2>
      <p class="muted">Pošalji upit – ${esc(t)} će ti se javiti i dogovorit ćete prvi trening. Nakon toga dobiješ svoj osobni link i treninge vidiš u aplikaciji.</p>
      <ul class="lp-checks"><li>bez obveze</li><li>odgovor u najkraćem roku</li><li>prvi trening: procjena i plan</li></ul>
      <p class="small muted">Već si klijent? Otvori osobni link koji si dobio od trenera.</p>
    </div>
    <form class="card lp-form" id="leadForm" autocomplete="on">
      <label>Ime i prezime *<input name="name" required maxlength="80" autocomplete="name"></label>
      <label>Mobitel ili e-mail *<input name="contact" required maxlength="60" autocomplete="tel" placeholder="+385…"></label>
      <label>Cilj<select name="goal"><option value="">– odaberi –</option>
        ${['Mršavljenje', 'Snaga i mišićna masa', 'Kondicija', 'Bolja mobilnost / bolna leđa', 'Povratak nakon ozljede', 'Priprema za sport', 'Nešto drugo'].map((g) => `<option>${g}</option>`).join('')}</select></label>
      <label>Kad ti odgovara?<input name="times" maxlength="200" placeholder="npr. radnim danom poslije 17 h"></label>
      <label>Poruka<textarea name="message" rows="3" maxlength="1000" placeholder="Iskustvo s treningom, ozljede, pitanja…"></textarea></label>
      <label class="hp" aria-hidden="true">Web stranica<input name="website" tabindex="-1" autocomplete="off"></label>
      <button class="primary lg" style="width:100%;justify-content:center">Pošalji upit</button>
      <p class="small muted" style="margin:8px 0 0">Podatke vidi samo trener i koristi ih samo da ti se javi.</p>
    </form>
  </div></section>

  <footer class="lp-foot"><div class="lp-in row">
    <span>© ${new Date().getFullYear()} ${esc(t)} · osobni trener · ${esc(L.location)}</span><div class="spacer"></div>
    <a href="/trener">Prijava za trenera</a>
  </div></footer>`;

  // anatomija
  const info = $('#anatInfo');
  const pick = (k) => {
    const m = MUSCLES[k];
    $$('.mus').forEach((p) => p.classList.toggle('on', p.dataset.m === k));
    $$('.anat-chip').forEach((b) => b.classList.toggle('on', b.dataset.pick === k));
    info.innerHTML = `<div class="anat-la">${m.la}</div><h3>${m.hr}</h3><p>${m.fn}</p><p class="small"><b>Vježbe:</b> ${m.ex}</p>`;
  };
  $$('.mus').forEach((p) => { p.addEventListener('click', () => pick(p.dataset.m)); p.addEventListener('mouseenter', () => pick(p.dataset.m)); });
  $$('.anat-chip').forEach((b) => { b.onclick = () => pick(b.dataset.pick); });
  pick('gluteus');

  // karta se učitava tek na klik (bez kolačića trećih strana dok korisnik ne želi)
  $('#loadMap').onclick = () => {
    $('#map').innerHTML = `<iframe title="Karta: ${esc(L.location)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=${mapsQ}&z=15&output=embed"></iframe>`;
  };

  // upit
  const f = $('#leadForm');
  $$('[data-pkg]').forEach((a) => a.addEventListener('click', () => { f.message.value = `Zanima me ${a.dataset.pkg}.`; setTimeout(() => f.name.focus(), 300); }));
  $$('[data-book]').forEach((a) => a.addEventListener('click', () => { if (!f.message.value) f.message.value = 'Želim dogovoriti prvi trening.'; setTimeout(() => f.name.focus(), 300); }));
  $$('[data-ask]').forEach((a) => a.addEventListener('click', () => setTimeout(() => f.name.focus(), 300)));
  f.onsubmit = guard(async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(['name', 'contact', 'goal', 'times', 'message', 'website'].map((k) => [k, f[k].value]));
    await api('/api/leads', { method: 'POST', body });
    f.outerHTML = `<div class="card lp-form lp-sent"><div style="font-size:40px">✅</div><h3>Upit je poslan!</h3><p class="muted">Hvala, ${esc(body.name.split(' ')[0])}. ${esc(t)} će ti se javiti${body.contact ? ` na ${esc(body.contact)}` : ''}.</p></div>`;
    toast('Upit poslan');
  });
}

api('/api/public').then((p) => { P = p; render(); }).catch(() => { $('#lp').innerHTML = '<p style="text-align:center;padding:30vh 16px">Stranica trenutno nije dostupna. Pokušaj ponovno za minutu.</p>'; });
