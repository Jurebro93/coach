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
    text: `Bok Antonio! 👋 Ja sam tvoj vodič kroz <b>Coach</b>. Proći ćemo zajedno sve što aplikacija radi – <b>22 kratka zadatka</b>, otprilike 20–30 minuta.<br><br>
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
      To je ono što klijent vidi na mobitelu – bez računa i lozinke. Otvorit će se u novoj kartici, a vodič ide s tobom.`,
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
  { id: 'money', needs: ['money'], where: 'trainer', tab: 'money', title: 'Zarada i ciljevi',
    text: `Otvori karticu <b>Zarada i ciljevi</b>. Vidiš:<br>• koliko si zaradio i koliko je još zakazano ovaj tjedan/mjesec,<br>• koliko je <b>izgubljeno otkazivanjima</b>,<br>• graf zadnjih 8 tjedana,<br>• <b>savjete</b>: koliko treninga fali do cilja, tko često otkazuje, tko duguje.`,
    done: 'Gumb „Ponudi slobodne termine” šalje slobodne termine klijentima koji žele više – brz način da popuniš rupe.' },
  { id: 'settings', needs: ['settings'], where: 'trainer', tab: 'settings', title: 'Postavi svoja pravila i ciljeve',
    text: `U <b>Postavkama</b> namjesti: radno vrijeme po danima, godišnji/neradne dane, <b>pravilo otkazivanja</b> (npr. 24 h, naplata 50%) i <b>ciljeve zarade</b>. Promijeni nešto i klikni <b>Spremi postavke</b>.`,
    done: 'Pravila otkazivanja klijenti vide na dnu svoje stranice – jasno i bez rasprave.' },
  { id: 'trainerFeed', needs: ['trainerFeed'], where: 'trainer', tab: 'settings', show: '#trainerCal', title: 'Tvoj kalendar na mobitelu',
    text: `U Postavkama, dio <b>Tvoj kalendar</b>: klikni <b>Apple / iPhone</b> ili <b>Google Calendar</b>. Svi objavljeni treninzi (s imenima klijenata) bit će ti u kalendaru na mobitelu.`,
    done: 'Sad imaš cijeli raspored u džepu.' },
  { id: 'finish', needs: ['finish'], where: 'trainer', title: 'Gotovo! 🏆',
    text: `Prošao si sve funkcije! Tjedni ritam ukratko:<br>
      <b>Vikend:</b> › idući tjedan → ⟳ Iz stalnih termina → doradi → Objavi → WhatsApp.<br>
      <b>Tijekom tjedna:</b> Zahtjevi (jedan klik), 🔔 obavijesti, označi odrađeno.<br>
      <b>Kraj mjeseca:</b> Zarada i ciljevi, uplate.<br><br>
      Kad želiš krenuti s pravim klijentima: <b>Postavke → Kreni s pravim podacima</b> (briše demo klijente, zadržava tvoje postavke). Priručnik je uvijek dostupan na <a href="/vodic" target="_blank">/vodic</a>.`,
    button: 'Završi vodič', done: 'Sretno s treninzima! 💪' },
];

const isDone = (t, st) => t.needs.every((e) => st.done[e]);

/**
 * Montira chat-panel. opts.where = 'trainer' | 'client'; opts.goTab(tab) za navigaciju.
 */
