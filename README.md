# FullSD — căutare locală piese

Aplicație Next.js de sine stătătoare în directorul `next-pieces-search`, separat de `next-services`, pe portul **3050**. Rulează pe calculatorul operatorului, împreună cu un worker Node.js separat. Browserul trimite căutarea local; închiderea paginii nu oprește workerul. Oprirea calculatorului suspendă execuția până la repornire.

## Pornire

Din directorul acestei aplicații (Node.js 20.9 sau mai nou):

```bash
npm ci
npm run install:browser
npm run dev
```

Interfață: <http://127.0.0.1:3050> (`localhost:3050`). Procesele ascultă numai pe loopback. Dacă portul 3050 este deja folosit, pornirea se oprește înainte să atingă workerii existenți: folosește instanța pornită sau oprește-o cu Ctrl+C înainte de repornire. Pentru workerii rămași după oprirea serverului, pornirea așteaptă terminarea lor (maximum 10 secunde), fără a șterge anticipat lockurile. Pentru producție locală:

```bash
npm run build
npm start
```

Aplicația are propriul `package.json`, lockfile, `node_modules`, configurație TypeScript, adaptoare și teste. Poate fi copiată sau clonată și instalată pe alt calculator fără checkout-ul `next-services`. Nu folosește symlinkuri, pachete `file:` sau importuri către celălalt proiect. Comunicarea cu FullSD se face exclusiv prin HTTP folosind protocolul descris mai jos. Copiile adaptoarelor se întrețin și se actualizează în acest proiect. Installerul și pornirea automată la boot nu sunt incluse.

## Asociere și utilizare

1. Lasă aplicația companion pornită și deschide interfața sa.
2. Copiază codul de asociere în câmpul cu același nume din service → Piese → Caută la furnizori. Codul se păstrează în browserul operatorului; nu îl publica.
3. Configurează conturile furnizorilor în FullSD, selectează până la 20 de piese și apasă Începe căutarea.
4. Acordă permisiunea browserului pentru acces local dacă este cerută. Dacă cererea nu a fost confirmată, folosește Retrimite local. Același buton permite reconectarea după redeschiderea paginii; retrimiterea aceleiași rulări nu creează o a doua lucrare locală.
5. Progresul, rezultatele, anularea și istoricul rămân în FullSD. Interfața locală actualizează automat starea prin SSE (`/api/events`), la schimbarea lucrărilor, rezultatelor, conturilor sau disponibilității workerului. Nu face refresh periodic. Conexiunea se reface automat după o întrerupere și recuperează starea curentă; butonul Actualizează starea rămâne disponibil manual.

Implicit sunt acceptate `https://fullsd.com` și `http://localhost:3000`. Pentru altă origine, copiază `.env.example` în `.env.local` și setează `PARTS_LOCAL_ALLOWED_ORIGINS` cu originile exacte separate prin virgulă. Next și workerul încarcă aceeași configurație. Nu utiliza wildcard. Callback-ul este construit exclusiv din originea aprobată; redirecturile nu sunt urmate.

Pe serverul principal rămân necesare configurația Mongo existentă și `PARTS_SEARCH_ENCRYPTION_KEY`. Această cheie și URI-ul Mongo **nu** se copiază în companion. Este necesară versiunea actualizată a API-ului principal pentru `startLocal`, `resumeLocal` și `/api/cars/parts-search/agent`.

## Execuție și protecție

