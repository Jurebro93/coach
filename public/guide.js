// Interaktivni vodič: niz zadataka u obliku chata. Svaki zadatak se sam
// označi kao gotov kad korisnik napravi radnju (track('dogadaj')).
// Stanje je u localStorageu, pa se dijeli između trenerske i klijentske stranice
// u istom pregledniku (zadaci „očima klijenta”).

const KEY = 'coachGuide';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { done: {}, open: true, active: true }; } catch { return { done: {}, open: true, active: true }; } };
const save = (st) => localStorage.setItem(KEY, JSON.stringify(st));

export function track(event) {
  if (!localStorage.getItem(KEY)) return; // vodič nije pokrenut u ovom pregledniku (npr. pravi klijent)
  const st = load();
  if (!st.active || st.done[event]) return;
  st.done[event] = Date.now();
  if (st.reopen) { st.open = true; st.reopen = false; } // panel se sam sklonio s puta – vrati ga
  save(st);
  window.dispatchEvent(new CustomEvent('guide-update', { detail: event }));
}

export const guideActive = () => load().active;

/**
 * TASKS – svaki zadatak: id, needs (događaji koji ga završavaju), title, text (html),
 * where: 'trainer' | 'client', tab (kartica u trenerskoj aplikaciji), show (selektor za isticanje),
 * done (poruka pohvale).
 */
