/* Story mode (#/e/<id>/story): a nine-chapter guided walkthrough for the viva.
 *   ← → (or PageUp/PageDown, Space) move between slides, Home/End jump, Esc exits.
 *   N toggles speaker notes on this screen (for rehearsing).
 *   "Speaker window" opens #/e/<id>/speaker: notes only, kept in step through a
 *   BroadcastChannel, so with an extended display the notes stay on the laptop.
 * Every picture is drawn in SVG from this election's own numbers, follows the
 * light/dark theme, and stands still under prefers-reduced-motion.
 */

let storyCleanup = null;
const storyChannel = "BroadcastChannel" in window ? new BroadcastChannel("fairvote-story") : null;

const ord = (k) => `${k}${["th", "st", "nd", "rd"][(k % 100 > 10 && k % 100 < 14) || k % 10 > 3 ? 0 : k % 10]}`;
const clip = (s, k) => (s.length > k ? `${s.slice(0, k - 1)}…` : s);
const plural = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const CROWN = `<svg class="s-crown" viewBox="0 0 24 18" aria-hidden="true" focusable="false"><path d="M2 16 L3.5 5 L8.5 10 L12 2 L15.5 10 L20.5 5 L22 16 Z"/></svg>`;

// Horizontal bars, largest first, each growing in turn. Winners get a crown.
function storyBars(scores, winners, color, { total } = {}) {
  const rows = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map(([, s]) => s));
  return `<ol class="s-bars">${rows.map(([c, s], i) => {
    const win = winners.includes(c);
    return `<li class="a${win ? " win" : ""}" style="--i:${i + 3};--c:${color}">
      <span class="s-name">${esc(c)}${win ? `${CROWN}<span class="sr-only"> (winner)</span>` : ""}</span>
      <span class="s-track"><span class="s-fill" style="--w:${((100 * s) / max).toFixed(1)}%"></span></span>
      <span class="s-val">${s}${total ? `<span class="muted"> / ${total}</span>` : ""}</span></li>`;
  }).join("")}</ol>`;
}

// ---------------------------------------------------------------- pictures

function artBallotBox() {
  const drops = [-8, 6, -3].map((rot, k) => `
    <g class="s-drop" style="--k:${k}"><g transform="translate(${104 + k * 8} 34) rotate(${rot})">
      <rect x="-17" y="-22" width="34" height="44" rx="3" class="s-paper"/>
      <path d="M-10 -12h20M-10 -4h14M-10 4h18M-10 12h9" class="s-pen"/></g></g>`).join("");
  return `<svg viewBox="0 0 240 240" class="s-art-svg" aria-hidden="true" focusable="false">
    <ellipse cx="120" cy="214" rx="92" ry="9" class="s-shadow"/>
    ${drops}
    <path d="M46 112 H194 L184 206 H56 Z" class="s-paper thick"/>
    <path d="M34 98 H206 L194 112 H46 Z" class="s-lid"/>
    <rect x="88" y="101" width="64" height="5" rx="2.5" class="s-slot"/>
    <circle cx="120" cy="158" r="25" class="s-emblem"/>
    <path d="M108 158 l8 8 l15 -17" pathLength="1" class="s-check"/>
  </svg>`;
}

function artBallotFan(ranking) {
  const shown = ranking.slice(0, 5);
  const rows = shown.map((c, i) => {
    const y = 84 + i * 26;
    return `<rect x="60" y="${y - 14}" width="19" height="19" rx="3" class="s-box"/>
      <text x="69.5" y="${y + 0.5}" text-anchor="middle" class="s-art-num">${i + 1}</text>
      <text x="88" y="${y + 0.5}" class="s-art-name">${esc(clip(c, 13))}</text>`;
  }).join("");
  return `<svg viewBox="0 0 240 240" class="s-art-svg" aria-hidden="true" focusable="false">
    <rect x="45" y="26" width="150" height="196" rx="6" class="s-paper back" transform="rotate(-10 120 124)"/>
    <rect x="45" y="26" width="150" height="196" rx="6" class="s-paper back" transform="rotate(7 120 124)"/>
    <g class="s-front">
      <rect x="45" y="22" width="150" height="196" rx="6" class="s-paper thick"/>
      <text x="60" y="47" class="s-art-cap">BALLOT</text>
      <path d="M60 56 H180" class="s-pen"/>
      ${rows}
      ${ranking.length > 5 ? `<text x="60" y="${84 + 5 * 26 - 4}" class="s-art-name muted-fill">+ ${ranking.length - 5} more</text>` : ""}
    </g>
  </svg>`;
}

