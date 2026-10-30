/* FairVote frontend. Plain JavaScript, no build step.
 * Routes (hash based):
 *   #/                 elections list, create form, demos
 *   #/e/<id>/vote      ranked ballot
 *   #/e/<id>/results   results dashboard
 *   #/about            how it works
 */

const app = document.getElementById("app");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let msg = data.detail || "Something went wrong.";
    if (Array.isArray(msg)) msg = msg.map((d) => String(d.msg).replace(/^Value error, /, "")).join(" ");
    throw new Error(msg);
  }
  return data;
}

let toastTimer;
function toast(msg, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.toggle("err", isError);
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const listNames = (names) => (names.length ? names.map(esc).join(" and ") : "—");
const timeAgo = (t) => {
  const s = Math.floor(Date.now() / 1000 - t);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t * 1000).toLocaleDateString();
};

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

async function route() {
  const hash = location.hash.slice(1) || "/";
  document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${hash}`));
  const m = hash.match(/^\/e\/([\w-]+)\/(vote|results)$/);
  try {
    if (m && m[2] === "vote") await renderVote(m[1]);
    else if (m) await renderResults(m[1]);
    else if (hash === "/about") renderAbout();
    else await renderHome();
  } catch (err) {
    app.innerHTML = `<div class="card empty"><h2>Couldn't load this page</h2><p>${esc(err.message)}</p><a class="btn" href="#/">Back to elections</a></div>`;
  }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
window.addEventListener("DOMContentLoaded", route);

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

async function renderHome() {
  const [elections, demos] = await Promise.all([api("/elections"), api("/demos")]);

  app.innerHTML = `
    <section class="hero">
      <div class="eyebrow">Ranked-choice election analyzer</div>
      <h1>Same ballots, different winners.</h1>
      <p>Voters rank every candidate. FairVote counts the ballots four different ways, draws the head-to-head tournament graph, and checks its own arithmetic, so you can see exactly when and why "the winner" depends on the rules.</p>
    </section>

    <div class="grid grid-2">
      <form class="card" id="create-form" novalidate>
        <h2>New election</h2>
        <div class="field">
          <label for="title">Title</label>
          <input type="text" id="title" placeholder="Class representative, 2nd year CS" maxlength="120" />
        </div>
        <label>Candidates <span class="muted small">(2 to 8)</span></label>
        <div id="cand-list"></div>
        <button type="button" class="btn btn-ghost btn-sm" id="add-cand">+ Add candidate</button>
        <div class="error" id="create-error"></div>
        <div class="actions"><button class="btn btn-primary" type="submit">Create election</button></div>
      </form>

      <div>
        <h2 style="margin-bottom:.75rem">Try a demo</h2>
        <div class="grid">
          ${demos.map((d) => `
            <button class="card demo-tile" data-demo="${esc(d.key)}">
              <strong>${esc(d.title)}</strong>
              <span class="muted small">${esc(d.description)}</span>
              <span class="go">Load and see results →</span>
            </button>`).join("")}
        </div>
      </div>
    </div>

    <section class="section">
      <div class="section-head"><h2>Your elections</h2><span class="muted small">${elections.length} total</span></div>
      <div class="card">
        ${elections.length ? `<ul class="election-list">${elections.map((e) => `
          <li>
            <div>
              <div class="title">${esc(e.title)}</div>
              <div class="chips">${e.candidates.map((c) => `<span class="chip">${esc(c)}</span>`).join("")}</div>
              <div class="muted small" style="margin-top:4px">${e.ballot_count} ballot${e.ballot_count === 1 ? "" : "s"} · ${timeAgo(e.created_at)}</div>
            </div>
            <div class="row">
              <a class="btn btn-sm" href="#/e/${e.id}/vote">Vote</a>
              <a class="btn btn-sm btn-primary" href="#/e/${e.id}/results">Results</a>
              <button class="btn btn-sm btn-ghost btn-danger" data-delete="${e.id}" aria-label="Delete ${esc(e.title)}">Delete</button>
            </div>
          </li>`).join("")}</ul>`
        : `<div class="empty">Create an election or load a demo to get started.</div>`}
      </div>
    </section>`;

  // Candidate inputs
  const list = document.getElementById("cand-list");
  const addInput = (value = "") => {
    if (list.children.length >= 8) return toast("Up to 8 candidates.", true);
    const row = document.createElement("div");
    row.className = "row field";
    row.innerHTML = `<input type="text" class="cand" maxlength="40" placeholder="Candidate ${list.children.length + 1}" value="${esc(value)}" />
      <button type="button" class="btn btn-icon btn-ghost" aria-label="Remove candidate">×</button>`;
    row.querySelector("button").onclick = () => {
      if (list.children.length > 2) row.remove();
      else toast("An election needs at least 2 candidates.", true);
    };
    row.querySelector("input").oninput = () => (document.getElementById("create-error").textContent = "");
    list.appendChild(row);
  };
  ["", "", ""].forEach(addInput);
  document.getElementById("add-cand").onclick = () => addInput();

  document.getElementById("create-form").onsubmit = async (ev) => {
    ev.preventDefault();
    const err = document.getElementById("create-error");
    const title = document.getElementById("title").value.trim();
    const candidates = [...document.querySelectorAll(".cand")].map((i) => i.value.trim()).filter(Boolean);
    if (!title) return (err.textContent = "Give the election a title.");
    if (candidates.length < 2) return (err.textContent = "Enter at least 2 candidates.");
    try {
      const e = await api("/elections", { method: "POST", body: { title, candidates } });
      toast("Election created");
      location.hash = `#/e/${e.id}/vote`;
    } catch (e) {
      err.textContent = e.message;
    }
  };

  app.querySelectorAll("[data-demo]").forEach((btn) => (btn.onclick = async () => {
    const e = await api(`/demos/${btn.dataset.demo}`, { method: "POST" });
    location.hash = `#/e/${e.id}/results`;
  }));

  app.querySelectorAll("[data-delete]").forEach((btn) => (btn.onclick = async () => {
    if (!confirm("Delete this election and all its ballots?")) return;
    await api(`/elections/${btn.dataset.delete}`, { method: "DELETE" });
    toast("Election deleted");
    renderHome();
  }));
}

