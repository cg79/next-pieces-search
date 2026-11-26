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
5. Progresul, rezultatele, anularea și istoricul rămân în FullSD. Interfața locală oferă o listă de stare, actualizată prin linkul Actualizează starea.

Implicit sunt acceptate `https://fullsd.com` și `http://localhost:3000`. Pentru altă origine, copiază `.env.example` în `.env.local` și setează `PARTS_LOCAL_ALLOWED_ORIGINS` cu originile exacte separate prin virgulă. Next și workerul încarcă aceeași configurație. Nu utiliza wildcard. Callback-ul este construit exclusiv din originea aprobată; redirecturile nu sunt urmate.

Pe serverul principal rămân necesare configurația Mongo existentă și `PARTS_SEARCH_ENCRYPTION_KEY`. Această cheie și URI-ul Mongo **nu** se copiază în companion. Este necesară versiunea actualizată a API-ului principal pentru `startLocal`, `resumeLocal` și `/api/cars/parts-search/agent`.

## Execuție și protecție

- API-ul autentificat principal citește piesele autoritative și creează rularea. Browserul transmite workerului un identificator și un token aleator limitat la acea rulare, valabil maximum șapte zile. Workerul preia taskurile prin API; credențialele nu trec prin browser.
- Conturile rămân criptate pe server în această versiune. Workerul primește credențialele numai în memorie pentru taskul autorizat și deschide Chromium local în context izolat. Nu persistă parole sau cookie-uri de furnizor. Nu transferă sesiuni din browserul personal și nu ocolește CAPTCHA/2FA. Loginul este repetat per task; reutilizarea locală a sesiunilor nu este implementată.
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
