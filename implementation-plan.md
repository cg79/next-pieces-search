# Plan de implementare pentru căutarea pieselor în service

Început: 26 noiembrie 2026. Actualizat: 16 decembrie 2026. Proiect: `next-pieces-search`.

## Obiectiv

Operatorul introduce piesele unei lucrări, compară ofertele mai multor furnizori și pregătește o selecție pentru deviz. Aplicația trebuie să reducă verificările și copierea manuală, păstrând vizibile incertitudinile despre compatibilitate, preț și livrare.

## Situația de plecare

Există worker local, căutări prin adaptoare sau agent AI ales explicit, autentificare în browser, sesiuni criptate, furnizori personalizați și actualizări SSE. Rezultatele sunt în SQLite local; coada și conturile sunt criptate. FullSD are un protocol HTTP separat. VIN-ul introdus este context, nu o verificare de compatibilitate.

Modificările păstrează fișierele și căutările existente. Nu se schimbă API-ul FullSD și nu se execută comenzi de cumpărare. Salvările de preferințe și selecții sunt locale browserului; nu conțin parole.

## Taskuri și ordine

### T1 Identificare și calitatea datelor

Status: implementat și verificat.

- Caută codul exact înaintea denumirii, cu marca drept context.
- Normalizează codurile pentru comparație fără a modifica originalul afișat.
- Distinge cod exact și marcă potrivită, cod exact cu altă marcă și rezultat de verificat.
- Nu declară echivalența OE sau compatibilitatea VIN fără date autoritative.
- Un preț lipsă, nevalid sau zero nu participă la recomandarea de preț.

Verificări: coduri cu spații și separatori, mărci diferite, lipsa codului, rezultate nerelevante la primul termen și continuarea căutării.

### T2 Comparație comună a ofertelor

Status: implementat și verificat. Dependență: T1.

- Adaugă o vedere cu toate ofertele piesei și păstrează jurnalele pe furnizor.
- Afișează furnizorul, codul, marca, prețul și baza TVA, moneda, stocul, livrarea și ora verificării.
- Elimină duplicatele aceleiași oferte din termenii unei căutări.
- Oferă filtre după cod exact, marcă, furnizor, stoc și livrare declarată.
- Compară prețurile numai în aceeași monedă și aceeași bază TVA; nu inventează cote sau conversii.
- Previne afișarea ofertelor unei încercări vechi drept rezultate ale încercării noi.

Verificări: două valute, TVA diferit, preț necunoscut, duplicate, o căutare reluată care eșuează și rezultate parțiale.

### T3 Listă de piese pentru o lucrare

Status: implementat și verificat. Dependență: T1.

- Permite până la 20 de piese într-o singură căutare locală.
- Adaugă VIN, descriere vehicul și referință lucrare drept context comun.
- Folosește identificatori stabili de piesă în taskuri, rezultate, editare și curățare.
- Piesele cu aceeași denumire și coduri diferite nu își amestecă rezultatele.
- Menține compatibilitatea cu cererile vechi pentru o singură piesă.

Verificări: listă cu două piese omonime, câmpuri invalide, limita listei, reluare și editare individuală.

### T4 Progres și controlul căutărilor locale

Status: implementat și verificat. Dependență: T3.

- Afișează numărul de verificări finalizate, în curs, cu eroare sau oprite.
- Oferă oprire pentru o verificare sau întreaga căutare locală.
- Trimite comenzile separat de fișierul de lucru, pentru a nu suprascrie salvările workerului.
- Permite reluarea unei verificări sau a celor eșuate după terminarea rulării.
- Păstrează rezultatele furnizorilor care au reușit și delimitează încercările noi.
- Folosește actualizările SSE existente, fără refresh periodic.

Verificări: anulare în coadă și în execuție, curățarea comenzilor la reluare, reluare selectivă și idempotenta finalizării.

### T5 Selecție pentru deviz

Status: implementat și verificat. Dependență: T2.

- Permite selectarea ofertelor și cantităților.
- Păstrează selecția local browserului, fără a suprascrie datele workerului.
- Calculează subtotaluri separate pe monedă și bază TVA, cu prețurile necunoscute marcate.
- Exportă selecția CSV și oferă copierea pentru transfer manual în lucrare.
- Nu plasează comenzi și nu pretinde integrare directă în devizul FullSD.

Verificări: cantități, totaluri pe baze diferite, oferte fără preț, export CSV sigur și selecții după schimbarea rezultatelor.

### T6 Preferințe ale service-ului

Status: implementat și verificat. Dependență: T2.