export const TASKS = [
  { id: 'start', needs: ['start'], where: 'trainer', title: 'Dobrodošao!',
    text: `Bok Antonio! 👋 Ja sam tvoj vodič kroz <b>Coach</b>. Proći ćemo zajedno sve što aplikacija radi – <b>27 kratkih zadataka</b>, otprilike 20–30 minuta. Vodič nije obavezan – aplikaciju možeš slobodno koristiti i bez njega. Panel smanjiš gumbom <b>▾ Smanji</b> ili ga sakriješ s <b>✕</b>, a vratiš ga u kartici <b>🎓 Nauči koristiti aplikaciju</b>.<br><br>
      U aplikaciji su <b>demo klijenti</b> (Ivana, Marko, Luka…) pa slobodno klikaj – ništa ne ide stvarnim ljudima. Na kraju jednim klikom brišeš demo i kreneš s pravim klijentima.`,
    button: 'Krenimo 💪', done: 'Super, idemo!' },

  // --- vikend: slaganje tjedna ---
  { id: 'nextWeek', needs: ['nextWeek'], where: 'trainer', tab: 'schedule', show: '#next', title: 'Otvori sljedeći tjedan',
    text: `Ovo je tvoj <b>tjedni raspored</b>. Svaka boja je jedan klijent, ✓ znači odrađeno.<br><br>
      Zamisli da je subota i slažeš raspored za idući tjedan. Klikni strelicu <b>›</b> pokraj datuma.`,
    done: 'Idući tjedan je još prazan – sad ćemo ga napuniti.' },
  { id: 'generate', needs: ['generate'], where: 'trainer', tab: 'schedule', show: '#gen', title: 'Složi tjedan iz stalnih termina',
    text: `Većina klijenata dolazi u iste termine. Klikni <b>⟳ Iz stalnih termina</b> – aplikacija sama upiše sve njihove treninge.<br><br>
      Treninzi se pojave kao <b>nacrt</b> (isprekidani rub). Klijenti nacrte <b>ne vide</b> dok ti ne objaviš tjedan.`,
    done: 'Cijeli tjedan u jednom kliku! Ako se nešto preklapa, aplikacija ti to javi i preskoči.' },
  { id: 'addSession', needs: ['addSession'], where: 'trainer', tab: 'schedule', show: '.cal .free', title: 'Dodaj trening ručno',
    text: `Maja radi u smjenama i nema stalni termin. Prijeđi mišem preko praznog polja u kalendaru (pojavi se <b>+ vrijeme</b>), klikni ga, odaberi <b>Maja Knežević</b> i klikni <b>Dodaj</b>.<br><br>
      <span class="muted">Savjet: gumb „Dodaj kao stalni termin” odmah ga sprema i za sve buduće tjedne.</span>`,
    done: 'Dodano. ★ uz ime klijenta znači da želi dodatne termine.' },
  { id: 'editSession', needs: ['editSession'], where: 'trainer', tab: 'schedule', show: '.ev.draft, .ev.scheduled', title: 'Promijeni trening',
    text: `Klikni na bilo koji trening. Promijeni mu <b>vrijeme</b> (ili dodaj bilješku, npr. „noge”) i klikni <b>Spremi</b>.<br><br>
      Ako je termin zauzet, aplikacija neće dopustiti preklapanje.`,
    done: 'Spremljeno. Kad je tjedan već objavljen, klijent automatski dobije obavijest o promjeni.' },
  { id: 'publish', needs: ['publish'], where: 'trainer', tab: 'schedule', show: '#pub', title: 'Objavi tjedan',
    text: `Kad si zadovoljan rasporedom, klikni zeleni gumb <b>Objavi tjedan</b> i potvrdi.<br><br>
      Svi nacrti postaju pravi treninzi: klijenti ih vide na svom linku i, ako su pretplaćeni, <b>pojave im se u kalendaru na mobitelu</b>.`,
    done: 'Tjedan je objavljen! 🎉' },
  { id: 'whatsapp', needs: ['whatsapp'], where: 'trainer', tab: 'schedule', title: 'Pošalji raspored na WhatsApp',
    text: `Nakon objave otvorio se popis klijenata. Klikni <b>WhatsApp</b> pored bilo kojeg imena – otvara se gotova poruka s njegovim terminima i linkom.<br><br>
      <span class="muted">Zatvorio si prozor? Isti gumb imaš u kartici svakog klijenta i u svakom treningu.</span>
      <br><span class="muted">(Demo brojevi nisu pravi – samo zatvori WhatsApp.)</span>`,
    done: 'Tako klijenti dobiju raspored bez prepisivanja. Najbolje im je jednom poslati link – dalje sve vide sami.' },

  // --- tijekom tjedna: zahtjevi ---
  { id: 'resolveRequest', needs: ['resolveRequest'], where: 'trainer', tab: 'requests', show: '.req', title: 'Riješi zahtjev klijenta',
    text: `Otvori karticu <b>Zahtjevi</b> (crveni broj = novi zahtjevi). Luka traži premještanje, a Maja dodatni trening.<br><br>
      Klijent ponudi do 3 termina koji mu odgovaraju – ti <b>klikneš jedan</b> i gotovo. Termin se premjesti, klijent dobije obavijest. Ili klikni <b>Odbij</b> i napiši zašto.`,
    done: 'Riješeno jednim klikom, bez dopisivanja. 👌' },
  { id: 'propose', needs: ['propose'], where: 'trainer', tab: 'schedule', show: '.ev.scheduled', title: 'Ti predloži klijentu novi termin',
    text: `I ti nekad trebaš pomaknuti termin (edukacija, natjecanje…). U <b>Rasporedu</b> klikni na neki budući trening → <b>Predloži klijentu drugi termin</b> → označi 1–3 slobodna termina → <b>Pošalji prijedlog</b>.`,
    done: 'Klijent sad vidi tvoj prijedlog i bira termin koji mu paše. Pogledajmo to njegovim očima!' },

  // --- očima klijenta ---
  { id: 'openClient', needs: ['openClient'], where: 'trainer', tab: 'clients', show: 'tr.click', title: 'Pogledaj aplikaciju očima klijenta',
    text: `Otvori karticu <b>Klijenti</b> i klikni klijenta kojem si upravo poslao prijedlog. U dijelu <b>Pristup i kalendar</b> klikni njegov <b>osobni link</b>.<br><br>
      To je ono što klijent vidi na mobitelu – bez računa i lozinke. <b>Svaki klijent ima svoj link i vidi samo svoje treninge</b>, nikad tuđe. Otvorit će se u novoj kartici, a vodič ide s tobom.`,
    done: 'Sad si u ulozi klijenta.' },
  { id: 'c_proposal', needs: ['c_proposal'], where: 'client', show: '.proposal', title: 'Kao klijent: prihvati prijedlog',
    text: `Na vrhu je narančasta kartica s tvojim prijedlogom. Klikni jedan od ponuđenih termina (✓).`,
    done: 'Klijent je odabrao termin, a ti si dobio obavijest. Nema poruka tipa „a može li ipak u…”.' },
  { id: 'c_calendar', needs: ['c_calendar'], where: 'client', show: '#calCard', title: 'Kao klijent: dodaj treninge u kalendar',
    text: `U kartici <b>Dodaj u kalendar</b> klijent jednom klikne <b>iPhone / Apple</b> ili <b>Google Calendar</b> – i od tada mu se svi treninzi i promjene sami pojavljuju u kalendaru, s podsjetnikom.<br><br>Klikni jedan od gumbova (možeš odustati u kalendaru).`,
    done: 'To je glavna stvar za klijente: nikad više „kad sam ja ovaj tjedan?”.' },
  { id: 'c_request', needs: ['c_request'], where: 'client', show: '[data-move]', title: 'Kao klijent: zatraži promjenu',
    text: `Klikni <b>Promijeni</b> kod nekog treninga. Klijent vidi <b>samo stvarno slobodne termine</b> – nikad tuđe treninge. Odaberi 1–3 termina i pošalji.`,
    done: 'Zahtjev je stigao tebi u karticu Zahtjevi.' },
  { id: 'c_billing', needs: ['c_billing'], where: 'client', show: '#billCard', title: 'Kao klijent: uplate i paketi',
    text: `Na kartici <b>Uplate i paketi</b> klijent vidi svoju <b>cijenu treninga</b> i <b>kad mu je sljedeća uplata</b> i koliko. Ako ima paket, vidi koliko mu je treninga ostalo.<br><br>
      Klikni <b>Paketi – plati unaprijed</b> i pogledaj ponudu (bez popusta – samo plaćanje unaprijed). <span class="muted">(Ako klijent već čeka potvrdu paketa, gumb se ne prikazuje – tada samo pogledaj karticu i klikni Preskoči.)</span><br><br>
      <span class="muted">Vodič možeš smanjiti gumbom <b>▾ Smanji</b> da vidiš cijeli ekran.</span>`,
    done: 'Klijent odabere paket, a ti ga potvrđuješ u Zahtjevima.' },
  { id: 'c_cancel', needs: ['c_cancel'], where: 'client', show: '[data-cancel]', title: 'Kao klijent: otkaži trening',
    text: `Klikni <b>Otkaži</b> kod najbližeg treninga. Ako je manje od 24 h do treninga, klijent vidi jasno upozorenje <b>koliko će platiti</b> i ponudu da radije premjesti termin.<br><br>Potvrdi otkazivanje.`,
    done: 'Otkazano. Oslobođeni termin automatski je ponuđen klijentima koji žele dodatne treninge. Vrati se u svoju karticu (trener).' },

  // --- natrag kod trenera ---
  { id: 'bell', needs: ['bell'], where: 'trainer', show: '#bell', title: 'Pogledaj obavijesti',
    text: `Vrati se u svoju aplikaciju i klikni <b>🔔 zvonce</b> gore desno. Tu vidiš sva otkazivanja, prihvaćene prijedloge i nove zahtjeve.`,
    done: 'Kasno otkazivanje je automatski označeno za naplatu prema tvojim pravilima.' },
  { id: 'status', needs: ['status'], where: 'trainer', tab: 'schedule', show: '.ev.completed, .ev.scheduled', title: 'Označi odrađeno / nije došao',
    text: `Nakon treninga: vrati se na <b>ovaj tjedan</b> (gumb „Danas”), klikni prošli trening i označi <b>✓ Odrađen</b> ili <b>Nije došao/la</b>.<br><br>
      <span class="muted">Brže: ako se pojavi zelena traka „X prošlih termina…”, klikni „Označi sve kao odrađene”.</span>`,
    done: 'Nedolazak se naplaćuje prema pravilu iz Postavki i vidi se u statistici klijenta.' },
  { id: 'clientSetup', needs: ['addClient', 'addRecurring'], where: 'trainer', tab: 'clients', show: '#add', title: 'Dodaj novog klijenta',
    text: `U <b>Klijentima</b> klikni <b>+ Novi klijent</b>, upiši ime, cijenu i mobitel → <b>Dodaj klijenta</b>. Zatim mu u istom prozoru dodaj <b>stalni termin</b> (dan + vrijeme → „+ Dodaj”).`,
    done: 'Od idućeg tjedna „Iz stalnih termina” ga automatski stavlja u raspored.' },
  { id: 'payment', needs: ['payment'], where: 'trainer', tab: 'clients', show: 'td.neg, tr.click', title: 'Evidentiraj uplatu',
    text: `U tablici klijenata crveno piše tko <b>duguje</b>. Klikni takvog klijenta (npr. Luka) i u dijelu <b>Plaćanja</b> upiši iznos → <b>Evidentiraj uplatu</b>.`,
    done: 'Stanje je ažurirano. Klijent svoje stanje vidi i na svom linku.' },
  { id: 'package', needs: ['package'], where: 'trainer', tab: 'requests', show: '.pkreq', title: 'Potvrdi paket treninga',
    text: `Petra je zatražila <b>Paket 8 treninga</b>. To je plaćanje unaprijed, bez popusta: 8 × 30 € = 240 €. U <b>Zahtjevima</b> klikni <b>✓ Potvrdi paket</b>.<br><br>
      <span class="muted">Pakete (broj treninga, trajanje) uređuješ u Postavkama, a paket možeš dodijeliti i sam u kartici klijenta. Tamo mijenjaš i osobnu cijenu treninga i dan uplate za svakog klijenta.</span>`,
    done: 'Paket je aktivan: treninzi se troše iz paketa i ne naplaćuju se pojedinačno. Klijent vidi koliko mu je ostalo.' },
  { id: 'lead', needs: ['lead'], where: 'trainer', tab: 'requests', show: '.lead', title: 'Upit novog klijenta',
    text: `Na tvojoj web stranici potencijalni klijenti šalju <b>upit</b>. Stižu na vrh <b>Zahtjeva</b> (i u 🔔). Ovdje je demo upit od Nikole.<br><br>
      Klikni <b>+ Dodaj kao klijenta</b> – Nikola postaje klijent s osobnim linkom koji mu odmah možeš poslati.`,
    done: 'Od upita do klijenta u jednom kliku. Kad mu pošalješ link, vidi svoje treninge.' },
  { id: 'landing', needs: ['landing'], where: 'trainer', tab: 'settings', show: '#landingLink', title: 'Tvoja web stranica',
    text: `U <b>Postavkama → Tvoja web stranica</b> upisuješ tekst o sebi, usluge, cijenu i kontakt. Paketi i lokacija prikazuju se automatski, a recenzije samo one koje odobriš.<br><br>
      Klikni link stranice i pogledaj je očima novog klijenta.`,
    done: 'Taj link možeš staviti na Instagram ili Google profil – upiti stižu ravno u aplikaciju.' },
  { id: 'money', needs: ['money'], where: 'trainer', tab: 'money', title: 'Zarada i ciljevi',
    text: `Otvori karticu <b>Zarada i ciljevi</b>. Vidiš:<br>• koliko si zaradio i koliko je još zakazano ovaj tjedan/mjesec,<br>• koliko je <b>izgubljeno otkazivanjima</b>,<br>• graf zadnjih 8 tjedana,<br>• <b>savjete</b>: koliko treninga fali do cilja, tko često otkazuje, tko duguje.`,
    done: 'Gumb „Ponudi slobodne termine” šalje slobodne termine klijentima koji žele više – brz način da popuniš rupe.' },
  { id: 'settings', needs: ['settings'], where: 'trainer', tab: 'settings', title: 'Postavi svoja pravila i ciljeve',
    text: `U <b>Postavkama</b> namjesti: radno vrijeme po danima, godišnji/neradne dane, <b>pravilo otkazivanja</b> (npr. 24 h, naplata 50%) i <b>ciljeve zarade</b>. Promijeni nešto i klikni <b>Spremi postavke</b>.`,
    done: 'Pravila otkazivanja klijenti vide na dnu svoje stranice – jasno i bez rasprave.' },
  { id: 'trainerFeed', needs: ['trainerFeed'], where: 'trainer', tab: 'settings', show: '#trainerCal', title: 'Tvoj kalendar na mobitelu',
    text: `U Postavkama, dio <b>Tvoj kalendar</b>: klikni <b>Apple / iPhone</b> ili <b>Google Calendar</b>. Svi objavljeni treninzi (s imenima klijenata) bit će ti u kalendaru na mobitelu.`,
    done: 'Sad imaš cijeli raspored u džepu.' },
  { id: 'feedback', needs: ['feedback'], where: 'trainer', show: '#fbBtn', title: 'Predloži što dodati',
    text: `Ovo je prva verzija i raste prema tvojim potrebama. Klikni <b>💡 Prijedlog</b> gore desno i napiši što ti fali.<br><br>
      <b>Primjeri</b> (ovo još <b>ne postoji</b> u aplikaciji – samo ideje):<br>
      • koji <b>dio tijela</b> je klijent radio (noge, leđa…)<br>• <b>što je radio</b> – vježbe na treningu<br>• upis <b>težina</b> tijekom treninga, da se zapamti napredak<br>• bilješke o <b>problemima s mobilnošću</b> i ozljedama`,
    done: 'Hvala! Prijedlog je spremljen – po njemu ćemo dodavati nove funkcije.' },
  { id: 'finish', needs: ['finish'], where: 'trainer', title: 'Gotovo! 🏆',
    text: `Prošao si sve funkcije! Tjedni ritam ukratko:<br>
      <b>Vikend:</b> › idući tjedan → ⟳ Iz stalnih termina → doradi → Objavi → WhatsApp.<br>
      <b>Tijekom tjedna:</b> Zahtjevi (jedan klik), 🔔 obavijesti, označi odrađeno.<br>
      <b>Kraj mjeseca:</b> Zarada i ciljevi, uplate.<br><br>
      Kad želiš krenuti s pravim klijentima: <b>Postavke → Kreni s pravim podacima</b> (briše demo klijente, zadržava tvoje postavke). Priručnik je uvijek dostupan na <a href="/vodic" target="_blank">/vodic</a>.`,
    button: 'Završi vodič', done: 'Sretno s treninzima! 💪' },
];

