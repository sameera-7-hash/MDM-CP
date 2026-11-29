// ---------------------------------------------------------------------------
// Welcome page (#/welcome): the first thing a visitor sees at the bare URL.
// A calligraphic title and an engraved "seal" drawn in SVG, then on to the
// elections home page. Links straight to a ballot or results page skip it.
// ---------------------------------------------------------------------------

const SPLASH_NODES = [
  { id: "A", x: 0, y: -100, m: "plurality" },
  { id: "B", x: 100, y: 0, m: "borda" },
  { id: "C", x: 0, y: 100, m: "irv" },
  { id: "D", x: -100, y: 0, m: "condorcet" },
];
// One arrow for each of the C(4,2) = 6 pairs: a four-candidate tournament.
// A -> B -> C -> A is a cycle (drawn in the stamp colour, as on results pages).
const SPLASH_EDGES = [["A", "B", 1], ["B", "C", 1], ["C", "A", 1], ["A", "D", 0], ["D", "B", 0], ["C", "D", 0]];

const f1 = (v) => Math.round(v * 10) / 10;

function splashSeal() {
  const at = (r, deg) => [f1(r * Math.cos((deg * Math.PI) / 180)), f1(r * Math.sin((deg * Math.PI) / 180))];

  // 24 marks around the rim: one for each of the 4! rankings of four candidates.
  const ticks = Array.from({ length: 24 }, (_, k) => {
    const a = k * 15 - 90;
    if (k % 6 === 0) {
      const [x, y] = at(208, a);
      return `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" transform="rotate(${a + 45} ${x} ${y})" class="sp-gem"/>`;
    }
    const [x1, y1] = at(203, a), [x2, y2] = at(213, a);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join("");

  // Laurel sprigs along the lower inside of the seal.
  const sprig = (from, to) => {
    const steps = 7, out = [];
    const [sx, sy] = at(146, from), [ex, ey] = at(146, to);
    out.push(`<path d="M${sx} ${sy} A146 146 0 0 ${to > from ? 1 : 0} ${ex} ${ey}" class="sp-stem"/>`);
    for (let i = 0; i < steps; i++) {
      const a = from + ((to - from) * (i + 0.5)) / steps;
      const side = i % 2 ? 1 : -1;
      const [x, y] = at(146 + side * 7, a);
      const tilt = a + 90 + (to > from ? 1 : -1) * side * -35;
      out.push(`<ellipse cx="${x}" cy="${y}" rx="9" ry="3.6" transform="rotate(${f1(tilt)} ${x} ${y})" class="sp-leaf"/>`);
    }
    return out.join("");
  };

  const pos = Object.fromEntries(SPLASH_NODES.map((n) => [n.id, n]));
  const edges = SPLASH_EDGES.map(([a, b, cyc], i) => {
    const p = pos[a], q = pos[b];
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const x1 = f1(p.x + ux * 30), y1 = f1(p.y + uy * 30), x2 = f1(q.x - ux * 31), y2 = f1(q.y - uy * 31);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" pathLength="1" class="sp-edge${cyc ? " sp-cyc" : ""}"
      marker-end="url(#sp-arrow${cyc ? "-c" : ""})" style="--d:${0.5 + i * 0.16}s"/>`;
  }).join("");
  const nodes = SPLASH_NODES.map((n, i) => `
    <g class="sp-node" style="--d:${0.25 + i * 0.1}s">
      <circle cx="${n.x}" cy="${n.y}" r="24" style="stroke:var(--m-${n.m})"/>
      <text x="${n.x}" y="${n.y + 7}" text-anchor="middle">${n.id}</text>
    </g>`).join("");

  // Ballot slips drifting towards the seal. Each shows a different ranking,
  // drawn as the four method colours in a different order.
  const ballot = (x, y, rot, order, d) => {
    const rows = order.map((m, i) => `
      <text x="-26" y="${-14 + i * 17}" class="sp-num">${i + 1}</text>
      <rect x="-16" y="${-23 + i * 17}" width="${[38, 30, 34, 26][i]}" height="9" rx="2" style="fill:var(--m-${m})"/>`).join("");
    return `<g transform="translate(${x} ${y}) rotate(${rot})"><g class="sp-ballot" style="--d:${d}s">
      <rect x="-37" y="-50" width="74" height="100" rx="5" class="sp-paper"/>
      <path d="M-25 -37 H25" class="sp-rule"/><path d="M-25 -32 H8" class="sp-rule thin"/>
      ${rows}
      <path d="M-25 44 H25" class="sp-rule thin"/>
    </g></g>`;
  };

  const ring = "M0 -186 A186 186 0 1 1 0 186 A186 186 0 1 1 0 -186";
  return `
  <svg class="sp-seal" viewBox="-300 -262 600 548" role="img" aria-labelledby="sp-seal-title">
    <title id="sp-seal-title">An engraved seal: a tournament graph on four candidates, one arrow for each of the six pairs, with a three-way cycle in red; around it 24 marks, one for each of the 4! possible rankings, and ballot slips drifting in.</title>
    <defs>
      <radialGradient id="sp-glow"><stop offset="0" style="stop-color:var(--stamp);stop-opacity:.16"/><stop offset="1" style="stop-color:var(--stamp);stop-opacity:0"/></radialGradient>
      <marker id="sp-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" style="fill:var(--ink-2)"/></marker>
      <marker id="sp-arrow-c" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" style="fill:var(--stamp)"/></marker>
      <path id="sp-ring" d="${ring}"/>
    </defs>
    <circle r="262" fill="url(#sp-glow)"/>
    <g class="sp-rim">
      <circle r="229" class="sp-line heavy"/>
      <circle r="222" class="sp-line"/>
      <circle r="198" class="sp-line"/>
      <g class="sp-ticks">${ticks}</g>
    </g>
    <g class="sp-spin">
      <circle r="200" fill="none"/>
      <text class="sp-ring-text"><textPath href="#sp-ring" textLength="1150" lengthAdjust="spacing">ONE SET OF BALLOTS · FOUR FAIR WAYS TO COUNT · SOMETIMES FOUR WINNERS ·</textPath></text>
    </g>
    <circle r="172" class="sp-disc"/>
    <circle r="166" class="sp-line faint"/>
    <g class="sp-laurel">${sprig(158, 112)}${sprig(22, 68)}</g>
    <g class="sp-graph">${edges}${nodes}</g>
    ${ballot(-236, -168, -14, ["condorcet", "plurality", "irv", "borda"], 0)}
    ${ballot(250, -70, 11, ["borda", "irv", "plurality", "condorcet"], 1.2)}
    ${ballot(-232, 196, 9, ["irv", "condorcet", "borda", "plurality"], 2.1)}
    ${ballot(222, 200, -8, ["plurality", "borda", "condorcet", "irv"], 0.6)}
  </svg>`;
}

const SPLASH_CORNER = `<svg viewBox="0 0 90 90" aria-hidden="true" focusable="false">
  <path d="M8 86 V30 Q8 8 30 8 H86" class="c-line"/>
  <path d="M16 86 V40 Q16 16 40 16 H86" class="c-line thin"/>
  <path d="M50 34 C 49 39, 55 41, 58 37 C 62 32, 58 26, 50 26 C 36 26, 26 36, 26 50 C 26 58, 32 62, 37 58 C 41 55, 39 49, 34 50" class="c-curl"/>
  <circle cx="35" cy="35" r="2.4" class="c-gem"/>
  <path d="M8 8 m0 -5 l5 5 l-5 5 l-5 -5 z" class="c-gem"/>
</svg>`;

function renderSplash() {
  const dark = document.documentElement.dataset.theme === "dark";
  app.innerHTML = `
  <section class="splash" aria-labelledby="splash-title">
    <div class="splash-frame">
      ${["tl", "tr", "bl", "br"].map((c) => `<span class="sp-corner ${c}">${SPLASH_CORNER}</span>`).join("")}

      <div class="splash-text">
        <p class="splash-eyebrow"><span>MM0705 · Discrete Mathematics<span class="sp-sdg"> · SDG 16.7</span></span></p>
        <h1 id="splash-title" class="splash-title"><span>FairVote</span></h1>
        <svg class="splash-swash" viewBox="0 0 440 40" aria-hidden="true" focusable="false">
          <path pathLength="1" d="M6 26 C 70 6, 120 34, 190 22 S 300 4, 352 18 C 380 26, 396 30, 404 22 C 412 14, 402 6, 394 12 C 386 18, 398 30, 434 24"/>
        </svg>
        <p class="splash-lead">One set of ballots. Four fair ways to count them. And sometimes four different winners.</p>
        <ul class="splash-methods" aria-label="The four counting methods">
          <li style="--m:var(--m-plurality)">Plurality</li>
          <li style="--m:var(--m-borda)">Borda</li>
          <li style="--m:var(--m-irv)">Instant runoff</li>
          <li style="--m:var(--m-condorcet)">Condorcet</li>
        </ul>
        <p class="splash-sub">A ranked-choice election analyser. It counts every ballot four ways, then explains the disagreement with tournament graphs, counting and modular arithmetic.</p>
        <div class="splash-actions">
          <a class="btn btn-primary splash-enter" href="#/">Enter FairVote
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
          <a class="btn" href="#/about">How it works</a>
        </div>
        <p class="splash-hint">Press <kbd>Enter</kbd> to begin</p>
      </div>

      <figure class="splash-art">
        ${splashSeal()}
        <figcaption>4 candidates · 4! = 24 rankings · C(4,2) = 6 contests</figcaption>
      </figure>
      <button type="button" class="btn btn-icon btn-ghost theme-toggle splash-theme" id="splash-theme" aria-label="Dark mode" aria-pressed="${dark}">
        <svg class="i-moon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
        <svg class="i-sun" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button>
    </div>
  </section>`;

  const tb = document.getElementById("splash-theme");
  tb.onclick = () => {
    document.getElementById("theme-toggle").click();
    tb.setAttribute("aria-pressed", String(document.documentElement.dataset.theme === "dark"));
  };
}

// Enter (with nothing else focused) leaves the welcome page.
document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Enter" || location.hash !== "#/welcome") return;
  if (ev.target.closest?.("a, button, input, textarea, select")) return;
  ev.preventDefault();
  location.hash = "#/";
});
