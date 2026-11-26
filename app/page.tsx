import Link from "next/link";
import { jobs, pairingCode, workerAlive, allowedOrigins } from "../lib/store";
import AuthenticationActions from "./authentication-actions";
import AccountsForm from "./accounts-form";
import { claudeLoggedIn } from "../lib/claude-login";
import { searchesFor } from "../lib/search-log";
import { accountViews } from "../lib/accounts";
import ClearLogButton from "./clear-log-button";
import StartButton from "./start-button";
import LiveStatus from "./live-status";
export const dynamic = "force-dynamic";
const hasSearches = (runGuid: string) => searchesFor(runGuid).length > 0;
const money = (value: unknown, currency: unknown, vat: unknown) =>
  typeof value === "number"
    ? `${value} ${String(currency ?? "")}${vat === 1 ? " cu TVA" : vat === 0 ? " fără TVA" : ""}`
    : "—";
function Searches({ runGuid }: { runGuid: string }) {
  const searches = searchesFor(runGuid);
  if (searches.length === 0) return null;
  return (
    <details className="log">
      <summary>Rezultate de la furnizori ({searches.length} căutări)</summary>
      {searches.map((search) => (
        <div key={search.id}>
          <h3>
            {search.piece_name ?? "Piesă"} · {search.site_id} · „{search.term}”
          </h3>
          <p>
            {new Date(search.started_at).toLocaleString("ro-RO")} ·{" "}
            {search.duration_ms} ms · {search.result_count} rezultate
          </p>
          {search.error && <p role="alert">{search.error}</p>}
          {search.results.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Cod</th>
                  <th>Nume</th>
                  <th>Marcă</th>
                  <th>Categorie</th>
                  <th>Preț</th>
                  <th>Stoc</th>
                  <th>Livrare</th>
                  <th>Link</th>
                </tr>
              </thead>
              <tbody>
                {search.results.map((r, i) => (
                  <tr key={i}>
                    <td>{String(r.code ?? "")}</td>
                    <td>{String(r.name ?? "")}</td>
                    <td>{String(r.brand ?? "")}</td>
                    <td>{String(r.category ?? "")}</td>
                    <td>
                      {money(r.price_value, r.price_currency, r.price_with_vat)}
                    </td>
                    <td>
                      {r.stock_status === "available"
                        ? `în stoc${r.stock_qty !== null ? ` (${String(r.stock_qty)})` : ""}`
                        : "de confirmat"}
                    </td>
                    <td>{String(r.delivery ?? "—")}</td>
                    <td>
                      {typeof r.source_url === "string" && (
                        <a href={r.source_url} target="_blank" rel="noreferrer">
                          deschide
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </details>
  );
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const tab = (await searchParams).tab;
  const accountsTab = tab === "accounts";
  const claudeTab = tab === "claude";
  const [code, ready, queue, accounts, loggedIn] = await Promise.all([
    pairingCode(),
    workerAlive(),
    jobs(),
    accountViews(),
    claudeLoggedIn(),
  ]);
  const active = queue.filter(
    (job) => !["finished", "blocked"].includes(job.state),
  );
  return (
    <main>
      <LiveStatus active={ready && active.length > 0} />
      <header>
        <span className="brand">FullSD / Service auto</span>
        <span className={ready ? "badge ready" : "badge"}>
          {ready ? "Worker disponibil" : "Worker oprit"}
        </span>
      </header>
      <section className="intro">
        <p className="eyebrow">CĂUTARE LOCALĂ PIESE</p>
        <h1>
          Furnizorii tăi.
          <br />
          Căutări pe calculatorul tău.
        </h1>
        <p>
          Lasă această aplicație pornită. Selectează piesele în FullSD și apasă
          „Începe căutarea”. Poți închide pagina din browser după ce cererea a
          fost acceptată.
        </p>
      </section>
      <nav className="tabs">
        <Link href="/" className={accountsTab || claudeTab ? "" : "active"}>
          Căutări
        </Link>
        <Link href="/?tab=accounts" className={accountsTab ? "active" : ""}>
          Conturi furnizori
        </Link>
        <Link href="/?tab=claude" className={claudeTab ? "active" : ""}>
          Agent Claude
        </Link>
      </nav>
      {claudeTab ? (
        <section className="card">
          <h2>Agent Claude</h2>
          <p>
            Dacă scraperul nu găsește nimic, un agent Claude Code caută piesa pe
            site-ul furnizorului, folosind abonamentul tău Claude (fără cheie
            API).{" "}
            <strong>
              {loggedIn ? "Autentificat." : "Neautentificat — agentul e oprit."}
            </strong>
          </p>
          <h3>Cum te autentifici</h3>
          <ol>
            <li>
              Instalează Claude Code:{" "}
              <code>curl -fsSL https://claude.ai/install.sh | bash</code>
            </li>
            <li>
              În terminal rulează <code>claude auth login</code> și alege
              „Claude account”.
            </li>
            <li>Autentifică-te în browser cu contul Claude (Pro sau Max).</li>
            <li>
              Verifică cu <code>claude auth status</code>, apoi reîncarcă
              pagina.
            </li>
          </ol>
          <p className="note">
            Agentul are doar uneltele de browser ale acestei aplicații: nu poate
            rula comenzi și nu citește fișiere. Consumă din limita
            abonamentului. Dacă ai ANTHROPIC_API_KEY setat în mediu, e ignorat.
          </p>
        </section>
      ) : accountsTab ? (
        <>
          <section className="card">
            <h2>Conturi furnizori</h2>
            <p>
              Parolele sunt salvate criptat numai pe acest calculator și nu se
              trimit către FullSD.
            </p>
            <AccountsForm views={accounts} code={code} />
          </section>
        </>
      ) : (
        <>
          <section className="card">
            <h2>Asociază acest calculator</h2>
            <p>
              Copiază codul de mai jos în câmpul „Cod de asociere locală” din
              tabul „Caută la furnizori” al aplicației principale.
            </p>
            <input aria-label="Cod de asociere" readOnly value={code} />
            <p className="note">
              Codul permite trimiterea cererilor către acest calculator.
              Păstrează-l privat. Conturile furnizorilor se configurează mai jos
              și rămân pe acest calculator.
            </p>
          </section>
          <section className="card">
            <div className="row">
              <h2>Căutări locale</h2>
              <span>{active.length} active</span>
            </div>
            {queue.length === 0 ? (
              <p>Nu ai primit încă nicio căutare.</p>
            ) : (
              <ul>
                {queue
                  .sort((a, b) => b.updatedAt - a.updatedAt)
                  .slice(0, 20)
                  .map((job) => (
                    <li key={job.runGuid}>
                      <div className="row">
                        <strong>
                          {job.state === "finished"
                            ? "Finalizată sau anulată"
                            : job.state === "blocked"
                              ? "Necesită reconectare"
                              : job.state === "awaiting_auth"
                                ? "Așteaptă autentificarea în browser"
                                : job.state === "running"
                                  ? "În curs"
                                  : job.started === false
                                    ? "Așteaptă apăsarea „Caută”"
                                    : "În așteptare"}
                        </strong>
                        <time>
                          {new Date(job.updatedAt).toLocaleString("ro-RO")}
                        </time>
                      </div>
                      <code>{job.runGuid}</code>
                      {job.details?.length ? (
                        <table>
                          <thead>
                            <tr>
                              <th>Piesă</th>
                              <th>Cod</th>
                              <th>Marcă</th>
                              <th>VIN</th>
                              <th>Furnizor</th>
                              <th>Termeni</th>
                            </tr>
                          </thead>
                          <tbody>
                            {job.details.map((d, i) => (
                              <tr key={i}>
                                <td>{d.pieceName}</td>
                                <td>{d.code}</td>
                                <td>{d.brand}</td>
                                <td>{d.vin}</td>
                                <td>{d.siteId}</td>
                                <td>{d.terms.join(", ")}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : null}
                      {job.started === false && job.state === "queued" && (
                        <StartButton
                          runGuid={job.runGuid}
                          code={code}
                          ready={ready}
                        />
                      )}
                      {job.state === "finished" && (
                        <StartButton
                          runGuid={job.runGuid}
                          code={code}
                          ready={ready}
                          label="Caută din nou"
                        />
                      )}
                      {job.log?.length ? (
                        <details className="log">
                          <summary>Jurnal ({job.log.length})</summary>
                          <ol>
                            {job.log.map((entry, i) => (
                              <li
                                key={i}
                                className={
                                  entry.level === "error" ? "error" : ""
                                }
                              >
                                <time>
                                  {new Date(entry.at).toLocaleTimeString(
                                    "ro-RO",
                                  )}
                                </time>{" "}
                                {entry.message}
                              </li>
                            ))}
                          </ol>
                        </details>
                      ) : null}
                      <Searches runGuid={job.runGuid} />
                      {(job.log?.length || hasSearches(job.runGuid)) && (
                        <ClearLogButton
                          runGuid={job.runGuid}
                          code={code}
                          disabled={["running", "awaiting_auth"].includes(
                            job.state,
                          )}
                        />
                      )}
                      {job.state === "awaiting_auth" && job.authentication && (
                        <div className="auth-panel">
                          <h3>Conectare la {job.authentication.siteId}</h3>
                          <p role="status">{job.authentication.message}</p>
                          <p>
                            Solicitarea expiră la{" "}
                            {new Date(
                              job.authentication.deadline,
                            ).toLocaleTimeString("ro-RO")}
                            .
                          </p>
                          <AuthenticationActions
                            runGuid={job.runGuid}
                            requestId={job.authentication.requestId}
                            code={code}
                            ready={ready}
                          />
                        </div>
                      )}
                      {job.error !== undefined && (
                        <p role="alert">{job.error}</p>
                      )}
                    </li>
                  ))}
              </ul>
            )}
            <form action="/" method="get">
              <button type="submit">Actualizează starea</button>
            </form>
          </section>
        </>
      )}
      <footer>
        Conexiuni aprobate: {allowedOrigins().join(", ")}. Rezultatele se
        sincronizează cu FullSD; nu se trimit comenzi către furnizori.
      </footer>
    </main>
  );
}