const isDone = (t, st) => t.needs.every((e) => st.done[e]);
export const guideProgress = () => { const st = load(); return { done: TASKS.filter((t) => isDone(t, st)).length, total: TASKS.length }; };
export const guideComplete = () => TASKS.every((t) => isDone(t, load()));

let api = null; // { goTab, where, rerender }

/** HTML chata: povijest (sažeta), trenutni zadatak s gumbima. */
function chatHtml({ full, showAll, where }) {
  const st = load();
  const current = TASKS.find((t) => !isDone(t, st));
  const history = TASKS.filter((t) => isDone(t, st));
  const visible = full || showAll ? history : history.slice(-1);
  const otherSide = current && current.where !== where;
  return `
    ${!full && history.length > 1 ? `<button class="small ghost gmore" data-g="more">${showAll ? 'Sakrij' : 'Prikaži'} riješene zadatke (${history.length - 1})</button>` : ''}
    ${visible.map((t) => `<div class="gmsg bot past"><div class="gtitle">✅ ${TASKS.indexOf(t) + 1}. ${t.title}</div></div>
      <div class="gmsg ok">${t.done}</div>`).join('')}
    ${current ? `<div class="gmsg bot cur">
        <div class="gtitle">${TASKS.indexOf(current) + 1}. ${current.title}</div>
        <div>${current.text}</div>
        ${otherSide ? `<div class="gnote">${current.where === 'client' ? '👉 Ovaj zadatak radiš na <b>klijentskoj stranici</b> (osobni link klijenta).' : '👉 Ovaj zadatak radiš u <b>trenerskoj aplikaciji</b> – vrati se u tu karticu preglednika.'}</div>` : ''}
        <div class="gactions">
          ${current.button ? `<button class="primary small" data-g="do">${current.button}</button>` : ''}
          ${!otherSide && !current.button ? `<button class="${full ? 'primary' : ''} small" data-g="show">${full ? 'Kreni →' : '📍 Pokaži mi'}</button>` : ''}
          <button class="small ghost" data-g="skip">Preskoči</button>
        </div></div>`
      : `<div class="gmsg ok">Naučio si koristiti aplikaciju! 🏆 <button class="small" data-g="restart">Ponovi vodič</button></div>`}`;
}