export function mountGuide({ where, goTab }) {
  if (document.getElementById('guide')) return;
  if (!localStorage.getItem(KEY)) {
    if (where !== 'trainer') return; // klijentima se vodič ne prikazuje
    save({ done: {}, open: true, active: true });
  }
  const root = document.createElement('div');
  root.id = 'guide';
  document.body.append(root);

  let lastCount = -1;
  let showAll = false;
  function render(animateDone) {
    const st = load();
    if (!st.active) { root.innerHTML = `<button class="guide-fab" id="gOpen">🎓 Vodič</button>`; root.querySelector('#gOpen').onclick = () => { const s = load(); s.active = true; s.open = true; save(s); render(); }; return; }
    const doneCount = TASKS.filter((t) => isDone(t, st)).length;
    const current = TASKS.find((t) => !isDone(t, st));
    const history = TASKS.filter((t) => isDone(t, st));
    if (!st.open) {
      root.innerHTML = `<button class="guide-fab" id="gOpen">🎓 Vodič <span class="gprog">${doneCount}/${TASKS.length}</span></button>`;
      root.querySelector('#gOpen').onclick = () => { const s = load(); s.open = true; save(s); render(); };
      if (animateDone && doneCount > lastCount && lastCount >= 0) root.querySelector('#gOpen').classList.add('bump');
      lastCount = doneCount;
      return;
    }
    const otherSide = current && current.where !== where;
    root.innerHTML = `<div class="guide-panel" role="complementary" aria-label="Vodič">
      <header><div><b>🎓 Vodič kroz Coach</b><div class="gbar"><i style="width:${(doneCount / TASKS.length) * 100}%"></i></div></div>
        <span class="muted small">${doneCount}/${TASKS.length}</span>
        <button class="icon" id="gMin" title="Smanji">–</button></header>
      <div class="gchat" id="gChat">
        ${history.length > 1 ? `<button class="small ghost gmore" id="gMore">${showAll ? 'Sakrij' : 'Prikaži'} riješene zadatke (${history.length - 1})</button>` : ''}
        ${(showAll ? history : history.slice(-1)).map((t) => `<div class="gmsg bot past"><div class="gtitle">✅ ${t.title}</div></div>
          <div class="gmsg ok">${t.done}</div>`).join('')}
        ${current ? `<div class="gmsg bot cur">
            <div class="gtitle">${TASKS.indexOf(current) + 1}. ${current.title}</div>
            <div>${current.text}</div>
            ${otherSide ? `<div class="gnote">${current.where === 'client' ? '👉 Ovaj zadatak radiš na <b>klijentskoj stranici</b> (osobni link klijenta).' : '👉 Ovaj zadatak radiš u <b>trenerskoj aplikaciji</b> – vrati se u tu karticu preglednika.'}</div>` : ''}
            <div class="gactions">
              ${current.button ? `<button class="primary small" id="gDo">${current.button}</button>` : ''}
              ${!otherSide && (current.show || current.tab) ? '<button class="small" id="gShow">📍 Pokaži mi</button>' : ''}
              <button class="small ghost" id="gSkip">Preskoči</button>
            </div></div>`
          : '<div class="gmsg ok">Vodič je završen. 🏆 <button class="small" id="gRestart">Ponovi vodič</button></div>'}
      </div></div>`;
    const chat = root.querySelector('#gChat');
    chat.scrollTop = chat.scrollHeight;
    root.querySelector('#gMore')?.addEventListener('click', () => { showAll = !showAll; render(); });
    root.querySelector('#gMin').onclick = () => { const s = load(); s.open = false; save(s); render(); };
    root.querySelector('#gDo')?.addEventListener('click', () => {
      if (current.id === 'finish') { track('finish'); const s = load(); s.open = false; save(s); render(); return; }
      current.needs.forEach(track);
    });
    root.querySelector('#gSkip')?.addEventListener('click', () => current.needs.forEach(track));
    root.querySelector('#gShow')?.addEventListener('click', () => showMe(current));
    root.querySelector('#gRestart')?.addEventListener('click', () => { save({ done: {}, open: true, active: true }); render(); });
    lastCount = doneCount;
  }

  function showMe(t) {
    if (t.tab && goTab) goTab(t.tab);
    setTimeout(() => {
      const el = t.show && [...document.querySelectorAll(t.show)].find((x) => x.offsetParent !== null);
      if (!el) return;
      el.scrollIntoView({ behavior: 'instant', block: 'center' });
      el.classList.add('gpulse');
      setTimeout(() => el.classList.remove('gpulse'), 4000);
      // ako panel prekriva istaknuti element, skloni ga dok korisnik ne napravi zadatak
      const panel = root.querySelector('.guide-panel');
      if (panel) {
        const a = el.getBoundingClientRect(), b = panel.getBoundingClientRect();
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
          const s = load(); s.open = false; s.reopen = true; save(s); render();
        }
      }
    }, 250);
  }

  window.addEventListener('guide-update', () => render(true));
  window.addEventListener('storage', (e) => { if (e.key === KEY) render(true); });
  // svaki klik na WhatsApp link se broji
  document.addEventListener('click', (e) => { if (e.target.closest('a[href^="https://wa.me"]')) track('whatsapp'); }, true);
  render();
}
