# Căutare piese pe mai multe site-uri

Regulă pentru agentul AI de căutare piese. Service-ul auto poate edita acest fișier.

1. Caută piesa pe fiecare site de furnizor selectat, nu doar pe primul.
2. Verifică stocul pentru fiecare ofertă găsită. Dacă piesa nu este în stoc (stoc 0, „indisponibil", „la comandă" fără stoc confirmat), NU o include în rezultate și nu o lua în considerare la comparație.
3. Dacă stocul nu e afișat clar, nu presupune că există: marchează-l necunoscut, nu disponibil.
4. După căutare, dacă pentru site nu există un scraper specializat (adapter în `src/server/parts-scraper/adapters/` și înregistrat în `registry.ts`), cere creat unul: agentul de implementare scrie adapterul după modelul celor existente (materom, webcat, eoriginal) și îl înregistrează. Nu duplica un adapter existent.
