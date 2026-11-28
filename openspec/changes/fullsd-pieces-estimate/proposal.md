# Change: Piese FullSD — căutare automată și transmitere în deviz

## Why

Piesele ajung în aplicație din două surse: adăugate manual aici („Adaugă piesă”) sau trimise din FullSD (fullsd.com). Azi nu se văd diferențe între ele. Piesele din FullSD aparțin unei mașini concrete și operatorul le-a cerut deja, deci:

- căutarea ar trebui să pornească fără încă un click;
- ofertele alese ar trebui să ajungă în devizul mașinii, nu doar într-un CSV local (`implementation-plan.md`: „transfer direct în devizul FullSD: task separat”).

Piesele locale nu au mașină/deviz, deci rămân neschimbate.

## What Changes

- Fiecare piesă are o **origine**: `fullsd` sau `local`.
- Piesele `fullsd` afișează o iconiță FullSD în header-ul cardului (lângă numele piesei).
- Piesele `fullsd` pornesc căutarea **automat** la primire (fără buton „Începe căutarea”).
- Numai piesele `fullsd` au secțiunea **Deviz** (selecția de oferte + butonul „Trimite în deviz”). Piesele `local` nu o afișează.
- „Trimite în deviz” adaugă liniile alese la devizul mașinii din FullSD. Dacă mașina nu are deviz, **se creează**.
- Comunicarea rămâne exclusiv HTTP către FullSD (fără importuri din `next-services`).
- **BREAKING (contract FullSD):** `next-services` expune un endpoint nou pentru deviz și include `origin`/`vehicle` în rularea trimisă.

## Impact

- Capabilități afectate: `piece-origin` (nou), `auto-search` (nou), `estimate-transfer` (nou).
- Cod în această aplicație: `lib/store.ts` (`LocalJob`/detalii piesă), `app/page.tsx`, `app/piece-card.tsx`, `app/job-quote.tsx`, `app/use-quote.ts`, `app/api/start/route.ts`, `worker.ts`, `app/style.css`.
- Cod în `next-services`: `src/server/parts-search/` (API nou), `trello-component/service-auto/diagnose/` (modelul devizului).
- Securitate: se reutilizează tokenul de rulare (max 7 zile, limitat la rularea/service-ul respectiv); nu se adaugă credențiale noi în browser.

## ADDED Requirements

### Requirement: Origine piesă
Sistemul SHALL păstra pentru fiecare piesă o origine `fullsd` sau `local`. Piesele primite prin protocolul FullSD SHALL avea `fullsd`; piesele adăugate din această aplicație SHALL avea `local`. Originea SHALL fi stabilită de server/worker, nu de browser, și SHALL NOT putea fi schimbată după creare.

#### Scenario: Piesă trimisă din FullSD
- **WHEN** FullSD creează o rulare cu piese pentru o mașină
- **THEN** fiecare piesă din rulare are origine `fullsd` și referința mașinii (vehicul/deviz)

#### Scenario: Piesă adăugată local
- **WHEN** operatorul adaugă o piesă din „Adaugă piesă”
- **THEN** piesa are origine `local` și nu are referință de mașină

#### Scenario: Rulare mixtă
- **WHEN** o rulare conține piese `fullsd` și piese `local`
- **THEN** fiecare piesă își păstrează originea individual

### Requirement: Iconiță FullSD
Header-ul cardului unei piese cu origine `fullsd` SHALL afișa o iconiță FullSD cu `aria-label`/tooltip „Trimisă din FullSD”. Piesele `local` SHALL NOT afișa iconița.

#### Scenario: Iconiță vizibilă
- **WHEN** cardul unei piese `fullsd` este afișat (închis sau deschis)
- **THEN** iconița FullSD este vizibilă în header

#### Scenario: Fără iconiță la piese locale
- **WHEN** cardul unei piese `local` este afișat
- **THEN** nu apare iconița

