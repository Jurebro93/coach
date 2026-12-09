# Coach – tjedni raspored treninga za personalnog trenera

MVP aplikacija za trenera (Antonio) koji vikendom slaže raspored za idući tjedan za sve klijente,
i za klijente koji trebaju znati kad im je trening, dobiti ga u kalendar i moći zatražiti promjenu.

```bash
npm start            # http://localhost:3000/trener  (PIN 1234; tajni trenerski link je u Postavkama)
npm test             # testovi poslovne logike
npm run reset        # vrati demo podatke
```

Nema vanjskih ovisnosti (Node ≥ 20, bez `npm install`). Podaci se spremaju u `data/db.json`;
pri prvom pokretanju generiraju se demo podaci (8 klijenata, 6 tjedana povijesti). U konzoli
servera ispisuje se primjer klijentskog linka.

**Javna probna verzija:** https://coach-1976.onrender.com (web stranica trenera) · priručnik: `/vodic`

Pristup je samo preko tajnih linkova: trener `/trener/<token>` (u Postavkama; rezervno `/trener` + PIN),
svaki klijent `/c/<token>` i vidi samo svoje treninge. Naslovna `/` je javna web stranica trenera
(usluge, primjeri aplikacije, anatomija, cijene i paketi, recenzije, lokacija, obrazac za upit) i ne
otkriva nikakve podatke o klijentima.

Kartica **🎓 Nauči koristiti aplikaciju**: 27 zadataka u obliku chata koji vode kroz sve
funkcije i sami se označe kad ih napraviš (uključujući zadatke „očima klijenta”).
Vodič nije obavezan: aplikacija se otvara na rasporedu, a vodič je panel u kutu koji se može
smanjiti (▾ Smanji) ili sakriti (✕) i vratiti u kartici 🎓. Gumb **💡 Prijedlog** sprema ideje trenera za nove funkcije (`GET /api/feedback`).

### Objava (Render)
- `render.yaml` je Blueprint: besplatni web servis + besplatni Postgres (`DATABASE_URL` se spaja automatski).
- Bez `DATABASE_URL` podaci idu u `data/db.json`; s njim u Postgres (tablica `coach_state`), pa preživljavaju restart.
- Besplatni servis se uspava nakon ~15 min neaktivnosti; prvo otvaranje nakon toga traje ~1 min.
- Besplatna Render baza **istječe nakon 30 dana** – prije toga je treba prebaciti na plaćeni plan ili izvesti podatke.
- Rezervni PIN (za `/trener` ako se izgubi link) mijenja se u Postavkama; `TRAINER_PIN` ga postavlja pri prvom pokretanju.

---

## 1. Istraživanje

### Problem (iz razgovora)
- Trener radi raspored **ručno, svaki vikend**, za cijeli tjedan i sve klijente.
- Dio klijenata ima **stalne termine**, dio je fleksibilan (smjene, putovanja).
- **Sve više zadnjih otkazivanja** → rupe u rasporedu i izgubljen prihod.
- Komunikacija ide porukama: tko je kad, tko bi htio promjenu, tko bi uzeo slobodan termin.

### Što rade postojeći alati
| Alat | Jaka strana | Što nedostaje za ovaj slučaj |
|---|---|---|
| ABC Trainerize | Treninzi + prehrana + booking, sinkronizacija s Google/Apple/Outlook kalendarom | Skup, fokus na online coaching i programe; nema „složi tjedan pa objavi” tok |
| TrueCoach / Everfit | Programiranje treninga | Raspored je sporedan |
| Acuity / Cal.com / Calendly | Odličan samostalni booking, podsjetnici s linkom za promjenu | Generički, nema stalnih termina po klijentu, zarade, naplate kasnog otkazivanja |
| Glofox / Mindbody | Teretane i grupni treninzi, liste čekanja | Pretežak i preskup za jednog trenera |

Zajednički obrasci u industriji (vidi izvore):
1. **Stalni (recurring) termini** – klijent „drži” isti termin svaki tjedan; promjena jednog
   termina ne smije pokvariti uzorak.
2. **Pravilo otkazivanja s rokom** (najčešće 24 h) – do roka besplatno, nakon toga naplata
   (cijela ili dio) ili gubitak termina iz paketa. Bez jasnog pravila zadnja otkazivanja rastu.
3. **Lista čekanja / ponuda oslobođenih termina** – kad netko otkaže, termin se odmah nudi drugima.
4. **Kalendar klijenta** – događaji se automatski pojavljuju u Google/Apple kalendaru, s podsjetnikom.
5. **Praćenje plaćanja/paketa** uz raspored.