- Salvează local mărcile și furnizorii preferați, filtrul de stoc și termenul de livrare.
- Permite resetarea filtrelor și afișează clar când un filtru elimină ofertele cu informație necunoscută.
- Preferințele nu transformă un rezultat incert într-o piesă compatibilă.

Verificări: restaurare, resetare, date de preferințe invalide și furnizori șterși.

### T7 Istoric și verificare finală

Status: implementat și verificat local. Dependențe: T3–T6.

- Filtrează istoricul după piesă, cod, VIN, vehicul și lucrare.
- Reîmprospătarea prețului se face printr-o căutare nouă/relansată; rezultatele vechi își păstrează data.
- Afișează progresul și finalizarea accesibil, inclusiv rezultatele parțiale.
- Actualizează README și acest plan cu rezultatele reale ale verificărilor.

Verificări: teste automate relevante, TypeScript, build de producție și verificare în browser a comparației, listei, filtrelor și selecției. Testele nu cumpără și nu contactează furnizori reali.

## Etape care necesită acces extern

- Extinderea identificării VIN/OE la alte cataloage sau mărci: evaluarea licenței, disponibilității API și acoperirii vehiculelor. Integrarea SoloCatalog de la T9 este implementată și verificată pentru BMW-ul operatorului; acoperirea altor vehicule și compatibilitatea completă a pieselor nu sunt astfel demonstrate.
- API-uri de preț/stoc ale furnizorilor și TecCom: confirmarea accesului și contractului fiecărui furnizor înaintea integrării.
- Transfer direct în devizul FullSD: task separat în proiectul principal, cu validările sale de acces și consistență.
- Execuție simultană a mai multor browsere: etapă ulterioară după verificarea izolării conturilor și a anulării; în această etapă se păstrează execuția serială existentă.

## Evaluare în service

Pe minimum cinci lucrări reale se măsoară timpul până la prima ofertă utilizabilă, timpul total de comparație, verificările manuale, erorile de autentificare și piesele returnate din cauza identificării. Rezultatele stabilesc următoarea prioritate; nu se promite o economie de timp nemăsurată.

## Jurnal de implementare

- 26 noiembrie: plan salvat înaintea modificărilor funcționale; implementare începută cu T1.
- 27 noiembrie: T1–T7 implementate pentru aplicația locală. Compararea și exportul nu confirmă compatibilitatea VIN și nu cumpără piese.
- Verificări automate: `npm test` — 65 teste trecute; `npm run typecheck` — trecut; `npm run build` — trecut; `git diff --check` — fără erori.
- Scenarii automate suplimentare: două piese cu aceeași denumire și coduri diferite; editare/ștergere izolată; preț zero sau monedă/TVA necunoscute; anulare fără suprascrierea cozii; reluare selectivă cu păstrarea ofertelor reușite; ascunderea încercărilor vechi; furnizori duplicați; export CSV cu neutralizarea formulelor.
- Worker real pornit într-un director temporar separat, fără conturi sau browser: anulările în coadă s-au încheiat, iar lipsa conturilor a produs stări de eroare pe fiecare verificare. Workerul aplicației utilizatorului nu a fost repornit.
- Verificări în Chrome: compararea ofertelor existente, filtrul de stoc, cantitate și subtotal în deviz, persistența selecției după reload, validarea listei cu două piese și focus pe câmpul invalid, salvarea/restaurarea/aplicarea preferințelor și istoricul cu diacritice. Selecțiile și preferințele temporare de test au fost resetate.
- Etapele cu acces extern și evaluarea pe cinci lucrări reale nu sunt executate. Testele noi nu au căutat sau comandat piese la furnizori reali.
- Pentru folosirea noilor taskuri de coadă și a comenzilor de oprire, trebuie repornite aplicația și workerul. API-ul FullSD nu a fost schimbat.


## T8 Cerințe software editabile și agent de implementare

Cerință adăugată la 27 noiembrie 2026. Status: implementat; verificare finală de build și interfață în curs.

- Tab **Cerințe soft**, editor Tiptap pentru cerințe și transcript Tiptap doar pentru citire.
- Salvare criptată cu versiune de document, istoric de rulări, mesaje live autentificate și reconectare fără refresh al paginii.
- Agent Claude Code separat de agentul de căutare, cu instrumente pentru surse, scriere pe baza hash-ului citit, backup criptat și verificări fixe.
- Worker separat, o singură rulare activă, oprire și recuperare explicită după restart, fără reluarea automată a editărilor parțiale.
- Protecția datelor private, a infrastructurii agentului și a modificărilor concurente ale operatorului. Limitele uneltelor nu sunt prezentate drept sandbox OS.
- Verificări automate: documente valide/invalide, conflict de versiune, autentificare, căi și symlinkuri, păstrarea schimbărilor concurente, comenzi fixe fără mediul secret al aplicației, flux SSE, recuperare worker și mesaje sosite în ordine diferită.
- Test real Claude efectuat numai cu citire README prin MCP: reușit, răspuns primit, zero fișiere modificate. Nu s-a cerut modelului o modificare reală a aplicației în timpul verificării.