### Requirement: Căutare automată pentru piese FullSD
Sistemul SHALL porni căutarea pieselor `fullsd` imediat ce rularea este primită, la toți furnizorii planificați de FullSD, fără acțiune a operatorului. Pornirea SHALL fi idempotentă: aceeași rulare retrimisă SHALL NOT crea căutări duplicate (comportamentul existent la retrimitere). Piesele `local` SHALL continua să pornească numai la cererea operatorului.

#### Scenario: Pornire automată
- **WHEN** o rulare cu piese `fullsd` este primită de companion
- **THEN** cozile de căutare sunt create și workerul le execută fără click pe „Începe căutarea”

#### Scenario: Retrimitere
- **WHEN** FullSD retrimite aceeași rulare
- **THEN** nu se creează o a doua lucrare și căutările deja făcute nu se repetă

#### Scenario: Piesă locală
- **WHEN** operatorul adaugă o piesă locală
- **THEN** căutarea nu pornește până nu o declanșează explicit

#### Scenario: Re-căutare
- **WHEN** operatorul apasă „Caută din nou” pe o piesă `fullsd`
- **THEN** piesa este căutată din nou conform comportamentului existent

### Requirement: Secțiunea Deviz doar pentru piese FullSD
Cardul unei piese SHALL afișa selecția de oferte pentru deviz și acțiunea „Trimite în deviz” numai dacă piesa are origine `fullsd`. Pentru piese `local` secțiunea SHALL fi absentă (rămâne comparația ofertelor și exportul CSV existent, dacă sunt păstrate).

#### Scenario: Piesă FullSD cu oferte
- **WHEN** operatorul deschide o piesă `fullsd` care are oferte
- **THEN** vede selecția ofertelor, cantitatea și butonul „Trimite în deviz”

#### Scenario: Piesă locală
- **WHEN** operatorul deschide o piesă `local`
- **THEN** nu există secțiunea Deviz

### Requirement: Transmitere în devizul mașinii
La „Trimite în deviz”, sistemul SHALL trimite către FullSD ofertele selectate (furnizor, cod/denumire, cantitate, preț, monedă, TVA, referința piesei și a rulării). FullSD SHALL adăuga liniile la devizul mașinii piesei. Dacă mașina nu are deviz, FullSD SHALL crea unul nou și SHALL adăuga liniile în el. Liniile existente ale devizului SHALL NOT fi modificate sau șterse.

#### Scenario: Mașină cu deviz existent
- **WHEN** operatorul trimite 2 oferte pentru o piesă a unei mașini care are deviz
- **THEN** devizul existent primește 2 linii noi și restul liniilor rămân neschimbate

#### Scenario: Mașină fără deviz
- **WHEN** operatorul trimite oferte pentru o mașină fără deviz
- **THEN** FullSD creează un deviz pentru mașină și adaugă liniile în el

#### Scenario: Trimitere repetată
- **WHEN** aceeași ofertă (aceeași rulare + piesă + ofertă) este trimisă a doua oară, inclusiv după pierderea răspunsului
- **THEN** linia nu este dublată; răspunsul indică linia existentă

#### Scenario: Două trimiteri simultane pe mașină fără deviz
- **WHEN** două cereri sosesc concurent pentru o mașină fără deviz
- **THEN** se creează un singur deviz, iar ambele cereri adaugă liniile în el

#### Scenario: Cantitate sau preț invalid
- **WHEN** o linie are cantitate ≤ 0 sau preț/monedă lipsă sau invalid
- **THEN** cererea este respinsă cu eroare de validare și nimic nu este adăugat

### Requirement: Autorizare și validare la transmitere
Endpointul FullSD SHALL accepta cererea numai cu tokenul rulării și SHALL verifica pe server că piesa aparține rulării, are origine `fullsd` și că service-ul are drept de scriere pe deviz. Prețurile SHALL fi preluate din ofertele salvate ale rulării, nu din valorile trimise de browser; browserul poate trimite numai identificatori de ofertă și cantități.