// ---------------------------------------------------------------------------
// Vote
// ---------------------------------------------------------------------------

async function renderVote(id) {
  const e = await api(`/elections/${id}`);
  let order = shuffle(e.candidates); // random start order avoids ballot-position bias

  app.innerHTML = `
    <div class="ballot">
      <a href="#/" class="muted small">← All elections</a>
      <div class="ballot-paper" style="margin-top:12px">
        <div class="eyebrow">Official ranked ballot</div>
        <h1 style="font-size:1.8rem">${esc(e.title)}</h1>
        <p class="muted small">Drag the candidates, or use the arrows, so your favourite is at the top. Every candidate must be ranked. The starting order is shuffled for each voter.</p>
        <ol class="rank-list" id="ranks"></ol>
        <div class="field">
          <label for="voter">Voter ID <span class="muted small">(optional, stops double voting; stored only as a hash)</span></label>
          <input type="text" id="voter" placeholder="22CS1042" maxlength="64" />
        </div>
        <div class="error" id="vote-error"></div>
        <div class="actions">
          <button class="btn btn-primary" id="submit">Cast ballot</button>
          <a class="btn" href="#/e/${id}/results">See results</a>
        </div>
      </div>
      <p class="muted small" style="text-align:center;margin-top:14px">${e.ballot_count} ballot${e.ballot_count === 1 ? "" : "s"} cast so far</p>
    </div>`;

  const ol = document.getElementById("ranks");
  let dragIndex = null;

  const draw = () => {
    ol.innerHTML = order.map((c, i) => `
      <li class="rank-item" draggable="true" data-i="${i}">
        <span class="rank-num">${i + 1}</span>
        <span class="rank-name">${esc(c)}</span>
        <span class="rank-btns">
          <button class="btn btn-icon btn-ghost" data-move="-1" data-i="${i}" aria-label="Move ${esc(c)} up" ${i === 0 ? "disabled" : ""}>↑</button>
          <button class="btn btn-icon btn-ghost" data-move="1" data-i="${i}" aria-label="Move ${esc(c)} down" ${i === order.length - 1 ? "disabled" : ""}>↓</button>
        </span>
        <span class="grip" aria-hidden="true">⋮⋮</span>
      </li>`).join("");

    ol.querySelectorAll("[data-move]").forEach((b) => (b.onclick = () => {
      const i = +b.dataset.i, j = i + +b.dataset.move;
      [order[i], order[j]] = [order[j], order[i]];
      draw();
      ol.querySelector(`[data-i="${j}"][data-move="${b.dataset.move}"]`)?.focus();
    }));

    ol.querySelectorAll(".rank-item").forEach((li) => {
      li.ondragstart = (ev) => { dragIndex = +li.dataset.i; li.classList.add("dragging"); ev.dataTransfer.effectAllowed = "move"; };
      li.ondragend = () => li.classList.remove("dragging");
      li.ondragover = (ev) => { ev.preventDefault(); li.classList.add("over"); };
      li.ondragleave = () => li.classList.remove("over");
      li.ondrop = (ev) => {
        ev.preventDefault();
        const to = +li.dataset.i;
        if (dragIndex === null || dragIndex === to) return draw();
        const [moved] = order.splice(dragIndex, 1);
        order.splice(to, 0, moved);
        dragIndex = null;
        draw();
      };
    });
  };
  draw();

  document.getElementById("voter").oninput = () => (document.getElementById("vote-error").textContent = "");
  document.getElementById("submit").onclick = async () => {
    const voter_id = document.getElementById("voter").value.trim() || null;
    try {
      const r = await api(`/elections/${id}/ballots`, { method: "POST", body: { ranking: order, voter_id } });
      document.querySelector(".ballot-paper").innerHTML = `
        <div class="stamped">
          <div class="stamp">Ballot counted</div>
          <p>Your ranking: <strong>${order.map(esc).join(" › ")}</strong></p>
          <p class="muted small">${r.ballot_count} ballot${r.ballot_count === 1 ? "" : "s"} in total.</p>
          <div class="actions" style="justify-content:center">
            <button class="btn" id="again">Next voter</button>
            <a class="btn btn-primary" href="#/e/${id}/results">See results</a>
          </div>
        </div>`;
      document.getElementById("again").onclick = () => renderVote(id);
    } catch (err) {
      document.getElementById("vote-error").textContent = err.message;
    }
  };
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

const METHODS = [
  { key: "plurality", name: "Plurality", color: "var(--m-plurality)", how: "Most first-choice votes." },
  { key: "borda", name: "Borda count", color: "var(--m-borda)", how: "Points by rank: n−1 for first, 0 for last." },
  { key: "instant_runoff", name: "Instant runoff", color: "var(--m-irv)", how: "Eliminate the weakest until someone has a majority." },
  { key: "condorcet", name: "Condorcet", color: "var(--m-condorcet)", how: "" },
];

function bars(scores, winners, color) {
  const max = Math.max(1, ...Object.values(scores));
  return `<div class="bars" style="--m:${color}">${Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .map(([c, v]) => `
      <div class="bar-row ${winners.includes(c) ? "win" : ""}">
        <span class="name">${esc(c)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${(v / max) * 100}%"></div></div>
        <span class="val">${v}</span>
      </div>`).join("")}</div>`;
}

function graphSVG(candidates, t) {
  const W = 460, H = 420, cx = W / 2, cy = H / 2, R = 140, r = 24;
  const pos = {};
  candidates.forEach((c, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / candidates.length;
    pos[c] = { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a), a };
  });
  const cycleEdges = new Set();
  t.cycles.forEach((cyc) => { for (let i = 0; i < cyc.length - 1; i++) cycleEdges.add(`${cyc[i]}→${cyc[i + 1]}`); });
  const smith = new Set(t.smith_set.length < candidates.length ? t.smith_set : []);

  const line = (a, b, cls, arrow) => {
    const p = pos[a], q = pos[b];
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const x1 = p.x + ux * r, y1 = p.y + uy * r, x2 = q.x - ux * (r + (arrow ? 6 : 0)), y2 = q.y - uy * (r + (arrow ? 6 : 0));
    return { svg: `<line class="edge ${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${arrow ? `marker-end="url(#${cls.includes("cycle") ? "arr-c" : "arr"})"` : ""}/>`, mx: x1 + (x2 - x1) * 0.36, my: y1 + (y2 - y1) * 0.36 }; // off-centre so crossing edges' labels don't collide
  };

  let edges = "", labels = "";
  t.edges.forEach((e) => {
    const cyc = cycleEdges.has(`${e.from}→${e.to}`);
    const l = line(e.from, e.to, cyc ? "cycle" : "", true);
    edges += l.svg;
    labels += `<text class="margin ${cyc ? "cycle" : ""}" x="${l.mx}" y="${l.my + 4}" text-anchor="middle">${e.for}–${e.against}</text>`;
  });
  t.ties.forEach(([a, b]) => { edges += line(a, b, "tie", false).svg; });

  const nodes = candidates.map((c) => {
    const p = pos[c];
    const lx = cx + (R + r + 22) * Math.cos(p.a), ly = cy + (R + r + 22) * Math.sin(p.a);
    const anchor = Math.abs(Math.cos(p.a)) < 0.3 ? "middle" : Math.cos(p.a) > 0 ? "start" : "end";
    const cls = c === t.condorcet_winner ? "cw" : smith.has(c) ? "smith" : "";
    return `<g class="node ${cls}"><title>${esc(c)}: out-degree ${t.out_degree[c]}, in-degree ${t.in_degree[c]}</title>
      <circle cx="${p.x}" cy="${p.y}" r="${r}"/>
      <text x="${p.x}" y="${p.y + 4.5}" text-anchor="middle">${t.out_degree[c]}</text>
      <text class="name" x="${lx}" y="${ly + 4}" text-anchor="${anchor}">${esc(c)}</text></g>`;
  }).join("");

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Majority tournament graph">
    <defs>
      <marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--ink-3)"/></marker>
      <marker id="arr-c" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--stamp)"/></marker>
    </defs>${edges}${labels}${nodes}</svg>`;
}

async function renderResults(id) {
  const r = await api(`/elections/${id}/results`);
  const e = r.election, C = e.candidates, t = r.tournament, k = r.combinatorics, v = e.ballot_count;

  let banner;
  if (!v) banner = `<div class="banner info"><div><strong>No ballots yet.</strong>Cast some ballots or paste a batch below to see the analysis.</div></div>`;
  else if (r.methods_agree) banner = `<div class="banner ok"><div><strong>All four methods agree: ${esc(r.summary.plurality[0])} wins.</strong>This electorate has a clear consensus winner.</div></div>`;
  else {
    const distinct = new Set(Object.values(r.summary).filter((w) => w.length === 1).map((w) => w[0])).size;
    banner = `<div class="banner warn"><div><strong>The counting method changes the result${distinct > 1 ? `: ${distinct} different winners` : ""}.</strong>Nothing about the ballots changed, only the rule used to count them.</div></div>`;
  }

  const methodCards = METHODS.map((m) => {
    const w = r.summary[m.key];
    const how = m.key === "condorcet" ? r.condorcet_note : w.length > 1 ? "Tie between these candidates." : m.how;
    return `<div class="card method-card" style="--m:${m.color}">
      <div class="label">${m.name}</div>
      <div class="winner ${w.length ? "" : "none"}">${w.length ? listNames(w) : "No winner"}</div>
      <p>${esc(how)}</p></div>`;
  }).join("");

  const irvTable = r.instant_runoff.rounds.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Candidate</th>${r.instant_runoff.rounds.map((_, i) => `<th class="num">Round ${i + 1}</th>`).join("")}</tr></thead>
      <tbody>${C.map((c) => `<tr><td>${esc(c)}</td>${r.instant_runoff.rounds.map((rd) => {
        if (!(c in rd.counts)) return `<td class="num lose">—</td>`;
        const cls = rd.eliminated === c ? "elim" : r.instant_runoff.winners.includes(c) && rd === r.instant_runoff.rounds.at(-1) ? "win" : "";
        return `<td class="num ${cls}">${rd.counts[c]}</td>`;
      }).join("")}</tr>`).join("")}</tbody>
    </table></div>
    <p class="muted small" style="margin-top:8px">Majority needed: ${r.instant_runoff.rounds[0].majority_needed}. Struck-through numbers were eliminated that round${r.instant_runoff.rounds.some((x) => x.tie_break) ? "; a tie for last place was broken by lowest Borda score" : ""}.</p>` : `<p class="muted">No rounds yet.</p>`;

  const matrix = `
    <div class="table-wrap"><table>
      <thead><tr><th>Prefers ↓ over →</th>${C.map((c) => `<th class="num">${esc(c)}</th>`).join("")}<th class="num">Wins</th></tr></thead>
      <tbody>${C.map((a) => `<tr><th>${esc(a)}</th>${C.map((b) => {
        if (a === b) return `<td class="self"></td>`;
        const x = r.pairwise[a][b], y = r.pairwise[b][a];
        return `<td class="num ${x > y ? "win" : x < y ? "lose" : ""}">${x}</td>`;
      }).join("")}<td class="num">${t.out_degree[a]}</td></tr>`).join("")}</tbody>
    </table></div>
    <p class="muted small" style="margin-top:8px">Cell (row, column) = voters ranking the row candidate above the column candidate. This is the weighted adjacency matrix of the preference digraph; green cells are majority wins.</p>`;

  const graphFacts = `
    <div class="facts">
      <div class="fact"><span class="k">Condorcet winner (out-degree n−1)</span><span class="v">${esc(t.condorcet_winner || "none")}</span></div>
      <div class="fact"><span class="k">Condorcet loser (in-degree n−1)</span><span class="v">${esc(t.condorcet_loser || "none")}</span></div>
      <div class="fact"><span class="k">Directed cycles found</span><span class="v">${t.cycles.length}</span></div>
      <div class="fact"><span class="k">Smith set</span><span class="v">${t.smith_set.map(esc).join(", ")}</span></div>
      <div class="fact"><span class="k">Tied pairs</span><span class="v">${t.ties.length}</span></div>
    </div>
    ${t.cycles.length ? `<div class="banner warn" style="margin-top:14px"><div><strong>Condorcet paradox</strong>${t.cycles.slice(0, 3).map((c) => c.map(esc).join(" → ")).join("<br>")}${t.cycles.length > 3 ? `<br>…and ${t.cycles.length - 3} more` : ""}</div></div>` : ""}
    <h3 style="margin-top:18px">Hamiltonian path</h3>
    ${t.hamiltonian_path ? `<div class="path">${t.hamiltonian_path.map((c) => `<span>${esc(c)}</span>`).join('<span class="arrow">→</span>')}</div>
      <p class="muted small" style="margin-top:6px">Rédei's theorem guarantees every tournament has a path through all candidates where each one beats the next. FairVote builds it by insertion, which is the induction proof run as an algorithm.</p>`
      : `<p class="muted small">Needs a complete tournament with no tied pairs.</p>`}`;

  app.innerHTML = `
    <a href="#/" class="muted small">← All elections</a>
    <div class="section-head" style="margin-top:10px">
      <div><div class="eyebrow">Results · ${v} ballot${v === 1 ? "" : "s"} · ${C.length} candidates</div><h1>${esc(e.title)}</h1>
      ${e.description ? `<p class="muted">${esc(e.description)}</p>` : ""}</div>
      <div class="row"><a class="btn" href="#/e/${id}/vote">Cast a ballot</a><button class="btn btn-ghost" id="refresh">Refresh</button></div>
    </div>
    ${banner}

    <div class="grid grid-4" style="margin-top:16px">${methodCards}</div>

    ${v ? `
    <section class="section grid grid-2">
      <div class="card"><h2>Plurality</h2><p class="muted small">First-choice votes only.</p>${bars(r.plurality.scores, r.plurality.winners, "var(--m-plurality)")}</div>
      <div class="card"><h2>Borda count</h2><p class="muted small">Rank i (from 0) earns n − 1 − i points. Total = v·n(n−1)/2 = ${v * C.length * (C.length - 1) / 2}.</p>${bars(r.borda.scores, r.borda.winners, "var(--m-borda)")}</div>
    </section>

    <section class="section card"><h2>Instant runoff rounds</h2>${irvTable}</section>

    <section class="section">
      <div class="section-head"><h2>Tournament graph</h2><span class="muted small">Edge a → b means a majority prefers a to b</span></div>
      <div class="card graph-wrap">
        <div class="graph">${graphSVG(C, t)}
          <div class="legend"><span>majority edge (for–against)</span><span class="l-cycle">on a directed cycle</span><span class="l-tie">tied pair</span><span class="l-cw">Condorcet winner</span></div>
          <p class="muted small" style="margin-top:6px">The number inside each vertex is its out-degree: how many head-to-head contests it wins.</p>
        </div>
        <div>${graphFacts}</div>
      </div>
    </section>

    <section class="section card"><h2>Pairwise preference matrix</h2>${matrix}</section>
    ` : ""}

    <section class="section">
      <h2>Counting the possibilities</h2>
      <div class="stat-grid">
        <div class="stat"><div class="k">Possible rankings</div><div class="v">${k.possible_rankings.toLocaleString()}</div><div class="f">n! = ${C.length}!</div></div>
        <div class="stat"><div class="k">Rankings actually used</div><div class="v">${k.distinct_rankings_used}</div><div class="f">of ${k.possible_rankings.toLocaleString()}</div></div>
        <div class="stat"><div class="k">Possible election outcomes</div><div class="v">${esc(k.ballot_profiles)}</div><div class="f">C(n! + v − 1, v), balls and bins</div></div>
        <div class="stat"><div class="k">Head-to-head contests</div><div class="v">${k.pairwise_contests}</div><div class="f">C(n, 2)</div></div>
        <div class="stat"><div class="k">Possible tournaments</div><div class="v">${k.possible_tournaments.toLocaleString()}</div><div class="f">2^C(n, 2) orientations of Kₙ</div></div>
      </div>
      <p class="muted small" style="margin-top:10px">"Possible election outcomes" counts distinct anonymous ballot profiles: ${v} identical voters (balls) dropped into ${k.possible_rankings.toLocaleString()} ranking types (bins). The exact number has ${k.ballot_profiles_digits} digit${k.ballot_profiles_digits === 1 ? "" : "s"}.</p>
    </section>

    <section class="section card">
      <h2>Proof of correct counting</h2>
      <p class="muted small">Each invariant below is a theorem about any valid set of ballots. If the tally code had a bug, at least one would fail.</p>
      <ul class="checks">${r.verification.map((c) => `
        <li><span class="tick ${c.passed ? "pass" : "fail"}">${c.passed ? "✓" : "✗"}</span>
          <div><strong>${esc(c.name)}</strong><div class="stmt">${esc(c.statement)}</div><div class="detail">${esc(c.detail)}</div></div></li>`).join("")}
      </ul>
    </section>

    <section class="section grid grid-2">
      <details class="card">
        <summary>Add ballots in bulk</summary>
        <p class="muted small">One line per ranking, with an optional count. Example:<br><code>4: ${C.map(esc).join(" &gt; ")}</code></p>
        <textarea id="bulk" placeholder="${C.map(esc).join(" > ")}"></textarea>
        <div class="error" id="bulk-error"></div>
        <div class="actions"><button class="btn btn-primary" id="bulk-add">Add ballots</button></div>
      </details>
      <details class="card">
        <summary>Manage election</summary>
        <p class="muted small">Share the voting page: <code>${esc(location.origin)}/#/e/${id}/vote</code></p>
        <div class="actions">
          <button class="btn" id="copy-link">Copy voting link</button>
          <button class="btn btn-danger" id="reset">Clear all ballots</button>
        </div>
      </details>
    </section>`;

  document.getElementById("refresh").onclick = () => renderResults(id);
  document.getElementById("copy-link").onclick = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/#/e/${id}/vote`); toast("Link copied"); }
    catch { toast("Couldn't copy. Select the link and copy it manually.", true); }
  };
  document.getElementById("reset").onclick = async () => {
    if (!confirm("Remove every ballot from this election?")) return;
    await api(`/elections/${id}/ballots`, { method: "DELETE" });
    toast("Ballots cleared");
    renderResults(id);
  };

  const bulkErr = document.getElementById("bulk-error");
  document.getElementById("bulk").oninput = () => (bulkErr.textContent = "");
  document.getElementById("bulk-add").onclick = async () => {
    const lookup = Object.fromEntries(C.map((c) => [c.toLowerCase(), c]));
    const lines = document.getElementById("bulk").value.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return (bulkErr.textContent = "Enter at least one ranking.");
    const ballots = [];
    for (const [i, line] of lines.entries()) {
      const m = line.match(/^(\d+)\s*[:x×*]\s*(.+)$/i);
      const count = m ? parseInt(m[1], 10) : 1;
      const names = (m ? m[2] : line).split(/\s*>\s*|\s*,\s*/).map((s) => lookup[s.trim().toLowerCase()]);
      if (names.some((n) => !n) || new Set(names).size !== C.length || names.length !== C.length) {
        return (bulkErr.textContent = `Line ${i + 1}: rank all ${C.length} candidates exactly once, separated by ">".`);
      }
      if (count < 1) return (bulkErr.textContent = `Line ${i + 1}: count must be at least 1.`);
      ballots.push({ ranking: names, count });
    }
    try {
      const res = await api(`/elections/${id}/ballots/bulk`, { method: "POST", body: { ballots } });
      toast(`Added. ${res.ballot_count} ballots in total.`);
      renderResults(id);
    } catch (err) {
      bulkErr.textContent = err.message;
    }
  };
}