function wire(root, { rerender, onShow }) {
  const st = load();
  const current = TASKS.find((t) => !isDone(t, st));
  root.querySelectorAll('[data-g]').forEach((b) => {
    b.onclick = () => {
      const a = b.dataset.g;
      if (a === 'more') return rerender({ toggleAll: true });
      if (a === 'restart') { save({ done: {}, open: true, active: true }); return notify(); }
      if (a === 'show') return onShow(current);
      if (a === 'do' || a === 'skip') current.needs.forEach(track);
    };
  });
}

function notify() { window.dispatchEvent(new CustomEvent('guide-update')); }

/** Kreni na mjesto gdje se zadatak radi i istakni gumb. */
function showMe(t, panelRoot) {
  if (!api) return;
  const s0 = load();
  if (s0.hidden) { s0.hidden = false; s0.open = true; save(s0); notify(); } // „Kreni” vraća skriveni vodič
  if (t.tab) api.goTab(t.tab);
  else if (api.currentTab?.() === 'learn') api.goTab('schedule');
  setTimeout(() => {
    const el = t.show && [...document.querySelectorAll(t.show)].find((x) => x.offsetParent !== null);
    if (!el) return;
    el.scrollIntoView({ behavior: 'instant', block: 'center' });
    el.classList.add('gpulse');
    setTimeout(() => el.classList.remove('gpulse'), 4000);
    // ako panel prekriva istaknuti element, skloni ga dok korisnik ne napravi zadatak
    const panel = panelRoot?.querySelector('.guide-panel');
    if (panel) {
      const a = el.getBoundingClientRect(), b = panel.getBoundingClientRect();
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
        const s = load(); s.open = false; s.reopen = true; save(s); notify();
      }
    }
  }, 300);
}