#### Scenario: Token invalid sau expirat
- **WHEN** cererea are token invalid, expirat sau al altei rulări
- **THEN** răspunsul este `NOT_AUTHORIZED` și devizul nu se modifică

#### Scenario: Piesă locală
- **WHEN** cererea vizează o piesă cu origine `local`
- **THEN** răspunsul este eroare de validare

#### Scenario: Preț falsificat
- **WHEN** browserul trimite un preț diferit de cel salvat pentru ofertă
- **THEN** devizul folosește prețul salvat pe server

### Requirement: Stare și erori în interfață
După „Trimite în deviz”, interfața SHALL arăta starea (se trimite / trimis în deviz / eroare) și SHALL permite reîncercarea la eroare. Ofertele trimise cu succes SHALL fi marcate „în deviz”. Eroarea de rețea sau de la FullSD SHALL păstra selecția operatorului.

#### Scenario: Succes
- **WHEN** FullSD confirmă adăugarea
- **THEN** ofertele apar marcate „în deviz”

#### Scenario: Eșec
- **WHEN** cererea eșuează
- **THEN** apare mesajul de eroare, selecția rămâne și butonul permite reîncercarea

## Întrebări deschise

1. **Ce este „devizul” în FullSD?** Presupunere: diagnoza/estimarea mașinii din `service-auto/diagnose` (`diagnose-line*`, `diagnose-model.ts`). De confirmat modelul exact și dacă o mașină poate avea mai multe devize (dacă da: se adaugă la cel deschis/ultimul?).
2. **Cine trimite ofertele — browserul sau workerul?** Propunere: browserul (acțiune explicită a operatorului), cu tokenul rulării, ca la `startLocal`.
3. **Re-căutarea unei piese FullSD** șterge sau păstrează liniile deja trimise în deviz? Propunere: le păstrează.
4. **Piese FullSD fără mașină** (dacă există): tratate ca `local` sau respinse?

## Tasks

### 1. Contract FullSD (`next-services`)
- [ ] 1.1 Adaugă `origin` și referința mașinii/devizului în payload-ul rulării locale
- [ ] 1.2 Endpoint „adaugă linii în deviz” (token rulare, idempotent pe rulare+piesă+ofertă, creează devizul dacă lipsește, lock anti-dublare)
- [ ] 1.3 Teste: deviz existent, deviz inexistent, repetare, concurență, token invalid, piesă locală, preț falsificat

### 2. Model și pornire automată (companion)
- [ ] 2.1 Extinde detaliile piesei/lucrării cu `origin` (și referința mașinii) în `lib/store.ts`
- [ ] 2.2 La primirea rulării cu piese `fullsd`, creează cozile automat (`app/api/start/route.ts` / `lib/local-search.ts`), idempotent
- [ ] 2.3 Test: pornire automată, retrimitere fără duplicate, piesă locală neafectată

### 3. Interfață
- [ ] 3.1 Iconiță FullSD în header-ul `PieceCard` (+ stil în `app/style.css`)
- [ ] 3.2 Afișează Deviz (`job-quote`/`quote-line`) numai pentru `origin === "fullsd"`
- [ ] 3.3 Buton „Trimite în deviz” cu stări (trimite / trimis / eroare+reîncercare) și marcaj „în deviz” pe oferte
- [ ] 3.4 Ascunde „Începe căutarea” pentru piese FullSD

### 4. Verificare
- [ ] 4.1 `npm test`, `npm run typecheck`, `npm run build` în companion
- [ ] 4.2 `npm run test:parts-search` în `next-services`
- [ ] 4.3 Verificare manuală: piesă FullSD end-to-end (iconiță → căutare automată → deviz creat/actualizat) și piesă locală fără deviz
- [ ] 4.4 Actualizează `README.md` și `implementation-plan.md` (elimină „nu pretinde integrare în deviz”)