- API-ul autentificat principal citește piesele autoritative și creează rularea. Browserul transmite workerului un identificator și un token aleator limitat la acea rulare, valabil maximum șapte zile. Workerul preia taskurile prin API; credențialele nu trec prin browser.
- Conturile rămân criptate pe server în această versiune. Workerul primește credențialele numai în memorie pentru taskul autorizat și deschide Chromium local în context izolat. Nu persistă parole. Sesiunea furnizorului este păstrată criptat local în fluxul asistat. Nu transferă sesiuni din browserul personal și nu ocolește CAPTCHA/2FA. Sesiunea se reutilizează numai după verificarea accesului în catalog; dacă lipsește sau expiră, intervine operatorul într-un browser vizibil.
- Endpointul local verifică Host, Origin, codul de asociere și limita body. Codul este generat local și nu acordă acces general la service sau la baza centrală.
- `.local/` conține cheia locală, codul de asociere, heartbeat/PID și lucrările criptate AES-256-GCM. Fișierele sunt create privat și atomic. Cheia de pe același calculator protejează fișierele stocate, fără a promite protecție împotriva unui cont local compromis. Directorul este ignorat de Git. Pentru reasociere, oprește aplicația, șterge numai `.local/pairing-code`, repornește și introdu noul cod în FullSD.
- Există un singur worker local și un browser activ. Lockurile centrale serializează același cont de furnizor inclusiv între calculatoare/service-uri. Lease-ul expiră în 240 secunde, este reînnoit la 30 secunde, iar taskul are timeout de 150 secunde. După restart, o lucrare întreruptă se reia după expirarea lease-ului; taskurile finalizate nu sunt recăutate. Accesările furnizorului au semantică at-least-once.
- Rezultatul este salvat criptat în outbox-ul local înainte de sincronizare. Dacă răspunsul serverului se pierde, outbox-ul se retrimite; tokenul de lease împiedică publicarea unui rezultat expirat. După pierderea lease-ului se poate relua căutarea.
- Anularea și schimbarea configurației sunt verificate central; heartbeat-ul oprește browserul în maximum aproximativ 30 secunde, iar serverul respinge rezultatele ulterioare anulării. Revocarea accesului blochează sincronizarea și lucrările noi. Tokenul local nu permite selectarea unui alt service/run.
- O căutare locală netrimisă nu este preluată de workerii găzduiți. Se poate retrimite sau anula din FullSD. Rulările locale abandonate expiră după șapte zile; istoricul finalizat central păstrează politica existentă de 30 zile. Fișierele locale finalizate se păstrează până la curățare manuală, cu aplicația oprită.
- Finalizarea folosește salvarea ofertelor și notificarea internă existente pe server; companionul nu trimite direct notificări. Nu creează oportunități/RFQ și nu plasează comenzi.

## Verificare

Rulează `npm test`, `npm run typecheck` și `npm run build` din acest director. Testele locale verifică asocierea, Origin, callback, coada criptată, deduplicarea și outbox-ul. Testele API-ului central și ale interfeței FullSD rămân în proiectul `next-services` și se rulează acolo prin `npm run test:parts-search`.

Înainte de utilizare reală trebuie verificate conectarea browserului public la loopback și loginul/căutarea cu conturi autorizate pentru fiecare furnizor. Testele simulate nu confirmă acceptarea loginului sau absența CAPTCHA. Această aplicație rulează independent ca proiect și proces; căutările pornite din FullSD folosesc în continuare API-ul său pentru autorizare, conturile furnizorilor și salvarea rezultatelor.

Verificarea separării: `npm test` (3 teste), `npm run typecheck` și `npm run build` au trecut cu dependențele proprii, instalate din lockfile-ul acestei aplicații. Integrarea centrală rămâne acoperită în FullSD de 15 suite / 73 teste. Nu s-au contactat furnizori reali.

După curățarea FullSD: adaptoarele și execuția browserelor sunt întreținute exclusiv aici. Cele trei suite de mappere migrate din FullSD folosesc `node:test`; `npm test` trece 15 teste, iar TypeScript trece. FullSD păstrează numai coordonarea HTTP și validarea rezultatelor în `src/server/parts-search/` (6 suite / 27 teste centrale). Endpointurile HTTP ale integrării nu s-au schimbat.


## Autentificare vizibilă și sesiuni locale

La prima căutare pentru un cont sau când sesiunea nu mai funcționează, companionul deschide Chromium vizibil. Autentifică-te personal în fereastra furnizorului (inclusiv CAPTCHA/2FA), căutarea continuă automat când câmpul de căutare al catalogului devine vizibil. Catalogul poate fi în tabul inițial sau într-un tab nou din același context de browser al workerului. Dacă detecția întârzie, revino la `http://127.0.0.1:3050` și apasă **Am terminat autentificarea**. Confirmarea nu este suficientă dacă nu este vizibil catalogul: aplicația cere finalizarea loginului. Poți folosi **Anulează autentificarea** sau închide fereastra furnizorului pentru a opri această căutare.

Așteptarea are termen de cinci minute. Timeout-ul de căutare de 150 secunde începe numai după autentificare. Heartbeat-ul revalidează accesul, configurația și anularea în timpul așteptării; anularea din FullSD este detectată la următoarea verificare (interval 30 secunde). Autentificarea anulată/expirată nu consumă încercarea de căutare, nu se reia automat și nu marchează parola ca invalidă. O rulare nouă poate fi pornită din FullSD. După restart se abandonează cererea interactivă veche și se așteaptă expirarea lease-ului central dacă este necesar; un crash forțat poate consuma o încercare conform contractului at-least-once.

