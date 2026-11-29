/* "How fragile is this result?" (results page): margins of victory, a what-if
 * simulator and a spoiler table. The maths is in backend/robustness.py.
 */

Object.assign(FORMULAS, {
  marginPlurality: { name: "Plurality margin", unit: 1,
    eq: "min<sub><i>x</i>≠<i>w</i></sub> ⌈ (P(<i>w</i>) − P(<i>x</i>)) / 2 ⌉",
    why: "One changed ballot can take a first place from w and give it to x, closing the gap by at most 2, and that is achievable." },
  marginBorda: { name: "Borda margin", unit: 1,
    eq: "min<sub><i>x</i></sub> min { <i>k</i> : r<sub>(1)</sub> + ⋯ + r<sub>(<i>k</i>)</sub> ≥ B(<i>w</i>) − B(<i>x</i>) },  r<sub><i>b</i></sub> = pts<sub><i>b</i></sub>(<i>w</i>) − pts<sub><i>b</i></sub>(<i>x</i>) + <i>n</i> − 1",
    why: "Rewriting ballot b as \"x first, w last\" cuts the gap by exactly r_b, the most any rewrite of b can; so use the largest r_b first." },
  marginCondorcet: { name: "Condorcet margin", unit: 1,
    eq: "min<sub><i>x</i>≠<i>w</i></sub> ⌈ (<i>d</i>[<i>w</i>][<i>x</i>] − <i>d</i>[<i>x</i>][<i>w</i>]) / 2 ⌉",
    why: "Swapping w and x on one ballot moves that head-to-head count by 2; w stops being the Condorcet winner once any contest is tied." },
  marginIrv: { name: "Instant-runoff search space", unit: 2,
    eq: "(changes of size <i>k</i>) = (ways to pick <i>k</i> ballots to remove) × C(<i>n</i>! + <i>k</i> − 1, <i>k</i>)",
    why: "Instant runoff has no safe shortcut, so every replacement of k ballots is tried for k = 1, 2, … (stars and bars count the new ballots). If the search must stop, the answer is shown as bounds." },
  cycleBreak: { name: "Breaking a cycle", unit: 1,
    eq: "min<sub>(<i>a</i>→<i>b</i>) ∈ cycle</sub> ⌈ (<i>d</i>[<i>a</i>][<i>b</i>] − <i>d</i>[<i>b</i>][<i>a</i>]) / 2 ⌉",
    why: "A cycle needs every edge to keep a strict majority, so tying or reversing its weakest edge is enough, and nothing cheaper works." },
});

const fragile = {};  // per-election simulator state, kept across live refreshes

function fragilityHTML() {
  return `<div id="fragility-box" aria-busy="true"><p class="muted">Computing margins…</p></div>`;
}

