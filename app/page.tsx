import Link from "next/link";
import { jobs, pairingCode, workerAlive, allowedOrigins } from "../lib/store";
import type { LocalJob } from "../lib/store";
import AuthenticationActions from "./authentication-actions";
import AccountsForm from "./accounts-form";
import { claudeLoggedIn } from "../lib/claude-login";
import { searchesFor, type LoggedSearch } from "../lib/search-log";
import { accountViews } from "../lib/accounts";
import { agentSettings } from "../lib/agents/registry";
import ClaudeInstructions from "./claude-instructions";
import AgentsManager from "./agents-manager";
import PieceCard from "./piece-card";
import DeleteSearchButton from "./delete-search-button";
import LocalSearchForm from "./local-search-form";
import StartButton from "./start-button";
import LiveStatus from "./live-status";
import JobProgress from "./job-progress";
import WorkshopPreferences from "./workshop-preferences";
import SoftwareRequirements from "./software-requirements";
import SkillsEditor from "./skills-editor";
import VinTab from "./vin-tab";
import { listSkills } from "../lib/skills";
import { jobViews, matchesHistory } from "../lib/job-view";
import { pieceLabel, taskKey } from "../lib/local-search";
export const dynamic = "force-dynamic";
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
  typeof value === "number" && Number.isFinite(value) && value > 0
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
  searchParams: Promise<{ tab?: string; q?: string }>;
}) {
  const params = await searchParams;
  const tab = params.tab;
  const query = typeof params.q === "string" ? params.q.slice(0, 200) : "";
  const preferencesTab = tab === "preferences";
  const softwareTab = tab === "software";
  const accountsTab = tab === "accounts";
  const claudeTab = tab === "claude";
  const pairingTab = tab === "pairing";
  const skillsTab = tab === "skills";
  const vinTab = tab === "vin";
  const [code, ready, queue, accounts, loggedIn, agents] = await Promise.all([
    pairingCode(),
    workerAlive(),
    jobs(),
    accountViews(),
    claudeLoggedIn(),
    agentSettings(),
  ]);
  const visibleQueue = queue
    .filter((job) => matchesHistory(job, query))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 20);
  const views = new Map(
    visibleQueue.map((job) => [
      job.runGuid,
      jobViews(job, searchesFor(job.runGuid), accounts),
    ]),
  );
  // Suppliers FullSD did not plan for this run are shown disabled: ticking them would search nothing.
  const siteOptions = (job: LocalJob) =>
    accounts.map((account) => {
      const site = { id: account.siteId, name: account.name };
      const view = accounts.find((a) => a.siteId === site.id);
      const inRun =
        job.local === true ||
        !job.details?.length ||
        job.details.some((d) => d.siteId === site.id);
      return {
        id: site.id,
        name: site.name,
        aiOnly: account.custom,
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
        <h1 className="title-red">
          Furnizorii tăi. Căutări pe calculatorul tău.
        </h1>
        <p>
          Lasă această aplicație pornită. Selectează piesele în FullSD și apasă
          „Începe căutarea”. Poți închide pagina din browser după ce cererea a
          fost acceptată.
        </p>
      </section>
      <nav className="tabs">
        <Link
          href="/"
          className={
            accountsTab ||
            claudeTab ||
            pairingTab ||
            preferencesTab ||
            softwareTab ||
            skillsTab ||
            vinTab
              ? ""
              : "active"
          }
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
          Agenți AI
        </Link>
        <Link
          href="/?tab=preferences"
          className={preferencesTab ? "active" : ""}
        >
          Preferințe service
        </Link>
        <Link href="/?tab=software" className={softwareTab ? "active" : ""}>
          Cerințe soft
        </Link>
        <Link href="/?tab=skills" className={skillsTab ? "active" : ""}>
          Skilluri
        </Link>
        <Link href="/?tab=vin" className={vinTab ? "active" : ""}>
          VIN
        </Link>
      </nav>
      {vinTab ? (
        <VinTab code={code} />
      ) : skillsTab ? (
        <section className="card">
          <h2>Skilluri</h2>
          <SkillsEditor code={code} initial={await listSkills()} />
        </section>
      ) : softwareTab ? (
        <SoftwareRequirements code={code} claudeReady={loggedIn} />
      ) : preferencesTab ? (
        <WorkshopPreferences suppliers={accounts} />
      ) : pairingTab ? (
        <section className="card">
          <h2>Asociază acest calculator</h2>
          <p>
            Copiază codul de mai jos în câmpul „Cod de asociere locală” din
            tabul „Caută la furnizori” al aplicației www.fullsd.com.
          </p>
          <input aria-label="Cod de asociere" readOnly value={code} />
          <p className="note">
            Codul permite trimiterea cererilor către acest calculator.
            Păstrează-l privat. Conturile furnizorilor se configurează în tabul
            „Conturi furnizori” și rămân pe acest calculator.
          </p>
        </section>
      ) : claudeTab ? (
        <>
          <section className="card">
            <h2>Agent Claude</h2>
            <p>
              Bifează „Folosește AI agent” sub butonul de căutare pentru ca
              agentul Claude Code să caute piesa pe site-ul furnizorului,
              folosind abonamentul tău Claude (fără cheie API).{" "}
              <strong>
                {loggedIn
                  ? "Autentificat."
                  : "Neautentificat — agentul e oprit."}
              </strong>
            </p>
            <h3>Cum te autentifici</h3>
            <ClaudeInstructions />
            <p className="note">
              Agentul are doar uneltele de browser ale acestei aplicații: nu
              poate rula comenzi și nu citește fișiere. Consumă din limita
              abonamentului. Dacă ai ANTHROPIC_API_KEY setat în mediu, e
              ignorat.
            </p>
          </section>
          <section className="card">
            <h2>Alți agenți și alegerea lor</h2>
            <AgentsManager
              code={code}
              initial={agents}
              claudeReady={loggedIn}
            />
          </section>
        </>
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
              agentReady={loggedIn}
              sites={accounts.map((account) => ({
                aiOnly: account.custom,
                dismantler: account.category === "dismantler",
                id: account.siteId,
                name: account.name,
                ready:
                  account.configured &&
                  account.enabled &&
                  !account.authRequired,
              }))}
            />
          </section>
          <section className="card">
            <div className="row">
              <h2>Căutări locale</h2>
              <span>{active.length} active</span>
            </div>
            <form action="/" method="get" className="history-search">
              <label>
                Caută în istoric după piesă, cod, VIN, vehicul sau lucrare
                <input
                  name="q"
                  defaultValue={query}
                  maxLength={200}
                  placeholder="Cod, VIN sau număr lucrare"
                />
              </label>
              <button type="submit">Filtrează istoricul</button>
              {query && <Link href="/">Resetează</Link>}
            </form>
            {visibleQueue.length === 0 ? (
              <p>Nu există căutări pentru criteriile selectate.</p>
            ) : (
              <ul className="jobs">
                {visibleQueue.map((job) => (
                  <li key={job.runGuid}>
                    {!job.details?.length && (
                      <div className="row">
                        <strong>{stateLabel(job)}</strong>
                        <time>
                          {new Date(job.updatedAt).toLocaleString("ro-RO")}
                        </time>
                      </div>
                    )}
                    {job.local && (
                      <JobProgress
                        runGuid={job.runGuid}
                        code={code}
                        progress={job.taskProgress ?? {}}
                        idle={job.state === "finished"}
                        tasks={(job.details ?? []).flatMap((d) =>
                          d.pieceGuid
                            ? [
                                {
                                  key: taskKey(d.pieceGuid, d.siteId),
                                  pieceGuid: d.pieceGuid,
                                  siteId: d.siteId,
                                  label: `${pieceLabel(d)} · ${accounts.find((a) => a.siteId === d.siteId)?.name ?? d.siteId}`,
                                },
                              ]
                            : [],
                        )}
                      />
                    )}
                    {(job.vehicleLabel || job.workOrder) && (
                      <p>
                        {job.vehicleLabel}
                        {job.workOrder && ` · Lucrare: ${job.workOrder}`}
                      </p>
                    )}
                    {job.details?.length ? (
                      <div className="details">
                        {(views.get(job.runGuid) ?? []).map(
                          ({
                            piece: group,
                            rows,
                            searches: pieceSearches,
                            offers,
                          }) => (
                            <PieceCard
                              key={
                                group.pieceGuid ??
                                `${group.pieceName}|${group.code}|${group.brand}|${group.vin}`
                              }
                              pieceGuid={group.pieceGuid}
                              fullsd={!job.local}
                              offers={offers}
                              piece={{
                                identification: group.identification,
                                pieceName: group.pieceName,
                                code: group.code,
                                brand: group.brand,
                                vin: group.vin,
                              }}
                              suppliers={rows.map((d) => {
                                const prefix = `${d.pieceGuid ? pieceLabel(d) : d.pieceName} · ${d.siteId}: `;
                                // Searches without offers stay in the log, not in the results.
                                const searches = pieceSearches.filter(
                                  (s) =>
                                    s.site_id === d.siteId &&
                                    (s.result_count > 0 || s.error),
                                );
                                return {
                                  siteId: d.siteId,
                                  name:
                                    accounts.find((s) => s.siteId === d.siteId)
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
                              status={
                                <>
                                  <strong>{stateLabel(job)}</strong>
                                  {" · "}
                                  <time>
                                    {new Date(job.updatedAt).toLocaleString(
                                      "ro-RO",
                                    )}
                                  </time>
                                </>
                              }
                              actions={
                                job.state === "finished" && (
                                  <StartButton
                                    key="restart"
                                    runGuid={job.runGuid}
                                    code={code}
                                    ready={ready}
                                    agentReady={loggedIn}
                                    initialUseAiAgent={job.useAiAgent === true}
                                    sites={siteOptions(job)}
                                    label="Caută din nou"
                                  />
                                )
                              }
                              remove={
                                <DeleteSearchButton
                                  key="delete"
                                  runGuid={job.runGuid}
                                  code={code}
                                  disabled={
                                    !(
                                      ["finished", "blocked"].includes(
                                        job.state,
                                      ) ||
                                      (job.state === "queued" &&
                                        job.started === false)
                                    )
                                  }
                                />
                              }
                              busy={["running", "awaiting_auth"].includes(
                                job.state,
                              )}
                            />
                          ),
                        )}
                      </div>
                    ) : null}
                    {job.started === false && job.state === "queued" && (
                      <StartButton
                        runGuid={job.runGuid}
                        code={code}
                        ready={ready}
                        agentReady={loggedIn}
                        initialUseAiAgent={job.useAiAgent === true}
                        sites={siteOptions(job)}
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
                    {job.error !== undefined && <p role="alert">{job.error}</p>}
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
