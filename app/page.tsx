import Link from "next/link";
import { PARTS_SITES } from "@/shared/service-auto/parts-search";
import { jobs, pairingCode, workerAlive, allowedOrigins } from "../lib/store";
import type { LocalJob } from "../lib/store";
import AuthenticationActions from "./authentication-actions";
import AccountsForm from "./accounts-form";
import { claudeLoggedIn } from "../lib/claude-login";
import { searchesFor, type LoggedSearch } from "../lib/search-log";
import { accountViews } from "../lib/accounts";
import PieceCard from "./piece-card";
import DeleteSearchButton from "./delete-search-button";
import LocalSearchForm from "./local-search-form";
import StartButton from "./start-button";
import LiveStatus from "./live-status";
export const dynamic = "force-dynamic";
// FullSD sends one row per piece and supplier; show each piece once with its suppliers.
const pieceGroups = (job: LocalJob) => {
  const groups = new Map<
    string,
    NonNullable<LocalJob["details"]>[number] & {
      rows: NonNullable<LocalJob["details"]>;
    }
  >();
  for (const d of job.details ?? []) {
    const key = JSON.stringify([d.pieceName, d.code, d.brand, d.vin]);
    const group = groups.get(key) ?? { ...d, rows: [] };
    group.rows.push(d);
    groups.set(key, group);
  }
  return [...groups.values()];
};
const stateLabel = (job: LocalJob) =>
  job.state === "finished"
    ? "Finalizată sau anulată"
    : job.state === "blocked"
      ? "Necesită reconectare"
      : job.state === "awaiting_auth"
        ? "Așteaptă autentificarea în browser"
        : job.state === "running"
          ? "În curs"
          : job.started === false
            ? "Așteaptă apăsarea „Caută”"
            : "În așteptare";
const money = (value: unknown, currency: unknown, vat: unknown) =>
  typeof value === "number"
    ? `${value} ${String(currency ?? "")}${vat === 1 ? " cu TVA" : vat === 0 ? " fără TVA" : ""}`
    : "—";