async function loadFragility(id, r) {
  const box = document.getElementById("fragility-box");
  if (!box || !r.election.ballot_count) return;
  const [rob, spo] = await Promise.all([api(`/elections/${id}/robustness`), api(`/elections/${id}/spoilers`)]);
  if (!box.isConnected) return;
  const C = r.election.candidates, v = r.election.ballot_count;
  const marginText = (m) => m.margin === null || m.margin === undefined
    ? (m.lower ? `${m.lower}–${m.upper}` : "—") : String(m.margin);
  const label = (m) => m.winner === null ? (m.note || "No unique winner yet") : m.exact ? "exact" : "bounds (search budget reached)";

  const rows = METHODS.map((meth) => {
    const m = rob[meth.key];
    return `<tr style="--m:${meth.color}">
      <th scope="row"><span class="dot-m" aria-hidden="true"></span>${meth.name}</th>
      <td>${m.winner ? esc(m.winner) : "—"}</td>
      <td class="num big-num">${marginText(m)}</td>
      <td class="muted small">${label(m)}${m.formula ? `<br><span class="mono">${esc(m.formula)}</span>` : ""}</td>
      <td>${m.witness.length ? `<button class="btn btn-sm" data-sim="${meth.key}">Try it</button>` : ""}</td>
    </tr>`;
  }).join("");

  const irv = rob.instant_runoff;
  const cyc = rob.cycle;
  box.removeAttribute("aria-busy");
  box.innerHTML = `
    <div class="card">
      <h3>Ballots that must change to alter each winner</h3>
      <div class="table-wrap"><table class="fragile-table">
        <thead><tr><th scope="col">Method</th><th scope="col">Winner</th><th scope="col" class="num">Ballots to change</th><th scope="col">How it was found</th><th scope="col"><span class="sr-only">Simulate</span></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="muted small note">A change replaces one ballot with any full ranking. The winner counts as altered once it is no longer the unique winner (a tie counts).</p>
      <div class="formulas two" style="--m:var(--indigo)">
        ${fx("marginPlurality", esc(rob.plurality.formula || "no unique plurality winner"))}
        ${fx("marginCondorcet", esc(rob.condorcet.formula || rob.condorcet.note || ""))}
        ${fx("marginBorda", esc(rob.borda.formula || "no unique Borda winner"))}
        ${fx("marginIrv", irv.winner ? `searched every change up to k = ${irv.searched_to} (${irv.evaluations.toLocaleString()} recounts)${irv.exact ? "" : `; the true margin is between ${irv.lower} and ${irv.upper}`}` : "no unique winner")}
        ${cyc ? fx("cycleBreak", `${cyc.cycle.map(esc).join(" → ")}: weakest edge ${esc(cyc.edge[0])} → ${esc(cyc.edge[1])} ${cyc.votes[0]}–${cyc.votes[1]}, ${esc(cyc.formula)}`) : ""}
      </div>
    </div>

    <div class="card sim" id="sim">
      <h3>What-if simulator</h3>
      <p class="muted small">Change ballots and watch all four winners update. "Follow" replays the cheapest change found above, one ballot at a time.</p>
      <div class="sim-row">
        <label for="sim-method">Follow the cheapest change for</label>
        <select id="sim-method">${METHODS.filter((m) => rob[m.key].witness.length).map((m) => `<option value="${m.key}">${m.name}</option>`).join("")}</select>
      </div>
      <div class="sim-row">
        <label for="sim-slider" class="sim-slider-label">Ballots changed: <output id="sim-out">0</output></label>
        <input type="range" id="sim-slider" min="0" value="0" step="1" />
        <button type="button" class="btn btn-sm btn-primary" id="sim-step">Move 1 ballot</button>
        <button type="button" class="btn btn-sm btn-ghost" id="sim-reset">Reset</button>
      </div>
      <div class="sim-row">
        <span>Or move one yourself:</span>
        <label for="sim-from" class="sr-only">Ballot to change</label>
        <select id="sim-from"></select>
        <label for="sim-top">move to the top</label>
        <select id="sim-top">${C.map((c) => `<option>${esc(c)}</option>`).join("")}</select>
        <button type="button" class="btn btn-sm" id="sim-move">Move</button>
      </div>
      <div class="sim-winners" id="sim-winners" aria-live="polite"></div>
      <p class="sim-meta"><strong id="sim-total">0</strong> of ${v} ballots changed so far. <span class="muted" id="sim-last"></span></p>
    </div>

    ${spo.length ? `
    <div class="card">
      <h3>Spoilers: remove one candidate and re-run</h3>
      <p class="muted small">If removing someone who did <em>not</em> win changes the winner, that candidate was a spoiler: the result depended on an "irrelevant" alternative. This is shown by example for this election only.</p>
      <div class="table-wrap"><table class="spoiler-table">
        <thead><tr><th scope="col">Remove</th>${METHODS.map((m) => `<th scope="col">${m.name}</th>`).join("")}</tr></thead>
        <tbody>${spo.map((row) => `<tr><th scope="row">${esc(row.removed)}</th>${METHODS.map((m) => {
          const w = row.winners[m.key], hit = row.spoiled[m.key];
          return `<td class="${hit ? "spoiled" : ""}">${w.length ? w.map(esc).join(" and ") : "none"}${hit ? ` <span class="spoil-badge">changed<span class="sr-only"> although ${esc(row.removed)} did not win</span></span>` : ""}</td>`;
        }).join("")}</tr>`).join("")}</tbody>
      </table></div>
      <p class="muted small note">Current winners: ${METHODS.map((m) => `${m.name} ${r.summary[m.key].map(esc).join(" and ") || "none"}`).join(" · ")}. A Condorcet winner can never be spoiled: removing another candidate leaves every head-to-head count unchanged.</p>
    </div>` : ""}`;

  const note = document.getElementById("cycle-break-note");
  if (note && cyc) note.textContent = ` Breaking it needs ${cyc.margin} changed ballot${cyc.margin === 1 ? "" : "s"}: tie or reverse its weakest edge, ${cyc.edge[0]} → ${cyc.edge[1]} (${cyc.votes[0]}–${cyc.votes[1]}).`;
  bindSimulator(id, r, rob);
}

