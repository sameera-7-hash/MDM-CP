/* Ballot receipts and the audit log (results page). Maths in backend/audit.py.
 * A teaching demonstration of modular arithmetic, NOT production cryptography.
 */

Object.assign(FORMULAS, {
  receipt: { name: "Ballot receipt", unit: 5,
    eq: "<i>r</i> = <i>g</i><sup><i>k</i></sup> mod <i>p</i>",
    where: [["<i>r</i>", "the receipt"], ["<i>k</i>", "ballot number (1st ballot, 2nd ballot, …)"], ["<i>g</i>", "5, a fixed base"], ["<i>p</i>", "10007, a prime"], ["mod <i>p</i>", "remainder after dividing by p"]],
    why: "5 is a primitive root of 10007, so the first p − 1 receipts are all different." },
  fermat: { name: "Fermat's little theorem", unit: 5,
    eq: "<i>g</i><sup><i>p</i> − 1</sup> ≡ 1 (mod <i>p</i>)",
    where: [["<i>g</i>, <i>p</i>", "the base 5 and the prime 10007"], ["≡ (mod <i>p</i>)", "same remainder when divided by p"]],
    why: "So a huge exponent E can be swapped for the small one, E mod (p − 1), without changing the receipt." },
  receiptPeriod: { name: "Receipts repeat after p − 1 ballots", unit: 3,
    eq: "<i>r</i><sub><i>k</i> + (<i>p</i> − 1)</sub> = <i>r</i><sub><i>k</i></sub>",
    where: [["<i>r</i><sub><i>k</i></sub>", "receipt of ballot k"], ["<i>p</i> − 1", "10006, the number of different receipts"]],
    why: "Pigeonhole: with only p − 1 receipts, ballot p must reuse one, and Fermat says it is ballot 1's." },
});

function auditHTML() {
  return `<div id="audit-box" aria-busy="true"><p class="muted">Loading the audit log…</p></div>`;
}

async function loadAudit(id) {
  const box = document.getElementById("audit-box");
  if (!box) return;
  const a = await api(`/elections/${id}/audit`);
  if (!box.isConnected) return;
  const f = a.fermat;
  const short = (h) => `${h.slice(0, 10)}…`;
  box.removeAttribute("aria-busy");
  box.innerHTML = `
    <div class="banner info teaching"><div><strong>Teaching demonstration, not real cryptography.</strong>
      p and g are public and small, so anyone can compute every receipt. A receipt shows that a ballot was counted; it does not keep the ballot secret.</div></div>
    <div class="formulas two" style="--m:var(--stamp)">
      ${fx("receipt", `p = ${a.p}, g = ${a.g}${a.ballots ? `; ballot ${a.ballots} → ${a.g}<sup>${a.ballots}</sup> mod ${a.p} = ${a.latest_receipt}` : ""}`)}
      ${fx("fermat", `${a.g}<sup>${a.p - 1}</sup> mod ${a.p} = ${f.fermat_check}; for E = ${f.exponent.toLocaleString()}, E mod ${a.p - 1} = ${f.reduced}, so ${a.g}<sup>E</sup> mod ${a.p} = ${a.g}<sup>${f.reduced}</sup> mod ${a.p} = ${f.direct}`)}
      ${fx("receiptPeriod", `${(a.p - 1).toLocaleString()} distinct receipts; ballot ${a.p.toLocaleString()} would repeat ballot 1's receipt ${a.g}`)}
    </div>
    <details class="proof">
      <summary>Worked example: ${a.g}<sup>${f.reduced}</sup> mod ${a.p} by square-and-multiply</summary>
      <p class="small muted">Read the exponent ${f.reduced} in binary (${f.reduced.toString(2)}). For each bit: square, then multiply by ${a.g} if the bit is 1. ${f.steps.length} steps instead of ${f.reduced.toLocaleString()} multiplications.</p>
      <div class="table-wrap"><table class="sm-table">
        <thead><tr><th scope="col">Step</th><th scope="col" class="num">Bit</th><th scope="col">Operation</th><th scope="col" class="num">Value mod ${a.p}</th></tr></thead>
        <tbody>${f.steps.map((s, i) => `<tr><td>${i + 1}</td><td class="num">${s.bit}</td><td>${s.bit ? `square, × ${a.g}` : "square"}</td><td class="num">${s.value}</td></tr>`).join("")}</tbody>
      </table></div>
    </details>

    <div class="grid grid-2 audit-grid">
      <div class="card">
        <h3>Check a receipt</h3>
        <p class="muted small">Voters see their receipt after casting a ballot. Paste it here to confirm the ballot is in the tally.</p>
        <form class="row" id="receipt-form">
          <label for="receipt-code" class="sr-only">Receipt code</label>
          <input type="text" inputmode="numeric" id="receipt-code" placeholder="e.g. ${a.latest_receipt ?? a.g}" autocomplete="off" />
          <button class="btn btn-primary" type="submit">Check</button>
        </form>
        <div id="receipt-result" class="receipt-result" role="status"></div>
      </div>
      <div class="card">
        <h3>Append-only audit log</h3>
        <p class="small ${a.verification.ok ? "ok-text" : "bad-text"}"><span class="tick ${a.verification.ok ? "pass" : "fail"}" aria-hidden="true">${a.verification.ok ? "✓" : "✗"}</span>
          ${a.verification.ok ? `Hash chain intact: every entry matches the hash before it, and the ${a.ballots} stored ballots match their logged digests.` : esc(a.verification.problems.join(" "))}</p>
        ${a.reconstructed && a.log.length ? `<p class="muted small">This election predates the log, so its first entry was reconstructed from the stored ballots.</p>` : ""}
        ${a.log.length ? `<div class="table-wrap"><table class="log-table">
          <thead><tr><th scope="col">#</th><th scope="col">Event</th><th scope="col" class="num">Ballots</th><th scope="col">Time</th><th scope="col">Running hash</th></tr></thead>
          <tbody>${a.log.slice(-8).map((x, i, arr) => `<tr><td>${a.log.length - arr.length + i + 1}</td>
            <td>${x.event === "cleared" ? "cleared" : "added"}</td>
            <td class="num">${x.event === "ballots" ? `${x.seq_from}–${x.seq_to}` : "—"}</td>
            <td>${new Date(x.time * 1000).toLocaleTimeString()}</td>
            <td class="mono" title="${x.hash}">${short(x.hash)}</td></tr>`).join("")}</tbody>
        </table></div>
        ${a.log.length > 8 ? `<p class="muted small note">Showing the last 8 of ${a.log.length} entries.</p>` : ""}` : `<p class="muted small">No ballots yet.</p>`}
        <p class="muted small note">Each running hash = SHA-256(previous hash + this entry), so changing any past entry changes every hash after it.</p>
      </div>
    </div>`;

  document.getElementById("receipt-form").onsubmit = async (ev) => {
    ev.preventDefault();
    const out = document.getElementById("receipt-result");
    const code = document.getElementById("receipt-code").value.trim();
    if (!/^\d+$/.test(code)) { out.className = "receipt-result bad-text"; out.textContent = "A receipt is a whole number."; return; }
    const r = await api(`/elections/${id}/receipt/${code}`);
    out.className = `receipt-result ${r.found ? "ok-text" : "bad-text"}`;
    out.innerHTML = r.found
      ? r.matches.map((m) => `✓ Ballot #${m.sequence} is in the tally: ${m.ranking.map(esc).join(" › ")}`).join("<br>")
      : `✗ No ballot in this election has receipt ${esc(code)}.`;
  };
}