/** Početni ekran „Nauči koristiti aplikaciju” (cijela stranica). */
export function renderLearn(container) {
  const { done, total } = guideProgress();
  const st = load();
  const complete = done === total;
  container.innerHTML = `
    <div class="learn">
      <div class="learn-head">
        <div><h1>🎓 Nauči koristiti aplikaciju</h1>
        <p class="muted">${complete ? 'Prošao si sve zadatke – aplikacija je tvoja!' : `Prođi ${total} kratkih zadataka (20–30 min). Svaki se sam označi kad ga napraviš u aplikaciji. Vodič nije obavezan – aplikaciju možeš koristiti i bez njega.`}</p></div>
        <div class="learn-score"><b>${done}</b>/${total}</div>
      </div>
      <div class="gbar big"><i style="width:${(done / total) * 100}%"></i></div>
      <div class="row" style="margin:16px 0">
        <button class="${complete ? 'primary' : ''}" data-learn="schedule">${complete ? 'Otvori raspored →' : 'Preskoči vodič – idi na raspored →'}</button>
        ${!complete ? `<button data-gpanel>${st.hidden ? '🎓 Prikaži vodič u kutu ekrana' : '🙈 Sakrij vodič iz kuta ekrana'}</button>` : ''}
        <button data-learn="feedback">💡 Predloži što dodati</button></div>
      <div class="learn-grid">
        <div class="gchat learn-chat">${chatHtml({ full: true, where: 'trainer' })}</div>
        <div class="card learn-list"><h3>Svi zadaci</h3><ol>
          ${TASKS.map((t) => `<li class="${isDone(t, st) ? 'done' : ''}">${isDone(t, st) ? '✅' : '⬜'} ${t.title}${t.where === 'client' ? ' <span class="chip">klijent</span>' : ''}</li>`).join('')}
        </ol><p class="small muted">Pisani priručnik: <a href="/vodic" target="_blank">/vodic</a></p></div>
      </div>
    </div>`;
  const chat = container.querySelector('.learn-chat');
  chat.scrollTop = chat.scrollHeight;
  wire(container, { rerender: () => renderLearn(container), onShow: (t) => showMe(t, document.getElementById('guide')) });
  container.querySelectorAll('[data-learn]').forEach((b) => { b.onclick = () => api?.onLearnAction?.(b.dataset.learn); });
  const gp = container.querySelector('[data-gpanel]');
  if (gp) gp.onclick = () => { const s = load(); s.hidden = !s.hidden; s.open = !s.hidden; save(s); renderLearn(container); notify(); };
}