function artRosette() {
  const pts = Array.from({ length: 32 }, (_, k) => {
    const a = (k * Math.PI) / 16, r = k % 2 ? 66 : 76;
    return `${(120 + r * Math.cos(a)).toFixed(1)},${(100 + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
  return `<svg viewBox="0 0 240 240" class="s-art-svg" aria-hidden="true" focusable="false">
    <path d="M96 150 L78 226 L94 214 L106 230 L118 160 Z" class="s-ribbon"/>
    <path d="M144 150 L162 226 L146 214 L134 230 L122 160 Z" class="s-ribbon"/>
    <g class="s-spin-in">
      <polygon points="${pts}" class="s-rosette"/>
      <circle cx="120" cy="100" r="54" class="s-paper thick"/>
      <circle cx="120" cy="100" r="47" class="s-ring"/>
      <text x="120" y="116" text-anchor="middle" class="s-art-big">1st</text>
    </g>
  </svg>`;
}

function artStairs(n) {
  const w = 200 / n, top = 40, floor = 200;
  const steps = Array.from({ length: n }, (_, k) => {
    const pts = n - 1 - k, h = 26 + (n > 1 ? (118 * pts) / (n - 1) : 118);
    const x = 20 + k * w;
    return `<g class="s-step" style="--k:${k}">
      <rect x="${(x + 2).toFixed(1)}" y="${floor - h}" width="${(w - 4).toFixed(1)}" height="${h}" rx="3" class="s-stair"/>
      <text x="${(x + w / 2).toFixed(1)}" y="${floor - h - 8}" text-anchor="middle" class="s-art-pts">+${pts}</text>
      <text x="${(x + w / 2).toFixed(1)}" y="${floor - 9}" text-anchor="middle" class="s-art-ord">${ord(k + 1)}</text></g>`;
  }).join("");
  return `<svg viewBox="0 0 240 230" class="s-art-svg" aria-hidden="true" focusable="false">
    <text x="20" y="${top - 22}" class="s-art-cap">POINTS PER POSITION</text>
    ${steps}
    <path d="M12 200 H228" class="s-floor"/>
  </svg>`;
}

function artTransfer() {
  const stack = (x, y, k, cls = "") => Array.from({ length: k }, (_, j) =>
    `<rect x="${x}" y="${y - j * 9}" width="44" height="30" rx="3" class="s-paper ${cls}"/>`).join("");
  return `<svg viewBox="0 0 240 230" class="s-art-svg" aria-hidden="true" focusable="false">
    <defs><marker id="s-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" class="s-arrow-head"/></marker></defs>
    <g class="s-gone">${stack(18, 150, 3, "faded")}<path d="M22 112 L58 176 M58 112 L22 176" class="s-cross"/></g>
    ${stack(118, 168, 4)}${stack(178, 168, 5)}
    <path d="M64 122 C 90 70, 120 70, 138 118" class="s-flow" marker-end="url(#s-arr)"/>
    <path d="M64 140 C 110 40, 180 40, 198 108" class="s-flow" marker-end="url(#s-arr)"/>
    <g class="s-hop" style="--k:0"><rect x="26" y="118" width="28" height="20" rx="3" class="s-paper thick"/></g>
    <g class="s-hop two" style="--k:1"><rect x="26" y="118" width="28" height="20" rx="3" class="s-paper thick"/></g>
    <text x="40" y="214" text-anchor="middle" class="s-art-ord">out</text>
    <text x="170" y="214" text-anchor="middle" class="s-art-ord">next choices</text>
  </svg>`;
}

// The election's own majority tournament: an arrow X → Y when more voters rank X above Y.
function artTournament(C, t) {
  const n = C.length, R = n > 6 ? 128 : 116;
  const pos = Object.fromEntries(C.map((c, k) => {
    const a = -Math.PI / 2 + (2 * Math.PI * k) / n;
    return [c, { x: R * Math.cos(a), y: R * Math.sin(a), a }];
  }));
  const inCycle = new Set();
  (t.cycles || []).forEach((cy) => cy.slice(0, -1).forEach((u, k) => inCycle.add(`${u}>${cy[k + 1]}`)));
  const seg = (p, q, gap1, gap2) => {
    const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1;
    return [p.x + (dx / L) * gap1, p.y + (dy / L) * gap1, q.x - (dx / L) * gap2, q.y - (dy / L) * gap2].map((v) => v.toFixed(1));
  };
  let k = 0;
  const edges = t.edges.map((e) => {
    const [x1, y1, x2, y2] = seg(pos[e.from], pos[e.to], 15, 17), cyc = inCycle.has(`${e.from}>${e.to}`);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" pathLength="1" class="s-edge${cyc ? " cyc" : ""}" style="--k:${k++}" marker-end="url(#s-tip${cyc ? "-c" : ""})"/>`;
  }).join("");
  const ties = (t.ties || []).map((p) => {
    const [a, b] = Array.isArray(p) ? p : [p.a ?? p.from, p.b ?? p.to];
    if (!pos[a] || !pos[b]) return "";
    const [x1, y1, x2, y2] = seg(pos[a], pos[b], 15, 15);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="s-edge tie" style="--k:${k++}"/>`;
  }).join("");
  const nodes = C.map((c, j) => {
    const p = pos[c], cw = t.condorcet_winner === c;
    const lx = p.x + 24 * Math.cos(p.a), ly = p.y + 24 * Math.sin(p.a) + 5;
    const anchor = Math.cos(p.a) > 0.3 ? "start" : Math.cos(p.a) < -0.3 ? "end" : "middle";
    const dy = anchor === "middle" ? (Math.sin(p.a) < 0 ? -6 : 10) : 0;
    return `<g class="s-gnode${cw ? " cw" : ""}" style="--k:${j}">
      ${cw ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="19" class="s-halo"/>` : ""}
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="11" class="s-dot"/>
      <text x="${lx.toFixed(1)}" y="${(ly + dy).toFixed(1)}" text-anchor="${anchor}" class="s-gname">${esc(clip(c, 16))}</text></g>`;
  }).join("");
  const said = t.edges.map((e) => `${e.from} beats ${e.to} ${e.for} to ${e.against}`).join("; ");
  return `<svg viewBox="-235 -175 470 350" class="s-art-svg graph-art" role="img" aria-label="${esc(`Tournament graph. ${said}.${t.condorcet_winner ? ` ${t.condorcet_winner} beats everyone.` : " No one beats everyone."}`)}">
    <defs>
      <marker id="s-tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 0 L10 5 L0 10 z" class="s-tip"/></marker>
      <marker id="s-tip-c" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 0 L10 5 L0 10 z" class="s-tip c"/></marker>
    </defs>
    <circle r="${R + 34}" class="s-graph-bg"/>
    ${edges}${ties}${nodes}
  </svg>`;
}

function artWreath(big, small) {
  // Two laurel branches climbing from the bottom of a circle (angles in degrees, y down).
  const leaf = (side) => Array.from({ length: 9 }, (_, i) => {
    const a = side < 0 ? 140 + i * 11.5 : 40 - i * 11.5;
    const rad = (a * Math.PI) / 180, r = 84 + (i % 2 ? 8 : -8);
    const x = 120 + r * Math.cos(rad), y = 112 + r * Math.sin(rad);
    const tilt = a + 90 + (side < 0 ? 1 : -1) * (i % 2 ? -28 : 28);
    return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="12" ry="4.6" transform="rotate(${tilt.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" class="s-leaf" style="--k:${i}"/>`;
  }).join("");
  return `<svg viewBox="0 0 240 240" class="s-art-svg" aria-hidden="true" focusable="false">
    <path d="M57 166 A84 84 0 0 1 64 50" class="s-stem"/><path d="M183 166 A84 84 0 0 0 176 50" class="s-stem"/>
    ${leaf(-1)}${leaf(1)}
    <text x="120" y="${small ? 128 : 124}" text-anchor="middle" class="s-art-huge" style="font-size:${big.length > 2 ? Math.min(40, Math.round(200 / big.length)) : 64}px">${esc(big)}</text>
    ${small ? `<text x="120" y="152" text-anchor="middle" class="s-art-cap">${esc(small)}</text>` : ""}
    <path d="M117 200 L98 228 L107 224 L110 233 L124 203 Z" class="s-ribbon c"/>
    <path d="M123 200 L142 228 L133 224 L130 233 L116 203 Z" class="s-ribbon c"/>
    <circle cx="120" cy="199" r="6" class="s-ribbon c"/>
  </svg>`;
}

function artScale() {
  const pan = (x) => `<path d="M${x} 74 L${x - 26} 138 M${x} 74 L${x + 26} 138" class="s-string"/>
    <path d="M${x - 34} 138 Q${x} 166 ${x + 34} 138 Z" class="s-pan"/>`;
  return `<svg viewBox="0 0 240 240" class="s-art-svg" aria-hidden="true" focusable="false">
    <path d="M120 64 V206 M84 214 H156" class="s-post"/>
    <path d="M100 214 L120 196 L140 214" class="s-post"/>
    <g class="s-beam">
      <path d="M44 70 H196" class="s-post"/>
      ${pan(56)}${pan(184)}
      <rect x="40" y="114" width="16" height="22" rx="2" class="s-paper thick" transform="rotate(-8 48 125)"/>
      <rect x="54" y="112" width="16" height="22" rx="2" class="s-paper thick" transform="rotate(6 62 123)"/>
      <rect x="176" y="114" width="16" height="22" rx="2" class="s-paper thick"/>
    </g>
    <circle cx="120" cy="66" r="7" class="s-emblem"/>
  </svg>`;
}

function artShield() {
  return `<svg viewBox="0 0 240 240" class="s-art-svg" aria-hidden="true" focusable="false">
    <path d="M120 18 L192 44 V106 C192 152 162 184 120 202 C78 184 48 152 48 106 V44 Z" class="s-paper thick"/>
    <path d="M120 32 L180 54 V106 C180 144 154 172 120 187 C86 172 60 144 60 106 V54 Z" class="s-ring"/>
    <path d="M90 108 l20 20 l40 -44" pathLength="1" class="s-check big"/>
    ${[56, 98, 140].map((x, k) => `<rect x="${x}" y="210" width="44" height="18" rx="9" class="s-link" style="--k:${k}"/>`).join("")}
  </svg>`;
}

// ---------------------------------------------------------------- slides

async function buildSlides(id) {
  const [r, rob, prof] = await Promise.all([
    api(`/elections/${id}/results`),
    api(`/elections/${id}/robustness`).catch(() => ({})),
    api(`/elections/${id}/profile`),
  ]);
  const e = r.election, C = e.candidates, v = e.ballot_count, n = C.length, t = r.tournament;
  if (!v) {
    return [{ title: "No ballots yet", eyebrow: "Chapter 1", art: artBallotBox(),
      body: `<p class="slide-lead a" style="--i:2">Cast a few ballots first; the story is told from them.</p>`,
      notes: "There are no ballots yet. Open the ballot page or load a scenario." }];
  }
  const fact = r.combinatorics.possible_rankings;
  const names = (w) => (!w.length ? "No single winner" : w.length === 1 ? esc(w[0]) : `${w.slice(0, -1).map(esc).join(", ")} and ${esc(w.at(-1))}`);
  const pointsFor = (key) => r.story.points.filter((p) => p.method === key).map((p) => `<p class="slide-why a" style="--i:9">${emphasise(p.text, C)}</p>`).join("");
  const agreeText = r.story.points.find((p) => p.method === "agree")?.text;
  const answers = new Set(METHODS.map((m) => r.summary[m.key].join(" + ") || "none")).size;
  const ph = r.counting_insights?.pigeonhole;
  const top = prof[0];

  // Chapter 2: identical rankings stacked as piles of ballots.
  const piles = prof.slice(0, 5).map((p, i) => `
    <li class="a" style="--i:${i + 3}">
      <span class="s-pile" aria-hidden="true">${Array.from({ length: Math.min(p.count, 10) }, (_, j) => `<i style="--j:${j}"></i>`).join("")}${p.count > 10 ? "<b>…</b>" : ""}</span>
      <span class="s-count">${p.count}×</span>
      <span class="s-order">${p.ranking.map((c, j) => `<span><small>${j + 1}</small>${esc(c)}</span>`).join("")}</span></li>`).join("");

  // Chapter 5: instant runoff rounds as a candidates × rounds grid, revealed one round at a time.
  const rounds = r.instant_runoff.rounds;
  const outRound = {};
  rounds.forEach((rd, k) => { if (rd.eliminated) outRound[rd.eliminated] = k; });
  const irvOrder = [...C].sort((a, b) => (outRound[b] ?? 99) - (outRound[a] ?? 99) || (rounds.at(-1).counts[b] ?? 0) - (rounds.at(-1).counts[a] ?? 0));
  const irvGrid = `<div class="table-wrap a" style="--i:4"><table class="s-irv">
    <thead><tr><th scope="col">Candidate</th>${rounds.map((_, k) => `<th scope="col">Round ${k + 1}</th>`).join("")}</tr></thead>
    <tbody>${irvOrder.map((c) => `<tr${r.summary.instant_runoff.includes(c) ? ' class="win"' : ""}><th scope="row">${esc(c)}${r.summary.instant_runoff.includes(c) ? `${CROWN}<span class="sr-only"> (winner)</span>` : ""}</th>${rounds.map((rd, k) => {
      if (!(c in rd.counts)) return `<td class="gone" style="--r:${k}"><span class="sr-only">out</span></td>`;
      const x = rd.counts[c], el = rd.eliminated === c;
      return `<td style="--r:${k}"${el ? ' class="elim"' : ""}><span class="s-cell"><span class="s-fill" style="--w:${((100 * x) / v).toFixed(1)}%"></span><span class="s-n">${x}${el ? ' <span class="s-x" aria-hidden="true">✕</span><span class="sr-only">, eliminated</span>' : ""}</span></span></td>`;
    }).join("")}</tr>`).join("")}</tbody></table></div>`;

  // Chapter 6: wins and losses in the tournament.
  const record = [...C].sort((a, b) => r.copeland.scores[b] - r.copeland.scores[a]).map((c, i) => `
    <li class="a" style="--i:${i + 4}"><span>${esc(c)}</span><span class="mono">${t.out_degree[c]} won · ${t.in_degree[c]} lost</span></li>`).join("");

  // Chapter 8: how many changed ballots would flip each result.
  const marginRow = (m, i) => {
    const x = rob[m.key];
    let icons = "", label;
    if (!x || x.winner === null || x.winner === undefined) label = x?.note ? esc(x.note) : "No single winner to dislodge.";
    else {
      const k = x.margin ?? x.lower;
      icons = Array.from({ length: Math.min(k, 12) }, (_, j) => `<i style="--j:${j}"></i>`).join("") + (k > 12 ? "<b>…</b>" : "");
      label = x.margin != null ? `<strong>${plural(x.margin, "ballot")}</strong> of ${v}` : `between <strong>${x.lower}</strong> and <strong>${x.upper}</strong> of ${v} <span class="muted">(search budget reached)</span>`;
    }
    return `<li class="a" style="--i:${i + 3};--c:${m.color}"><span class="s-mname">${m.name}</span><span class="s-win">${names(r.summary[m.key])}</span>
      <span class="s-flip" aria-hidden="true">${icons}</span><span class="s-k">${label}</span></li>`;
  };

  const bordaSum = Object.values(r.borda.scores).reduce((a, b) => a + b, 0);
  const bordaTotal = (v * n * (n - 1)) / 2;
  const passed = r.verification.filter((c) => c.passed).length;

  return [
    { title: esc(e.title), eyebrow: "Chapter 1 · The question", art: artBallotBox(), body: `
        <p class="slide-lead a" style="--i:2">${esc(e.description || "One group, one decision, several fair ways to count.")}</p>
        <p class="s-script a" style="--i:3">Who should win?</p>
        <div class="s-stats">
          <div class="a" style="--i:4"><strong>${v}</strong><span>${v === 1 ? "ballot" : "ballots"}</span></div>
          <div class="a" style="--i:5"><strong>${n}</strong><span>options</span></div>
          <div class="a" style="--i:6"><strong>${fact.toLocaleString()}</strong><span>possible rankings (${n}!)</span></div>
        </div>
        <div class="slide-chips a" style="--i:7">${C.map((c) => `<span class="chip big-chip">${esc(c)}</span>`).join("")}</div>`,
      notes: `Introduce "${e.title}". ${v} people each rank all ${n} options, so each ballot is one of ${n}! = ${fact} orders. Ask the room: who should win? "Most votes" is only one of several reasonable answers, and this story shows four of them.` },

    { title: `${plural(v, "ballot")}, ${plural(prof.length, "order")}`, eyebrow: "Chapter 2 · The ballots", art: artBallotFan(top.ranking), body: `
        <p class="slide-lead a" style="--i:2">Each ballot is a full ranking. Identical rankings are stacked into piles.</p>
        <ol class="s-piles">${piles}</ol>
        ${prof.length > 5 ? `<p class="muted a" style="--i:8">…and ${prof.length - 5} more orders.</p>` : ""}
        <p class="slide-fact a" style="--i:9">Only <strong>${prof.length}</strong> of the <strong>${fact.toLocaleString()}</strong> possible orders appear.
          ${ph?.repeat_forced ? `With ${v} ballots and only ${fact} orders, the <strong>pigeonhole principle</strong> forces a repeat.` : top.count > 1 ? `The most common order was cast <strong>${top.count}</strong> times.` : ""}</p>`,
      notes: `${prof.length} of the ${fact} possible orders were used. The most common, cast ${top.count} time${top.count === 1 ? "" : "s"}, is ${top.ranking.join(" > ")}. The ballot on the right shows it. Everything that follows is computed from exactly these piles.` },

    { title: "Count only the first choices", eyebrow: "Chapter 3 · Rule 1: Plurality", art: artRosette(), tone: "var(--m-plurality)", body: `
        <p class="slide-lead a" style="--i:2">Each ballot counts once, for its top name. Everything below the first line is ignored.</p>
        ${storyBars(r.plurality.scores, r.summary.plurality, "var(--m-plurality)", { total: v })}
        ${ph ? `<p class="s-formula a" style="--i:${n + 4}">Pigeonhole: ${v} ballots, ${n} candidates ⇒ someone has at least ⌈${v}/${n}⌉ = <strong>${ph.first_bound}</strong> first choices. Here the most is <strong>${ph.first_max}</strong>.</p>` : ""}
        ${pointsFor("plurality")}`,
      notes: `Plurality winner: ${r.summary.plurality.join(", ") || "none"}. Only position 1 counts. The pigeonhole line is a guarantee for any ballots: ⌈v/n⌉ = ${ph?.first_bound}.` },

    { title: "Every position earns points", eyebrow: "Chapter 4 · Rule 2: Borda count", art: artStairs(n), tone: "var(--m-borda)", body: `
        <p class="slide-lead a" style="--i:2">First place earns ${n - 1} point${n - 1 === 1 ? "" : "s"}, second ${Math.max(n - 2, 0)}, and so on down to 0 for last. Being everyone's second choice can beat being a few people's first.</p>
        ${storyBars(r.borda.scores, r.summary.borda, "var(--m-borda)")}
        ${bordaSum === bordaTotal ? `<p class="s-formula a" style="--i:${n + 4}">Check: the scores add up to ${bordaSum} = v · n(n − 1)/2 = ${v} · ${n}·${n - 1}/2.</p>` : ""}
        ${pointsFor("borda")}`,
      notes: `Borda winner: ${r.summary.borda.join(", ") || "none"}. Position k earns n − k points. Every ballot hands out the same ${(n * (n - 1)) / 2} points, so the total is always v·n(n−1)/2 = ${bordaTotal}.` },

    { title: "Eliminate the weakest, pass the ballots on", eyebrow: "Chapter 5 · Rule 3: Instant runoff", art: artTransfer(), tone: "var(--m-irv)", body: `
        <p class="slide-lead a" style="--i:2">A winner needs a majority: more than half, so <strong>${rounds[0].majority_needed}</strong> of ${v}. Until someone has it, the candidate with the fewest first choices is knocked out and those ballots move to each voter's next choice.</p>
        ${irvGrid}
        ${rounds.some((rd) => rd.tie_break) ? `<p class="small muted a" style="--i:6">A tie for last place is broken by Borda score: the lower score is eliminated.</p>` : ""}
        ${pointsFor("instant_runoff")}`,
      notes: `Instant runoff winner: ${r.summary.instant_runoff.join(", ") || "none"}, after ${plural(rounds.length, "round")}. Read the grid one column at a time: ${rounds.filter((rd) => rd.eliminated).map((rd) => rd.eliminated).join(", then ") || "no one had to be eliminated"}.` },

    { title: "Every pair goes head to head", eyebrow: "Chapter 6 · Rule 4: Condorcet", art: artTournament(C, t), wide: true, tone: "var(--m-condorcet)", body: `
        <p class="slide-lead a" style="--i:2">${n} candidates make C(${n},2) = <strong>${r.combinatorics.pairwise_contests}</strong> head-to-head contests. An arrow X → Y means more voters rank X above Y.</p>
        <ul class="s-record">${record}</ul>
        <p class="slide-fact a" style="--i:${n + 5}">${t.condorcet_winner ? `<strong>${esc(t.condorcet_winner)}</strong> beats everyone: out-degree ${n - 1} = n − 1.` : t.cycles?.length ? `No one beats everyone: the majorities run in a circle, ${t.cycles[0].map(esc).join(" → ")} (highlighted).` : "No one beats everyone."}${t.ties?.length ? " Dashed lines are tied contests." : ""}</p>
        ${pointsFor("condorcet")}`,
      notes: `Condorcet winner: ${t.condorcet_winner || "none"}. Each arrow is one pairwise majority; out-degree minus in-degree is the Copeland score (${r.copeland.winners.join(", ")} leads). ${t.cycles?.length ? `The red cycle ${t.cycles[0].join(" → ")} is the Condorcet paradox.` : "There is no cycle here."}` },

    { title: r.methods_agree ? "Every rule agrees" : `Same ballots, ${answers} different answers`, eyebrow: "Chapter 7 · The verdict",
      art: artWreath(r.methods_agree ? clip(r.summary.plurality[0] || "", 11) : String(answers), r.methods_agree ? "" : answers === 1 ? "ANSWER" : "ANSWERS"), body: `
        <div class="s-verdict">${[...METHODS, { key: "copeland", name: "Copeland (graph)", color: "var(--m-copeland)" }].map((m, i) => {
          const w = m.key === "copeland" ? r.copeland.winners : r.summary[m.key];
          return `<div class="a" style="--i:${i + 2};--m:${m.color}"><span class="label">${m.name}</span><strong>${names(w)}</strong></div>`;
        }).join("")}</div>
        <p class="slide-fact a" style="--i:8">${esc(r.story.headline)}</p>
        ${agreeText ? `<p class="slide-why a" style="--i:9">${emphasise(agreeText, C)}</p>` : ""}`,
      notes: `${r.methods_agree ? "Here every method agrees, because one candidate is strongest on every measure." : `${answers} different outcomes from the same ballots: that is the point of the project. No rule is "wrong"; each answers a different question.`} Plurality: ${r.summary.plurality.join(", ") || "none"}. Borda: ${r.summary.borda.join(", ") || "tie/none"}. Instant runoff: ${r.summary.instant_runoff.join(", ") || "none"}. Condorcet: ${r.summary.condorcet.join(", ") || "none"}.` },

    { title: "How close was it?", eyebrow: "Chapter 8 · Fragility", art: artScale(), body: `
        <p class="slide-lead a" style="--i:2">The fewest ballots that would have to be rewritten before each winner is no longer the only winner.</p>
        <ul class="s-margins">${METHODS.map(marginRow).join("")}</ul>
        ${rob.cycle ? `<p class="slide-fact a" style="--i:8">Breaking the cycle ${rob.cycle.cycle.map(esc).join(" → ")} needs ${plural(rob.cycle.margin, "changed ballot")}.</p>` : ""}`,
      notes: `Margins are exact for plurality, Borda and Condorcet: each has a lower-bound proof and a change that meets it, and tests compare them with brute force over all ways to change k ballots. Instant runoff is searched exhaustively up to a budget. Then open the what-if simulator on the results page and press "Move 1 ballot".` },

    { title: "Can we trust the count?", eyebrow: "Chapter 9 · Proof", art: artShield(), body: `
        <p class="slide-lead a" style="--i:2">Every load re-checks theorems that must hold for any valid set of ballots. A bug in the counting would break one.</p>
        <ul class="s-checks">${r.verification.map((c, i) => `<li class="a" style="--i:${i + 3}"><span class="tick ${c.passed ? "pass" : "fail"}" aria-hidden="true">${c.passed ? "✓" : "✗"}</span><span><strong>${esc(c.name)}</strong> <span class="muted">${esc(c.detail)}</span></span></li>`).join("")}</ul>
        <p class="slide-fact a" style="--i:${r.verification.length + 3}"><strong>${passed} of ${r.verification.length}</strong> checks hold. Each ballot also has a receipt g<sup>k</sup> mod p, and every change is written to a hash-chained log.</p>`,
      notes: `Each line is a theorem about any valid set of ballots, re-checked on every load: e.g. Borda points sum to v·n(n−1)/2, and the handshake lemma Σ out-degree = Σ in-degree = |E|. Close with the receipts: Fermat's little theorem and the hash-chained audit log.` },
  ];
}

async function renderStory(id) {
  storyCleanup?.();
  const slides = await buildSlides(id);
  let i = 0, notes = false;
  root.classList.add("story-on");
  app.innerHTML = `
    <div class="story-stage" role="region" aria-roledescription="slide deck" aria-label="Story mode">
      <div class="story-top">
        <span class="story-count" id="story-count" aria-hidden="true"></span>
        <div class="row">
          <button type="button" class="btn btn-sm btn-ghost" id="story-notes" aria-pressed="false" aria-keyshortcuts="N">Notes (N)</button>
          <button type="button" class="btn btn-sm btn-ghost" id="story-speaker">Speaker window</button>
          <a class="btn btn-sm" href="#/e/${id}/results">Exit (Esc)</a>
        </div>
      </div>
      <div class="story-progress" aria-hidden="true"><span id="story-bar"></span></div>
      <section class="slide" id="slide" aria-live="polite"></section>
      <aside class="story-notes" id="story-notes-box" hidden aria-label="Speaker notes"></aside>
      <div class="story-nav">
        <button type="button" class="btn" id="story-prev" aria-label="Previous slide">←</button>
        <div class="story-dots">${slides.map((s, k) => `<button type="button" class="story-dot" data-k="${k}" aria-label="Slide ${k + 1}: ${s.title}"></button>`).join("")}</div>
        <button type="button" class="btn btn-primary" id="story-next" aria-label="Next slide">→</button>
      </div>
    </div>`;

  const show = (k) => {
    const next = Math.max(0, Math.min(slides.length - 1, k));
    const dir = next < i ? "prev" : "next";
    i = next;
    const s = slides[i];
    const el = document.getElementById("slide");
    el.style.setProperty("--tone", s.tone || "var(--stamp)");
    el.innerHTML = `
      <div class="slide-grid${s.wide ? " wide" : ""}">
        <div class="slide-main">
          <div class="eyebrow a" style="--i:0">${s.eyebrow}</div>
          <h1 class="a" style="--i:1">${s.title}</h1>
          ${s.body}
        </div>
        ${s.art ? `<figure class="slide-art">${s.art}</figure>` : ""}
      </div>`;
    el.classList.remove("go-next", "go-prev"); void el.offsetWidth; el.classList.add(`go-${dir}`);
    document.getElementById("story-count").textContent = `${i + 1} / ${slides.length}`;
    document.getElementById("story-bar").style.transform = `scaleX(${(i + 1) / slides.length})`;
    document.getElementById("story-notes-box").innerHTML = `<strong>Notes</strong> ${esc(s.notes)}`;
    document.querySelectorAll(".story-dot").forEach((d, j) => {
      d.classList.toggle("on", j === i);
      if (j === i) d.setAttribute("aria-current", "step"); else d.removeAttribute("aria-current");
    });
    document.getElementById("story-prev").disabled = i === 0;
    document.getElementById("story-next").disabled = i === slides.length - 1;
    post();
  };
  // Tell the speaker window which slide is showing.
  const post = () => storyChannel?.postMessage({ id, i, total: slides.length, notes: slides[i].notes,
    title: new DOMParser().parseFromString(slides[i].title, "text/html").body.textContent });
  const toggleNotes = () => {
    notes = !notes;
    document.getElementById("story-notes-box").hidden = !notes;
    document.getElementById("story-notes").setAttribute("aria-pressed", String(notes));
  };
  const onKey = (ev) => {
    if (ev.target.closest("input, textarea, select")) return;
    if (ev.key === " " && ev.target.closest("button, a")) return;
    if (["ArrowRight", "PageDown", " "].includes(ev.key)) { ev.preventDefault(); show(i + 1); }
    else if (["ArrowLeft", "PageUp"].includes(ev.key)) { ev.preventDefault(); show(i - 1); }
    else if (ev.key === "Home") show(0);
    else if (ev.key === "End") show(slides.length - 1);
    else if (ev.key.toLowerCase() === "n" && !ev.ctrlKey && !ev.metaKey) toggleNotes();
    else if (ev.key === "Escape") location.hash = `#/e/${id}/results`;
  };
  const onMsg = (ev) => { if (ev.data?.id === id && ev.data.want === "sync") post(); };
  document.addEventListener("keydown", onKey, true);
  storyChannel?.addEventListener("message", onMsg);
  storyCleanup = () => {
    document.removeEventListener("keydown", onKey, true);
    storyChannel?.removeEventListener("message", onMsg);
    root.classList.remove("story-on");
    storyCleanup = null;
  };
  document.getElementById("story-prev").onclick = () => show(i - 1);
  document.getElementById("story-next").onclick = () => show(i + 1);
  document.querySelectorAll(".story-dot").forEach((d) => (d.onclick = () => show(Number(d.dataset.k))));
  document.getElementById("story-notes").onclick = toggleNotes;
  document.getElementById("story-speaker").onclick = () => window.open(`#/e/${id}/speaker`, "fairvote-speaker", "width=560,height=640");
  show(0);
  document.getElementById("story-next").focus();
}

// Speaker window: notes only, following the slides shown in the main window.
function renderSpeaker(id) {
  storyCleanup?.();
  app.innerHTML = `
    <div class="speaker">
      <div class="eyebrow">Speaker notes · keep this window off the projector</div>
      <h1 id="sp-title">Waiting for story mode…</h1>
      <p class="sp-count muted" id="sp-count"></p>
      <p class="sp-notes" id="sp-notes" aria-live="polite">Open Story mode in the main window; these notes follow its slides.</p>
    </div>`;
  if (!storyChannel) {
    document.getElementById("sp-notes").textContent = "This browser cannot link windows. Press N in story mode to show notes instead.";
    return;
  }
  const onMsg = (ev) => {
    if (ev.data?.id !== id || ev.data.want) return;
    document.getElementById("sp-title").textContent = ev.data.title;
    document.getElementById("sp-count").textContent = `Slide ${ev.data.i + 1} of ${ev.data.total}`;
    document.getElementById("sp-notes").textContent = ev.data.notes;
  };
  storyChannel.addEventListener("message", onMsg);
  storyChannel.postMessage({ id, want: "sync" });
  storyCleanup = () => { storyChannel.removeEventListener("message", onMsg); storyCleanup = null; };
}

// ---------------------------------------------------------------------------
// Syllabus coverage dock: which units the sections on this page use, with the
// ones currently on screen highlighted.
// ---------------------------------------------------------------------------

let dockObserver = null;
function updateSyllabusDock() {
  const dock = document.getElementById("syllabus-dock");
  dockObserver?.disconnect();
  const steps = [...app.querySelectorAll(".step")].filter((s) => s.querySelector(".tag"));
  dock.hidden = !steps.length;
  if (!steps.length) return;
  const list = document.getElementById("dock-list");
  const units = new Set();
  list.innerHTML = steps.map((s) => {
    const tags = [...s.querySelectorAll(".tag")].map((t) => { units.add(t.dataset.unit); return `<span class="unit-chip" data-unit="${t.dataset.unit}">U${t.dataset.unit}</span>`; }).join("");
    const title = s.querySelector("h2").textContent.replace(/^\d+/, "").trim();
    return `<li data-for="${s.id}"><a href="#${s.id}" data-jump="${s.id}">${esc(title)}</a> ${tags}</li>`;
  }).join("");
  document.getElementById("dock-summary").textContent = `Units ${[...units].sort().join(", ")}`;
  list.querySelectorAll("[data-jump]").forEach((a) => (a.onclick = (ev) => {
    ev.preventDefault();
    document.getElementById(a.dataset.jump)?.scrollIntoView({ block: "start" });
  }));
  dockObserver = new IntersectionObserver((entries) => entries.forEach((en) => {
    list.querySelector(`[data-for="${en.target.id}"]`)?.classList.toggle("on-screen", en.isIntersecting);
  }), { threshold: 0.15 });
  steps.forEach((s) => dockObserver.observe(s));
}

document.getElementById("dock-toggle")?.addEventListener("click", () => {
  const btn = document.getElementById("dock-toggle");
  const open = btn.getAttribute("aria-expanded") !== "true";
  btn.setAttribute("aria-expanded", String(open));
  document.getElementById("dock-panel").hidden = !open;
});
