/* Ballot receipts and the audit log (results page). Maths in backend/audit.py.
 * A teaching demonstration of modular arithmetic, NOT production cryptography.
 */

Object.assign(FORMULAS, {
  receipt: { name: "Ballot receipt", unit: 5,
    eq: "<i>r</i><sub><i>k</i></sub> = <i>g</i><sup><i>k</i></sup> mod <i>p</i>",
    why: "Ballot number k gets receipt g^k mod p. Because g is a primitive root, g¹, g², …, g^(p−1) are all different." },
  primitiveRoot: { name: "Primitive root test", unit: 5,
    eq: "<i>g</i><sup>(<i>p</i>−1)/<i>q</i></sup> ≢ 1 (mod <i>p</i>) for every prime <i>q</i> | <i>p</i> − 1",
    why: "The order of g divides p − 1; if it were a proper divisor it would divide some (p − 1)/q, so checking each prime q is enough." },
  fermat: { name: "Fermat's little theorem", unit: 5,
    eq: "<i>g</i><sup><i>p</i>−1</sup> ≡ 1 (mod <i>p</i>)  ⇒  <i>g</i><sup><i>E</i></sup> ≡ <i>g</i><sup><i>E</i> mod (<i>p</i>−1)</sup> (mod <i>p</i>)",
    why: "Write E = q(p − 1) + r; then g^E = (g^(p−1))^q · g^r ≡ 1^q · g^r. Huge exponents shrink to below p − 1." },
  receiptPeriod: { name: "Receipts repeat after p − 1 ballots", unit: 3,
    eq: "<i>r</i><sub><i>k</i> + (<i>p</i>−1)</sub> = <i>r</i><sub><i>k</i></sub>",
    why: "There are only p − 1 possible receipts, so ballot p must share a receipt with an earlier one (pigeonhole); Fermat says exactly which: ballot 1." },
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
      ${fx("primitiveRoot", `p − 1 = ${a.p - 1} = ${a.p_minus_1_factors.join(" × ")}: ${a.primitive_root_checks.map((c) => `${a.g}<sup>${c.power}</sup> ≡ ${c.value}`).join(", ")}, none is 1`)}
      ${fx("fermat", `E = ${f.exponent.toLocaleString()}: E mod ${a.p - 1} = ${f.reduced}, and ${a.g}<sup>E</sup> ≡ ${f.direct} = ${a.g}<sup>${f.reduced}</sup> mod ${a.p} (check: ${a.g}<sup>${a.p - 1}</sup> ≡ ${f.fermat_check})`)}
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
        <p class="muted small note">h<sub>i</sub> = SHA-256(h<sub>i−1</sub> ‖ entry<sub>i</sub>). Changing any past entry changes every hash after it.</p>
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