### Zaključak → što MVP radi drugačije
- Tok rada prati **Antonijevu stvarnu naviku**: vikendom „generiraj tjedan iz stalnih termina →
  dotjeraj → objavi”. Klijenti ništa ne vide dok tjedan nije objavljen (nacrti).
- Klijent **ne treba račun ni aplikaciju** – dobiva osobni link (WhatsApp) i jednom se pretplati
  na kalendar. Sve promjene stižu same (iCal feed s `SEQUENCE`, otkazani termini nestaju).
- **Zahtjevi u oba smjera**: klijent traži premještanje/dodatni trening birajući samo iz
  *stvarno slobodnih* termina; Antonio može klijentu predložiti 1–3 alternative, klijent klikne jednu.
- **Zarada i ciljevi** su na istom mjestu kao raspored: koliko je zarađeno, koliko je zakazano,
  koliko je izgubljeno otkazivanjima, tko duguje i tko najčešće otkazuje.
- WhatsApp kao kanal (dominantan u HR) – bez integracije, preko `wa.me` linkova s gotovom porukom.

---

## 2. Funkcionalnosti MVP-a

### Trener (`/`, PIN)
- **Tjedni kalendar** s radnim vremenom, slobodnim terminima (klik = dodaj), oznakom „sada”,
  bojama po klijentu i statusima (nacrt, zakazano, odrađeno, otkazano, kasno otkazano, nije došao).
- **Iz stalnih termina** – nacrti za cijeli tjedan jednim klikom; preklapanja se preskaču i prikazuju.
- **Kopiraj prošli tjedan** – za fleksibilne klijente.
- **Objavi tjedan** → klijenti dobivaju obavijest, kalendari se ažuriraju; nakon objave lista
  klijenata s gumbom „WhatsApp” i već složenom porukom s njihovim terminima.
- Trening: premjesti, promijeni trajanje/cijenu/bilješku, otkaži, označi kasno otkazivanje /
  nedolazak / odrađeno, **predloži klijentu drugi termin**, „Dodaj kao stalni termin”.
- **Zahtjevi**: prihvaćanje jednim klikom na ponuđeni termin (zauzeti termini su precrtani),
  odbijanje s porukom, pregled vlastitih prijedloga.
- **Klijenti**: stalni termini, cijena, cilj, dolaznost i % otkazivanja (8 tjedana), stanje
  računa, evidencija uplata, osobni link (+ generiranje novog), „želi dodatne termine”.
- **Zarada i ciljevi**: napredak prema tjednom/mjesečnom cilju zarade i broja treninga,
  prognoza, izgubljeno otkazivanjima, popunjenost, graf 8 tjedana, tablica po klijentu i
  **savjeti** (koliko treninga fali do cilja, tko često otkazuje, tko duguje) + „Ponudi slobodne
  termine” klijentima koji žele više.
- **Postavke**: radno vrijeme po danu, neradni dani/godišnji, pravila otkazivanja (rok, % naplate,
  % za nedolazak), minimalna najava, trajanje, ciljevi, trenerov vlastiti iCal feed.

- **Paketi i naplata**: osobna cijena treninga po klijentu (vrijedi i za zakazane buduće treninge),
  dan uplate (zadani ili po klijentu), sljedeća uplata (datum + iznos), paketi = plaćanje unaprijed
  bez popusta (N × cijena treninga, zadano 30 €) – klijent traži, trener potvrđuje ili sam dodjeljuje;
  treninzi u paketu ne naplaćuju se ponovno.
- **🔗 Linkovi klijenata**: svi osobni linkovi na jednom mjestu (kopiraj / WhatsApp / otvori).
- **Upiti i recenzije**: upiti s web stranice u Zahtjevima („Dodaj kao klijenta”), recenzije klijenata
  se objavljuju tek nakon odobrenja.

### Web stranica (`/`, javno)
- Hero s „Bukiraj trening”, značajke aplikacije (rezerviraj, promijeni/otkaži, plati unaprijed, prati
  napredak, kalendar), primjeri ekrana, usluge, interaktivna anatomija (HR + latinski nazivi),
  cijene i paketi, odobrene recenzije, lokacija (karta se učitava tek na klik), obrazac za upit
  (honeypot + ograničenje 5 upita/sat po IP-u), gumb „Prijava za trenera”.
- Sadržaj se uređuje u Postavkama → Tvoja web stranica. Nema izmišljenih recenzija ni podataka.

