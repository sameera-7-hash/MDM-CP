/* CSV import (results page) and the printable one-page report (#/e/<id>/report). */

function bindCsvImport(id, C) {
  const input = document.getElementById("csv-file"), err = document.getElementById("csv-error");
  if (!input) return;
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    err.textContent = "";
    try {
      const text = await file.text();
      const r = await api(`/elections/${id}/ballots/csv`, { method: "POST", body: { csv: text } });
      toast(`Imported ${r.rows} row${r.rows === 1 ? "" : "s"}. ${r.ballot_count} ballots in total.`);
      renderResults(id);
    } catch (e) {
      err.textContent = e.message;
    } finally {
      input.value = "";
    }
  };
}

async function renderReport(id) {
  const r = await api(`/elections/${id}/results`);
  const e = r.election, C = e.candidates, t = r.tournament, v = e.ballot_count;
  const rounds = r.instant_runoff.rounds;
  const passed = r.verification.filter((c) => c.passed).length;
  const win = (key) => (r.summary[key].length ? r.summary[key].map(esc).join(" and ") : "No winner");

  app.innerHTML = `
    <div class="report-tools no-print">
      <a href="#/e/${id}/results" class="muted small">← Back to results</a>
      <button class="btn btn-primary" id="print-report">Print or save as PDF</button>
    </div>
    <article class="report" aria-labelledby="rep-title">
      <header class="report-head">
        <div>
          <div class="eyebrow">FairVote election report</div>
          <h1 id="rep-title">${esc(e.title)}</h1>
          ${e.description ? `<p class="muted">${esc(e.description)}</p>` : ""}
        </div>
        <dl class="report-meta">
          <div><dt>Ballots</dt><dd>${v}</dd></div>
          <div><dt>Candidates</dt><dd>${C.length}</dd></div>
          <div><dt>Generated</dt><dd>${new Date().toLocaleString()}</dd></div>
        </dl>
      </header>

      <section>
        <h2>Winners</h2>
        <table class="report-table">
          <thead><tr><th scope="col">Method</th><th scope="col">Winner</th><th scope="col">Rule</th></tr></thead>
          <tbody>
            <tr><th scope="row">Plurality</th><td>${win("plurality")}</td><td>Most first choices</td></tr>
            <tr><th scope="row">Borda count</th><td>${win("borda")}</td><td>n − 1 − position points per ballot</td></tr>
            <tr><th scope="row">Instant runoff</th><td>${win("instant_runoff")}</td><td>Eliminate the weakest until a majority (${rounds[0]?.majority_needed ?? "–"})</td></tr>
            <tr><th scope="row">Condorcet</th><td>${win("condorcet")}</td><td>Beats every rival head-to-head</td></tr>
          </tbody>
        </table>
        <p class="report-headline"><strong>${esc(r.story.headline)}</strong></p>
        ${r.story.points.length ? `<ul class="report-points">${r.story.points.map((p) => `<li>${esc(p.text)}</li>`).join("")}</ul>` : ""}
      </section>

      ${v ? `
      <div class="report-cols">
        <section>
          <h2>Scores</h2>
          <table class="report-table">
            <thead><tr><th scope="col">Candidate</th><th scope="col" class="num">1st</th><th scope="col" class="num">Borda</th><th scope="col" class="num">Wins</th><th scope="col" class="num">Losses</th></tr></thead>
            <tbody>${C.map((c) => `<tr><th scope="row">${esc(c)}</th><td class="num">${r.plurality.scores[c]}</td><td class="num">${r.borda.scores[c]}</td><td class="num">${t.out_degree[c]}</td><td class="num">${t.in_degree[c]}</td></tr>`).join("")}</tbody>
          </table>
        </section>
        <section>
          <h2>Instant runoff</h2>
          <table class="report-table">
            <thead><tr><th scope="col">Candidate</th>${rounds.map((_, i) => `<th scope="col" class="num">R${i + 1}</th>`).join("")}</tr></thead>
            <tbody>${C.map((c) => `<tr><th scope="row">${esc(c)}</th>${rounds.map((rd) => `<td class="num${rd.eliminated === c ? " elim" : ""}">${c in rd.counts ? rd.counts[c] : "–"}</td>`).join("")}</tr>`).join("")}</tbody>
          </table>
        </section>
      </div>

      <section>
        <h2>Head-to-head</h2>
        <p>${t.condorcet_winner ? `Condorcet winner: <strong>${esc(t.condorcet_winner)}</strong> (out-degree n − 1 = ${C.length - 1}).` : "No Condorcet winner."}
          ${t.cycles.length ? ` Cycle: ${t.cycles[0].map(esc).join(" → ")}.` : ""}
          ${t.hamiltonian_path ? ` Hamiltonian path (Rédei): ${t.hamiltonian_path.map(esc).join(" → ")}.` : ""}</p>
      </section>` : ""}

      <footer class="report-foot">
        <strong>Proof of correct counting:</strong> ${passed} of ${r.verification.length} invariants hold
        (${r.verification.map((c) => esc(c.name)).join(", ")}).
      </footer>
    </article>`;
  document.getElementById("print-report").onclick = () => window.print();
}