// ---------------------------------------------------------------------------
// About
// ---------------------------------------------------------------------------

function renderAbout() {
  app.innerHTML = `
    <article class="prose">
      <div class="eyebrow">How it works</div>
      <h1>The discrete math behind FairVote</h1>
      <p class="muted">SDG 16, target 16.7: responsive, inclusive, participatory and representative decision-making. A fair election needs more than a secure button. It needs a counting rule that voters understand, and that rule can decide the winner.</p>

      <h2>1. Counting methods</h2>
      <ul>
        <li><strong>Plurality:</strong> the candidate with the most first choices wins. Ignores everything below rank 1.</li>
        <li><strong>Borda count:</strong> with n candidates, rank i (from 0) earns n − 1 − i points.</li>
        <li><strong>Instant runoff:</strong> repeatedly eliminate the candidate with the fewest first choices and transfer those ballots, until someone holds a majority.</li>
        <li><strong>Condorcet:</strong> the winner must beat every other candidate head-to-head. Sometimes no such candidate exists.</li>
      </ul>

      <h2>2. Graph theory (Unit 6)</h2>
      <p>The pairwise matrix d[a][b] is a weighted adjacency matrix. Keeping only majority wins gives a <em>tournament</em>: a directed graph with exactly one edge between every pair (unless tied).</p>
      <ul>
        <li>A Condorcet winner is a vertex with out-degree n − 1.</li>
        <li>A Condorcet paradox is a directed cycle, such as Poha → Upma → Idli → Poha.</li>
        <li>Rédei's theorem: every tournament has a Hamiltonian path. The proof by induction is constructive, and FairVote runs it.</li>
        <li>The Smith set is the smallest group of candidates who each beat everyone outside it.</li>
      </ul>

      <h2>3. Counting (Unit 2)</h2>
      <ul>
        <li>There are n! possible rankings of n candidates (permutations).</li>
        <li>With v voters, the number of distinct anonymous ballot profiles is C(n! + v − 1, v), the balls-and-bins formula.</li>
        <li>There are C(n, 2) head-to-head contests and 2^C(n, 2) possible tournaments.</li>
      </ul>

      <h2>4. Proof of correct counting (Unit 1)</h2>
      <p>Every results page re-checks invariants that must hold for any valid set of ballots: plurality votes sum to v; Borda points sum to v·n(n−1)/2; d[a][b] + d[b][a] = v for every pair; double counting gives v·C(n, 2) pairwise preferences; and out-degrees and in-degrees both sum to the number of edges.</p>

      <div class="actions"><a class="btn btn-primary" href="#/">Try a demo</a></div>
    </article>`;
}