/**
 * Montira plutajući chat-panel. where = 'trainer' | 'client'.
 * goTab(tab), currentTab(), onLearnAction(action) – iz trenerske aplikacije.
 */
export function mountGuide({ where, goTab, currentTab, onLearnAction, onProgress }) {
  api = { where, goTab, currentTab, onLearnAction, onProgress };
  if (document.getElementById('guide')) return refreshGuide();
  if (!localStorage.getItem(KEY)) {
    if (where !== 'trainer') return; // klijentima se vodič ne prikazuje
    // na mobitelu vodič kreće smanjen da ne prekriva ekran
    save({ done: {}, open: window.innerWidth > 720, active: true });
  }
  const root = document.createElement('div');
  root.id = 'guide';
  document.body.append(root);

  let lastCount = -1;
  let showAll = false;
  function render(animate) {
    const st = load();
    // na početnom ekranu vodiča plutajući panel nije potreban
    if (currentTab?.() === 'learn') { root.innerHTML = ''; return; }
    const { done, total } = guideProgress();
    if (done === total || st.hidden) { root.innerHTML = ''; return; }
    const hide = (e) => {
      e.stopPropagation();
      const s = load(); s.hidden = true; s.open = false; s.reopen = false; save(s); render();
      if (where === 'trainer') import('./common.js').then(({ toast }) => toast('Vodič je skriven – vraćaš ga u kartici 🎓 Nauči koristiti aplikaciju'));
    };
    if (!st.open) {
      root.innerHTML = `<div class="guide-fab-wrap"><button class="guide-fab" data-g="open" title="Otvori vodič">🎓 ${where === 'client' ? 'Vodič' : 'Nauči aplikaciju'} <span class="gprog">${done}/${total}</span> ▴</button><button class="guide-x" data-g="hide" title="Sakrij vodič">✕</button></div>`;
      root.querySelector('[data-g=open]').onclick = () => { const s = load(); s.open = true; save(s); render(); };
      root.querySelector('[data-g=hide]').onclick = hide;
      if (animate && done > lastCount && lastCount >= 0) root.querySelector('.guide-fab').classList.add('bump');
      lastCount = done;
      return;
    }
    root.innerHTML = `<div class="guide-panel" role="complementary" aria-label="Vodič">
      <header><div><b>🎓 Nauči koristiti aplikaciju</b><div class="gbar"><i style="width:${(done / total) * 100}%"></i></div></div>
        <span class="muted small">${done}/${total}</span>
        <button class="small ghost" data-g="min" title="Smanji vodič da vidiš cijeli ekran">▾ Smanji</button>
        <button class="icon small" data-g="hide" title="Sakrij vodič">✕</button></header>
      <div class="gchat">${chatHtml({ full: false, showAll, where })}</div></div>`;
    const chat = root.querySelector('.gchat');
    chat.scrollTop = chat.scrollHeight;
    const minimize = () => { const s = load(); s.open = false; s.reopen = false; save(s); render(); };
    root.querySelector('[data-g=min]').onclick = (e) => { e.stopPropagation(); minimize(); };
    root.querySelector('.guide-panel header').onclick = minimize; // dodir na zaglavlje također smanjuje
    root.querySelector('.guide-panel [data-g=hide]').onclick = hide;
    wire(root, { rerender: ({ toggleAll } = {}) => { if (toggleAll) showAll = !showAll; render(); }, onShow: (t) => showMe(t, root) });
    lastCount = done;
  }
  refreshGuide = render;

  window.addEventListener('guide-update', () => { render(true); api?.onProgress?.(); });
  window.addEventListener('storage', (e) => { if (e.key === KEY) { render(true); api?.onProgress?.(); } });
  // svaki klik na WhatsApp link se broji
  document.addEventListener('click', (e) => { if (e.target.closest('a[href^="https://wa.me"]')) track('whatsapp'); }, true);
  render();
}

export let refreshGuide = () => {};