Aceeași pagină/context este folosită pentru autentificare și căutare. Sesiunea salvată include cookie-uri, localStorage/IndexedDB, sessionStorage și URL-ul catalogului, criptate AES-GCM în `.local/*.session`, cu scope pentru origine/service/furnizor/revizie. Reutilizarea expiră după șapte zile; un cont/revizie diferit nu preia sesiunea precedentă. Fișierele vechi rămân criptate până la curățare și nu se promite ștergere fizică imediată la schimbarea reviziei. Nu se importă profilul sau cookie-urile browserului personal. Navigările sunt limitate la domeniile fixe ale furnizorului, inclusiv domeniile WebCat de catalog.

Este necesară actualizarea API-ului FullSD: taskurile autorizate trebuie să includă `serviceGuid` și `connectionRevision`, iar finalizarea să accepte `AUTH_CANCELLED`/`AUTH_TIMEOUT`. Companionul semnalează incompatibilitatea dacă lipsesc metadatele. Cheia Mongo/criptarea centrală nu se mută aici.

Aceasta este etapa cu operator uman și sesiune reutilizabilă. Agentul Codex automat și integrarea unui API AI nu sunt implementate. Nu se deschid automat site-uri reale în teste și nu se rezolvă CAPTCHA în locul utilizatorului.

Verificări: 25 teste locale, TypeScript și build de producție trecute; integrarea FullSD are 29 teste trecute. Loginul real la eOriginal/Materom/WebCat și compatibilitatea selectorilor trebuie confirmate cu conturi autorizate înaintea utilizării în producție.


## Căutare cu agent AI

Sub butonul **Caută** și la **Caută din nou**, opțiunea **Folosește AI agent** pornește direct agentul Claude Code după autentificarea la furnizor. Agentul citește pagina, completează termenii și navighează în catalog pentru a prelua ofertele. Browserul rămâne vizibil, inclusiv la reutilizarea unei sesiuni salvate. Opțiunea este salvată pentru fiecare căutare și poate fi schimbată la repornire.

Este necesar `claude auth login` cu un cont Claude activ; opțiunea consumă din abonamentul acestuia. Dacă nu este autentificat, interfața indică acest lucru. Dacă sesiunea Claude expiră între timp, căutarea înregistrează eroarea în jurnal. Când opțiunea este debifată, rulează numai scraperul existent, fără fallback automat la AI. Loginul furnizorului și CAPTCHA/2FA rămân în sarcina operatorului. Agentul folosește numai instrumentele de citire și navigare existente, limitate la furnizor; comenzile și plățile nu fac parte din acest flux.


## Furnizori adăugați local

În **Conturi furnizori → Adaugă furnizor**, completează site-ul (obligatoriu) și, dacă este nevoie, utilizatorul și parola (opționale). O adresă fără protocol este completată cu HTTPS. Se salvează adresa publică a catalogului, fără tokenuri sau parametri de sesiune; un site deja existent nu este duplicat. Numele furnizorului este preluat din domeniu. Datele sunt păstrate criptat în fișierul local `accounts`; parola nu este trimisă înapoi interfeței.

Furnizorii personalizați apar în căutările locale și devin selectabili cu **Folosește AI agent** activat. Nu au scraper dedicat și nu sunt adăugați automat în FullSD. Un catalog public poate fi folosit fără cont. Dacă este vizibil un formular de autentificare, operatorul finalizează loginul în browser; credențialele salvate nu sunt trimise modelului AI. Agentul rămâne pe domeniul salvat și varianta cu/fără `www`; autentificarea pe un alt domeniu necesită integrare explicită. Compatibilitatea fiecărui catalog, CAPTCHA și paginile dinamice se verifică la utilizare. Dezactivarea oprește folosirea furnizorului; ștergerea unui furnizor personalizat îl elimină din listă.


## Fluxul de lucru pentru service

Planul și starea taskurilor sunt în [implementation-plan.md](implementation-plan.md).

