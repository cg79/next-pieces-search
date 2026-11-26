import { jobs, pairingCode, workerAlive, allowedOrigins } from "../lib/store";
export const dynamic = "force-dynamic";
export default async function Page() {
  const [code, ready, queue] = await Promise.all([
    pairingCode(),
    workerAlive(),
    jobs(),
  ]);
  const active = queue.filter(
    (job) => !["finished", "blocked"].includes(job.state),
  );
  return (
    <main>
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
      <section className="card">
        <h2>Asociază acest calculator</h2>
        <p>
          Copiază codul de mai jos în câmpul „Cod de asociere locală” din tabul
          „Caută la furnizori” al aplicației principale.
        </p>
        <input aria-label="Cod de asociere" readOnly value={code} />
        <p className="note">
          Codul permite trimiterea cererilor către acest calculator. Păstrează-l
          privat. Conturile furnizorilor se configurează în FullSD.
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
                          : job.state === "running"
                            ? "În curs"
                            : "În așteptare"}
                    </strong>
                    <time>
                      {new Date(job.updatedAt).toLocaleString("ro-RO")}
                    </time>
                  </div>
                  <code>{job.runGuid}</code>
                  {job.error !== undefined && <p role="alert">{job.error}</p>}
                </li>
              ))}
          </ul>
        )}
        <form action="/" method="get">
          <button type="submit">Actualizează starea</button>
        </form>
      </section>
      <footer>
        Conexiuni aprobate: {allowedOrigins().join(", ")}. Rezultatele se
        sincronizează cu FullSD; nu se trimit comenzi către furnizori.
      </footer>
    </main>
  );
}
