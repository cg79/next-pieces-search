# FullSD — căutare locală piese

Aplicație Next.js de sine stătătoare în directorul `next-pieces-search`, separat de `next-services`, pe portul **3050**. Rulează pe calculatorul operatorului, împreună cu un worker Node.js separat. Browserul trimite căutarea local; închiderea paginii nu oprește workerul. Oprirea calculatorului suspendă execuția până la repornire.

## Pornire

Din directorul acestei aplicații (Node.js 20.9 sau mai nou):

```bash
npm ci
npm run install:browser
npm run dev
```

Interfață: <http://127.0.0.1:3050> (`localhost:3050`). Procesele ascultă numai pe loopback. Pentru producție locală:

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