- **Caută acum:** introdu VIN-ul, vehiculul și referința lucrării (opționale), apoi adaugă până la 20 de piese. Pentru fiecare piesă este necesară denumirea sau codul. Căutarea începe cu codul exact, apoi folosește denumirea și marca. VIN-ul rămâne context, fără validare autoritativă de compatibilitate.
- **Compară ofertele:** tabel comun pe piesă, cu furnizori, coduri, mărci, preț, monedă/TVA, stoc, livrare și data verificării. Sunt disponibile filtre și resetarea lor. Codul exact este o potrivire textuală normalizată, nu dovada echivalenței OE sau a compatibilității. Prețul minim este evidențiat numai între același cod/marcă și aceeași monedă/bază TVA cunoscute. Prețurile zero, lipsă sau nevalide nu sunt tratate ca oferte gratuite.
- **Progres și control:** pentru căutările locale noi se afișează starea fiecărei verificări. Poți opri o verificare sau întreaga căutare. După încheiere, poți reîncerca doar verificările eșuate/oprite sau actualiza un singur furnizor. Rezultatele celorlalți furnizori rămân disponibile cu data lor; încercările vechi ale furnizorului reluat nu sunt prezentate drept rezultate curente. Comenzile sunt criptate separat în `.local/*.control`.
- **Selecție pentru deviz:** bifează ofertele, ajustează cantitățile și exportă CSV sau copiază selecția. Subtotalurile sunt separate după monedă și TVA; valorile cu bază necunoscută sunt semnalate și nu sunt adunate în subtotalul cunoscut. Transportul și ambalarea se verifică la furnizor. Selecția este locală browserului și nu reprezintă o comandă sau un deviz transmis către FullSD.
- **Preferințe service:** mărci și furnizori preferați, filtru inițial de stoc și termen de livrare, salvate în acest browser. Termenele necunoscute sunt excluse de filtrul de livrare; zilele lucrătoare nu sunt transformate în date calendaristice.
- **Istoric:** caută după piesă, cod, VIN, vehicul sau număr de lucrare, inclusiv fără diacritice și fără separatorii codului. Reîmprospătarea ofertelor implică o căutare nouă; prețurile din istoric au data verificării.

Identificatorii stabili separă piesele omonime în coadă, rezultate și editare. Căutările vechi pentru o singură piesă rămân compatibile; pentru acelea se păstrează mecanismul vechi de identificare până la reluare.

Verificare a acestei etape: 65 teste, TypeScript și build de producție trecute; interfața verificată în Chrome. Un worker separat a verificat anularea și progresul într-un director temporar, fără conturi și fără acces la furnizori. Validarea în service cu date reale și integrările externe VIN/API rămân etape separate. Repornește aplicația și workerul pentru a folosi noul flux.


## Cerințe soft și implementare cu Claude

Tabul **Cerințe soft** conține un editor Tiptap pentru cerințe și un editor Tiptap separat, doar pentru citire, pentru mesajele agentului. Sunt disponibile titluri, text aldin/cursiv și liste. **Salvează cerințele** păstrează documentul criptat local; **Implementează cu Claude** salvează cerințele și pune o rulare în coadă. Există o singură implementare activă. Documentele modificate simultan în două taburi produc un conflict explicit, fără suprascriere silențioasă.

Este folosit contul Claude Code configurat cu `claude auth login`, separat de agentul care caută piese. Documentul de cerințe și sursele citite prin instrumente sunt trimise lui Claude. `PARTS_IMPLEMENTATION_MODEL` poate selecta un model; în lipsa variabilei este folosit modelul implicit al Claude Code. Cheia `ANTHROPIC_API_KEY` din mediu este omisă pentru acest flux, ca în căutarea AI existentă.

Pornirea prin `npm run dev` sau `npm start` lansează și `software-worker.ts`. După actualizare, repornește aplicația pentru noul proces; separat poate fi rulat `npm run software-worker`. Workerul de implementare este distinct de cel care caută piese și continuă după închiderea paginii. Mesajele, starea și fișierele modificate sunt afișate live printr-un flux autentificat, fără refresh periodic al aplicației. Sunt păstrate vizibile ultimele cinci rulări; istoricul complet rămâne criptat în `.local/*.software`.

Agentul dispune de instrumente pentru listare, citire, căutare, scriere verificată și comenzi fixe pentru TypeScript/teste. Editările se aplică în sursele acestei instalări, cu hash-ul versiunii citite și copii de siguranță criptate în `.local/*.software-backup`. Sunt excluse fișierele private, căile în afara proiectului, dependențele, configurația pachetelor și infrastructura agentului/autentificării. Documentația Next.js instalată poate fi citită printr-un instrument dedicat. Limitele unei rulări sunt 50 de ture, 20 de minute și cel mult 40 de fișiere modificate. Înaintea marcării unei implementări cu fișiere modificate drept finalizată, workerul verifică TypeScript.