### Klijent (`/c/<osobni-token>`, mobitel)
- Sljedeći trening s odbrojavanjem, popis nadolazećih i prošlih treninga.
- **Dodaj u kalendar** (Apple `webcal://`, Google Calendar, kopiraj link) – pretplata, ne jednokratni uvoz.
- **Zatraži promjenu** – bira do 3 slobodna termina, stari termin vrijedi dok trener ne potvrdi.
- **Otkaži** – jasno upozorenje ako je unutar roka i koliko će se naplatiti, uz ponudu premještanja.
- **Prijedlozi trenera** – prihvati jedan od ponuđenih termina ili odbij.
- **Dodatni trening** i „Javi mi kad se oslobodi termin” (dobiva obavijest kad netko otkaže).
- Mini statistika: treninzi ovaj mjesec, niz dolazaka, stanje računa; pravila otkazivanja.
- **Uplate i paketi**: cijena treninga, sljedeća uplata, potrošnja paketa, odabir paketa (plaćanje unaprijed, bez popusta – svaki trening 30 €).
- **Recenzija** za stranicu trenera (objavljuje se nakon odobrenja).
- Vodič (samo kad ga trener isprobava) se može smanjiti gumbom „▾ Smanji”.

---

## 3. Tehnički pregled

```
server.js        HTTP API + statika + iCal feedovi (bez frameworka)
lib/logic.js     poslovna pravila: slobodni termini, generiranje/objava tjedna,
                 otkazivanje i naplata, zahtjevi, statistika i savjeti
lib/ics.js       iCalendar (RFC 5545) s Europe/Zagreb VTIMEZONE i podsjetnikom
lib/time.js      "zidno" vrijeme u Europe/Zagreb (bez problema s ljetnim vremenom)
lib/seed.js      demo podaci
public/          trenerska aplikacija (app.js) i klijentska stranica (client.js), vanilla JS
test/            node:test testovi logike
```

- Autentikacija: trener PIN (`TRAINER_PIN` env pri prvom pokretanju) → token; klijenti preko
  tajnog linka (kao Calendly/Doodle linkovi). Link se može poništiti.
- Varijable: `PORT`, `DB_FILE`, `TRAINER_PIN`.
- Feedovi: `/cal/c/<token>.ics` (klijent), `/cal/trainer/<token>.ics` (trener, vidi Postavke).
  Za pretplatu kalendar mora moći doći do servera – lokalni `localhost` radi samo na istom računalu;
  za mobitele aplikaciju treba postaviti na javnu adresu (HTTPS).
- Google Calendar osvježava pretplaćene kalendare sporo (nekoliko sati do ~24 h); Apple brže.
  Zato klijent uvijek ima i link s aktualnim stanjem, a važne promjene idu i kao obavijest/WhatsApp.

---

## 4. Sljedeći koraci (nakon MVP-a)
1. **Pravi hosting + baza** (npr. Postgres) i HTTPS domena – preduvjet za kalendar na mobitelima.
2. **Push/e-mail/WhatsApp Business obavijesti** automatski (sada su u aplikaciji + ručni `wa.me`).
3. **Paketi treninga** (npr. 8/12 mjesečno) i online plaćanje; automatska naplata kasnog otkazivanja.
4. **Pametni prijedlog rasporeda**: kod premještanja predloži termine koje klijent obično može
   (iz povijesti), auto-popunjavanje rupa s klijentima s liste čekanja.
5. Dvosmjerna sinkronizacija s Antonijevim Google kalendarom (privatne obveze blokiraju termine).
6. Mali grupni treninzi (kapacitet > 1 po terminu – logika već podržava `capacityPerSlot`).
7. Bilješke o napretku po treningu (težine, mjerenja) i podsjetnik na ciljeve klijenta.

### Izvori istraživanja
- [Trainero – Best Personal Trainer Scheduling Software 2026](https://blog.trainero.com/personal-trainer-scheduling-software/)
- [Mindbody – Booking & scheduling software for personal training](https://www.mindbodyonline.com/business/education/blog/booking-scheduling-software-personal-training)
- [Trainerize – Personal trainer scheduling software](https://www.trainerize.com/blog/personal-trainer-scheduling-software/)
- [Trainerize – Scheduling app for business](https://www.trainerize.com/blog/scheduling-app-for-business/)
- [SchedulingKit – Personal trainers](https://schedulingkit.com/industries/personal-trainers)
- [Cal.com – Scheduling for fitness](https://cal.com/fr/scheduling/fitness)
- [Jotform – Scheduling apps for personal trainers 2026](https://www.jotform.com/blog/scheduling-apps-for-personal-trainers/)
- [Capterra – Trainerize vs TrueCoach](https://www.capterra.com/compare/140262-155784/Trainerize-vs-truecoach)
- [Exercise.com – Acuity Scheduling vs Glofox](https://www.exercise.com/grow/comparison/acuity-scheduling-vs-glofox)