function bindSimulator(id, r, rob) {
  const C = r.election.candidates;
  const key = (rk) => rk.join("\u0001");
  const base = new Map();
  const st = fragile[id] ??= { method: null, step: 0, manual: [] };
  const $ = (s) => document.getElementById(s);
  const methodSel = $("sim-method"), slider = $("sim-slider");
  if (!methodSel.options.length) { $("sim").hidden = true; return; }
  if (st.method && [...methodSel.options].some((o) => o.value === st.method)) methodSel.value = st.method;

  const profileReady = api(`/elections/${id}/profile`).then((rows) => rows.forEach((x) => base.set(key(x.ranking), x.count)));

  const current = () => {
    const prof = new Map(base);
    const moves = [...rob[methodSel.value].witness.slice(0, st.step), ...st.manual];
    for (const mv of moves) {
      const f = key(mv.from), t = key(mv.to);
      if (!prof.get(f)) continue;
      prof.set(f, prof.get(f) - 1);
      prof.set(t, (prof.get(t) || 0) + 1);
    }
    return { prof, moves };
  };

  let pending = 0;
  const refresh = async () => {
    await profileReady;
    const { prof, moves } = current();
    $("sim-out").textContent = st.step;
    $("sim-total").textContent = moves.length;
    $("sim-last").textContent = moves.length ? `Last change: ${moves.at(-1).from.join(" › ")} → ${moves.at(-1).to.join(" › ")}` : "";
    $("sim-from").innerHTML = [...prof].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1])
      .map(([k, c]) => `<option value="${esc(k)}">${esc(k.split("\u0001").join(" › "))} (${c})</option>`).join("");
    const req = ++pending;
    const out = await api("/analyze", { method: "POST", body: { candidates: C, ballots: [...prof].filter(([, c]) => c > 0).map(([k, c]) => ({ ranking: k.split("\u0001"), count: c })) } });
    if (req !== pending) return;
    $("sim-winners").innerHTML = METHODS.map((m) => {
      const now = out.summary[m.key], was = r.summary[m.key];
      const changed = now.join() !== was.join();
      return `<div class="sim-chip ${changed ? "changed" : ""}" style="--m:${m.color}">
        <span class="label">${m.name}</span>
        <strong>${now.length ? now.map(esc).join(" and ") : "No winner"}</strong>
        <span class="small">${changed ? `was ${was.map(esc).join(" and ") || "none"}` : "unchanged"}</span></div>`;
    }).join("");
  };

  const setMethod = () => {
    st.method = methodSel.value;
    slider.max = rob[st.method].witness.length;
    st.step = Math.min(st.step, +slider.max);
    slider.value = st.step;
    refresh();
  };
  methodSel.onchange = () => { st.step = 0; setMethod(); };
  slider.oninput = () => { st.step = +slider.value; refresh(); };
  $("sim-step").onclick = () => { if (st.step < +slider.max) { st.step++; slider.value = st.step; refresh(); } else toast("That method's winner has already changed. Reset or move ballots yourself.", false); };
  $("sim-reset").onclick = () => { st.step = 0; st.manual = []; slider.value = 0; refresh(); };
  $("sim-move").onclick = () => {
    const from = $("sim-from").value.split("\u0001"), top = $("sim-top").value;
    st.manual.push({ from, to: [top, ...from.filter((c) => c !== top)] });
    refresh();
  };
  document.querySelectorAll("[data-sim]").forEach((b) => (b.onclick = () => {
    methodSel.value = b.dataset.sim; st.step = 0; st.manual = []; setMethod();
    $("sim").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }));
  setMethod();
}