Instrumentele limitează accesul expus modelului, dar nu constituie un sandbox al sistemului de operare: aplicația și testele execută sursele proiectului. Această funcție este destinată operatorului autorizat al instalării locale; nu este un serviciu public de execuție de cod. Modificările devin vizibile prin reîncărcarea automată în dezvoltare. În producție este necesar un nou build și o repornire; agentul nu publică și nu repornește aplicația automat.

**Oprește implementarea** solicită oprirea workerului; modificările deja aplicate rămân în proiect și în lista de fișiere. După un restart neașteptat, o rulare aflată în execuție este marcată ca întreruptă, pentru a evita repetarea automată a editărilor. Cerințele noi pot fi scrise în timp ce agentul lucrează; rularea păstrează textul cerinței cu care a pornit.

Verificări ale integrării: teste pentru documente Tiptap, autentificare, conflicte, izolare de căi/symlinkuri, hash-uri și modificări concurente, anulare/recuperare de worker, mesaje SSE și răspunsuri întârziate. Testul real de conexiune Claude a citit README prin MCP și a primit un răspuns, cu instrumentele de scriere și verificare dezactivate; nu a modificat surse. Modificările de fișiere sunt verificate automat în directoare temporare. Documentație: [Tiptap pentru Next.js](https://tiptap.dev/docs/editor/getting-started/install/nextjs), [instrumente Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/custom-tools).


## Identificare VIN și piese OE cu SoloCatalog

În formularul **Caută acum**, secțiunea **Identificare și piese OE · SoloCatalog** oferă identificarea vehiculului și căutarea în catalog înaintea comparației de prețuri. Configurează cheia în setările secțiunii. Aceasta este salvată criptat în `.local/solocatalog-settings`, cu cheia locală existentă; browserul primește numai starea configurării, niciodată cheia salvată. Butonul de eliminare șterge copia locală, fără a revoca cheia la furnizor.

1. Introdu VIN-ul de 17 caractere și apasă **Identifică VIN cu SoloCatalog**. Descrierea rezultată se copiază în câmpul Vehicul numai la alegerea operatorului.
2. Introdu denumirea piesei în engleză sau codul OE și apasă **Caută piese OE**. Se păstrează codul original, schema, poziția și cantitatea raportată.
3. Verifică rezultatul în catalog. **Adaugă codul** copiază piesa în lista lucrării (maximum 20); căutarea la furnizori se pornește separat prin **Caută**.

Aceasta este o integrare online, nu o bază de date locală. Numai acțiunile explicite de identificare/căutare trimit VIN-ul și, pentru piese, termenul către SoloCatalog și consumă cota contului. Se afișează cota raportată în antetele răspunsului; verificarea configurării nu consumă o cerere externă. Nu există reluări automate. Schimbarea VIN-ului sau a termenului anulează/ascunde rezultatele învechite, dar o cerere deja primită de furnizor poate fi taxată.

Serverul folosește exclusiv `POST https://solocatalog.com/api/v1/vin/decode` și `/lookup`, cu Bearer în antet, fără redirecturi/cache, timeout 40 secunde și răspuns limitat la 1 MiB. Ruta locală `/api/solocatalog` verifică asocierea, originea și dimensiunea cererii și nu returnează erori brute de la furnizor. Documentație oficială: <https://solocatalog.com/api>.

**Limite:** o potrivire textuală este afișată drept candidat din catalog. Identificarea modelului nu confirmă toate opțiunile din fabrică, transmisia sau compatibilitatea unei piese. Ediția catalogului și intervalul de producție sunt afișate ca atare; intervalul nu devine o dată exactă de fabricație. Nu se plasează comenzi și nu se integrează automat selecția în devizul central FullSD.

Verificare reală: VIN-ul BMW furnizat de operator a fost identificat drept BMW 320d N47, cod model VG91, Saloon, BMW ETK ECE, luna indicată 2007-09, catalog `bmw-etk` ediția 2020-01. Sursa nu fixează transmisia. Căutarea `brake pipe` a returnat 13 poziții textuale, inclusiv suporturi; acestea nu confirmă conducta necesară. Fluxul din browser a verificat identificarea, cota și transferul unui cod în lista locală; piesa temporară de test a fost apoi eliminată prin reîncărcarea formularului, fără căutare la furnizori sau comandă. Cele patru cereri externe de test au consumat patru unități din trial (ultima cotă raportată: 96/100).

Verificări automate: `npm run test:solocatalog` (6 teste), `npm test` (82 teste), `npm run typecheck`, `npm run build` și `git diff --check` trecute. Fixture-urile reproduc răspunsurile reale cu VIN anonimizat, fără cheie; testele automate folosesc răspunsuri simulate și stocare temporară.


### Scheme, condiții de montaj și traduceri în română

Extindere verificată la 16 decembrie 2026:

- **Caută scheme** folosește termenul introdus (română sau engleză), iar **Vezi schemele** permite navigarea fără termen. Pentru BMW sunt folosite rutele native VIN-scoped; pentru Toyota/Lexus rutele EPC documentate. Pentru alte surse există fallback la modurile `diagrams`/`diagram` ale `/lookup`; imaginea este afișată numai când sursa furnizează o rută suportată. Testul real din această etapă acoperă BMW, nu toate mărcile.
- **Deschide schema** arată imaginea, pozițiile selectabile și lista completă disponibilă de repere. Pozițiile cu mai multe coduri rămân distincte în tabel. Selectarea unei poziții evidențiază reperele, fără a alege automat un cod.
- **Date de identificare SoloCatalog** arată VIN-ul, ediția, cantitatea, notele originale/traduse, intervalele de producție, codurile și condițiile structurate furnizate în răspuns. Datele lipsă rămân neprecizate. Aceasta este aplicabilitatea piesei, nu un manual de montaj cu proceduri sau cupluri de strângere. Înregistrările suplimentare de aplicabilitate disponibile prin endpointuri specifice altor mărci nu sunt interogate automat.
- Denumirile și notele sunt afișate în română alături de original. Dicționarul tehnic acoperă termenii frecvenți; textele necunoscute sunt traduse într-un lot limitat prin sesiunea existentă Claude Code. Dacă traducerea nu reușește, originalul este păstrat și marcat vizibil. Traducerile nu stabilesc compatibilitatea. Codurile OE nu sunt trimise traducătorului pentru reformulare; corecții incluse: haion → tailgate, cardan → propeller shaft, conductă de frână → brake pipe.
- Codul adăugat păstrează schema, poziția, notele, condițiile, ediția și momentul identificării în lista lucrării și în istoricul local criptat. Schimbarea VIN-ului sau a codului retrage asocierea precedentă. Eliminarea ultimei piese și adăugarea ei din nou sunt posibile.
- Imaginea este preluată de server prin POST autentificat local; cheia nu ajunge în URL sau în browser. Sunt acceptate numai legături HTTPS către SoloCatalog, sub rutele de catalog BMW/EPC, fără redirecturi, și imagini raster de maximum 10 MiB. Imaginea este afișată printr-un URL blob local. JSON rămâne limitat la 1 MiB. Contextul VIN și metadatele schemei se păstrează cel mult cinci minute într-un cache în memorie, limitat la 100 de intrări per tip, pentru a evita decodări repetate la deschiderea imaginii. Cota raportată după imagine actualizează interfața; trialul poate taxa inclusiv imaginea.

Test real BMW: căutarea „conductă frână” a găsit `34_1486` (față), `34_1808` (spate) și `34_1489` (prinderi). Schema spate a furnizat o imagine PNG, poziții și 12 repere (conducte, furtunuri și accesorii). Schema prinderilor a furnizat 13 repere, inclusiv două coduri pentru poziția 04; pentru codul `34 30 6784201`, sursa indică producție până la `2015-07`. Notele și datele au fost păstrate, fără a deduce înlocuirea dintre coduri. Lista textuală veche de 13 suporturi nu este lista completă de conducte.

Verificări: 96 teste automate trecute (inclusiv fixture-uri BMW cu VIN anonimizat, destinații imagini, condiții de producție, traduceri și păstrarea/retragerea asocierii), TypeScript și build de producție. Browser: identificare în română, cele trei scheme, imagine, selectarea poziției, adăugare cu dovezi și retragerea lor la editarea codului. Traducerea reală a unui termen necunoscut prin Claude Code a reușit. Testele de interfață nu au pornit căutări la furnizori și nu au plasat comenzi.

La verificarea finală în browser, căutarea „conductă frână” a trimis `brake pipe` și a returnat 9 candidați textuali traduşi; răspunsul istoric de 13 rezultate este păstrat ca fixture de regresie. Salvarea și recitirea datelor de identificare dintr-o lucrare criptată au fost verificate într-un director temporar. Ultima cotă raportată după imagine: 60/100 în trial. Schema spate a rămas deschisă, fără piese temporare în listă.