## T9 SoloCatalog: identificare VIN și candidați OE

Cerință adăugată la 10 decembrie 2026. Status: implementat și verificat, inclusiv API real și browser. Dependență: T3.

- Configurare locală criptată a cheii, fără returnarea ei către browser; configurare/eliminare prin ruta locală autentificată.
- Identificare explicită prin `/vin/decode`, căutare explicită prin `/lookup`, ambele server-side conform documentației SoloCatalog. Nicio cerere externă automată sau reluare taxabilă.
- Identificare cu incertitudinile sursei păstrate; câmpul Vehicul se completează numai la alegerea operatorului.
- Păstrarea codurilor OE, schemelor, pozițiilor, cantității și observațiilor. Potrivirile textuale rămân candidați, fără confirmare implicită de compatibilitate VIN.
- Copierea codului selectat în lista de căutare, fără pornirea automată a furnizorilor. Schimbarea VIN/termenului invalidează rezultatele vechi; interfața afișează cota raportată de furnizor.
- Validarea intrărilor și a VIN-ului din răspuns, destinație fixă HTTPS, fără redirecturi, timeout și limite de dimensiune; mesaje de eroare fără corpul brut al furnizorului.

Verificări: șase teste dedicate pentru contractul HTTP, erori/cotă, incertitudini, coduri și poziții, răspunsuri invalide/prea mari, redacția cheii, criptare și autentificarea rutei. Toate cele 82 de teste, TypeScript și buildul de producție au trecut. Browser: BMW identificat, 13 candidați pentru `brake pipe`, cod transferat în listă și draftul de test curățat; nu s-au pornit furnizori și nu s-au comandat piese. Patru cereri reale, patru unități trial; cota finală raportată 96/100.

Rezultatul BMW: 320d N47 / VG91 / Saloon / ECE, luna indicată 2007-09; transmisia rămâne neprecizată. Rezultatele `brake pipe` includ suporturi și nu stabilesc conducta exactă. Validarea pe alte mărci/lucrări reale și alegerea unei piese cu toate condițiile de montaj rămân de făcut în evaluarea service-ului. Nu s-a introdus o bază de date locală sau integrare în devizul central.


## T10 Scheme SoloCatalog, aplicabilitate și traduceri

Status: implementat și verificat pe BMW-ul operatorului. Dependență: T9.

- Navigare și filtrare de scheme, imagine preluată prin server, poziții selectabile și repere distincte pe aceeași poziție.
- Rute native BMW și EPC Toyota/Lexus, cu fallback la listele simplificate pentru alte surse; disponibilitatea imaginilor diferă. Verificarea reală din această etapă acoperă BMW. Endpointurile suplimentare de aplicabilitate specifice altor mărci rămân o extindere separată.
- Note originale și traduceri, limite de producție, coduri/condiții din răspuns, compatibilitate declarată de sursă, fără deducerea variantelor sau a echivalențelor. Nu se introduc proceduri de montaj sau cupluri de strângere.
- Traducere RO→EN a căutării, EN→RO pentru denumiri/note; dicționar și lot limitat Claude Code, fallback vizibil la original. Corectarea haion/cardan, păstrarea exactă a codurilor OE și validare înainte de traducere.
- Păstrarea datelor de identificare în lista și istoricul lucrării; retragerea asocierii la modificarea VIN/codului. Eliminarea ultimei piese și posibilitatea readăugării.
- Protejarea cheii inclusiv la imagini, validarea originii/căilor și a formatelor, limite pentru JSON/imagini/metadate, anularea rezultatelor vechi și cache VIN/scheme de cinci minute, limitat în memorie.

Criterii verificate: BMW 320d N47, trei scheme pentru conducte de frână; schema spate cu imagine și 12 repere; schema prinderilor cu 13 repere, două variante pe poziția 04 și limita `2015-07` păstrată pentru `34 30 6784201`. Teste automate pentru imagini ostile, note/date, poziții repetate, numere OE nemodificate, traducere batch/fallback și persistența datelor de identificare. Au trecut 96 teste, TypeScript și buildul. Testul real de traducere Claude Code a reușit. În browser au fost verificate imaginea, pozițiile, condițiile și transferul în listă; piesele temporare au fost eliminate fără pornirea furnizorilor.