function Searches({ searches }: { searches: LoggedSearch[] }) {
  if (searches.length === 0)
    return <p className="note">Nicio ofertă găsită.</p>;
  return (
    <div className="log">
      {searches.map((search) => (
        <div key={search.id}>
          <h3>
            {search.piece_name ?? "Piesă"} · {search.site_id} · „{search.term}”
          </h3>
          <p>
            {new Date(search.started_at).toLocaleString("ro-RO")} ·{" "}
            {search.duration_ms} ms
            {search.result_count > 0 && ` · ${search.result_count} rezultate`}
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
    </div>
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
  const pairingTab = tab === "pairing";
  const [code, ready, queue, accounts, loggedIn] = await Promise.all([
    pairingCode(),
    workerAlive(),
    jobs(),
    accountViews(),
    claudeLoggedIn(),
  ]);
  // Suppliers FullSD did not plan for this run are shown disabled: ticking them would search nothing.
  const siteOptions = (job: LocalJob) =>
    PARTS_SITES.map((site) => {
      const view = accounts.find((a) => a.siteId === site.id);
      const inRun =
        !job.details?.length || job.details.some((d) => d.siteId === site.id);
      return {
        id: site.id,
        name: site.name,
        inRun,
        ready:
          inRun &&
          Boolean(view?.configured && view.enabled && !view.authRequired),
        hint: !inRun
          ? "nu e în această căutare"
          : !view?.configured
            ? "fără cont"
            : undefined,
      };
    });
  const active = queue.filter(
    (job) => !["finished", "blocked"].includes(job.state),
  );
  return (
    <main>
      <LiveStatus />
      <header>
        <div className="brand-group">
          <span className="brand">FullSD / Service auto</span>
          <span className="eyebrow">CĂUTARE LOCALĂ PIESE</span>
        </div>
        <span className={ready ? "badge ready" : "badge"}>
          {ready ? "Worker disponibil" : "Worker oprit"}
        </span>
      </header>
      <section className="intro">
        <h1>Furnizorii tăi. Căutări pe calculatorul tău.</h1>
        <p>
          Lasă această aplicație pornită. Selectează piesele în FullSD și apasă
          „Începe căutarea”. Poți închide pagina din browser după ce cererea a
          fost acceptată.
        </p>
      </section>
      <nav className="tabs">
        <Link
          href="/"
          className={accountsTab || claudeTab || pairingTab ? "" : "active"}
        >
          Căutări
        </Link>
        <Link href="/?tab=accounts" className={accountsTab ? "active" : ""}>
          Conturi furnizori
        </Link>
        <Link href="/?tab=pairing" className={pairingTab ? "active" : ""}>
          Asociere
        </Link>
        <Link href="/?tab=claude" className={claudeTab ? "active" : ""}>
          Agent Claude
        </Link>
      </nav>
      {pairingTab ? (
        <section className="card">
          <h2>Asociază acest calculator</h2>
          <p>
            Copiază codul de mai jos în câmpul „Cod de asociere locală” din
            tabul „Caută la furnizori” al aplicației principale.
          </p>
          <input aria-label="Cod de asociere" readOnly value={code} />
          <p className="note">
            Codul permite trimiterea cererilor către acest calculator.
            Păstrează-l privat. Conturile furnizorilor se configurează în tabul
            „Conturi furnizori” și rămân pe acest calculator.
          </p>
        </section>
      ) : claudeTab ? (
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
            <h2>Caută acum</h2>
            <p>
              Caută direct la furnizori, fără FullSD. Rezultatele rămân pe acest
              calculator.
            </p>
            <LocalSearchForm
              code={code}
              ready={ready}
              sites={PARTS_SITES.map((site) => ({
                id: site.id,
                name: site.name,
                ready: Boolean(
                  accounts.find((a) => a.siteId === site.id)?.configured &&
                  accounts.find((a) => a.siteId === site.id)?.enabled &&
                  !accounts.find((a) => a.siteId === site.id)?.authRequired,
                ),
              }))}
            />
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
                        <strong>{stateLabel(job)}</strong>
                        <time>
                          {new Date(job.updatedAt).toLocaleString("ro-RO")}
                        </time>
                      </div>
                      <code>{job.runGuid}</code>
                      {job.details?.length ? (
                        <div className="details">
                          {pieceGroups(job).map((group) => (
                            <PieceCard
                              key={`${group.pieceName}|${group.code}|${group.brand}|${group.vin}`}
                              piece={{
                                pieceName: group.pieceName,
                                code: group.code,
                                brand: group.brand,
                                vin: group.vin,
                              }}
                              suppliers={group.rows.map((d) => {
                                const prefix = `${d.pieceName} · ${d.siteId}: `;
                                // Searches without offers stay in the log, not in the results.
                                const searches = searchesFor(
                                  job.runGuid,
                                ).filter(
                                  (s) =>
                                    s.piece_name === d.pieceName &&
                                    s.site_id === d.siteId &&
                                    (s.result_count > 0 || s.error),
                                );
                                return {
                                  siteId: d.siteId,
                                  name:
                                    PARTS_SITES.find((s) => s.id === d.siteId)
                                      ?.name ?? d.siteId,
                                  terms: d.terms,
                                  resultCount: searches.reduce(
                                    (n, s) => n + s.result_count,
                                    0,
                                  ),
                                  results: <Searches searches={searches} />,
                                  log: (job.log ?? [])
                                    .filter((e) => e.message.startsWith(prefix))
                                    .map((e) => ({
                                      ...e,
                                      message: e.message.slice(prefix.length),
                                    })),
                                };
                              })}
                              editable={
                                Boolean(job.local) &&
                                ["finished", "blocked"].includes(job.state)
                              }
                              runGuid={job.runGuid}
                              code={code}
                              busy={["running", "awaiting_auth"].includes(
                                job.state,
                              )}
                            />
                          ))}
                        </div>
                      ) : null}
                      {job.started === false && job.state === "queued" && (
                        <StartButton
                          runGuid={job.runGuid}
                          code={code}
                          ready={ready}
                          sites={siteOptions(job)}
                        />
                      )}
                      {job.state === "finished" && (
                        <StartButton
                          runGuid={job.runGuid}
                          code={code}
                          ready={ready}
                          sites={siteOptions(job)}
                          label="Caută din nou"
                        />
                      )}
                      <div className="job-actions">
                        <DeleteSearchButton
                          runGuid={job.runGuid}
                          code={code}
                          disabled={
                            !(
                              ["finished", "blocked"].includes(job.state) ||
                              (job.state === "queued" && job.started === false)
                            )
                          }
                        />
                      </div>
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
