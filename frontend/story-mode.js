/* Story mode (#/e/<id>/story): a six-slide guided walkthrough for the viva.
 *   ← → (or PageUp/PageDown, Space) move between slides, Home/End jump, Esc exits.
 *   N toggles speaker notes on this screen (for rehearsing).
 *   "Speaker window" opens #/e/<id>/speaker: notes only, kept in step through a
 *   BroadcastChannel, so with an extended display the notes stay on the laptop.
 */

let storyCleanup = null;
const storyChannel = "BroadcastChannel" in window ? new BroadcastChannel("fairvote-story") : null;

async function buildSlides(id) {
  const [r, rob] = await Promise.all([api(`/elections/${id}/results`), api(`/elections/${id}/robustness`).catch(() => ({}))]);
  const e = r.election, C = e.candidates, v = e.ballot_count, n = C.length;
  const prof = await api(`/elections/${id}/profile`);
  const fact = [...Array(n).keys()].reduce((a, i) => a * (i + 1), 1);
  const winnersOf = (k) => (r.summary[k].length ? r.summary[k].map(esc).join(" and ") : "no winner");
  const distinct = new Set(Object.values(r.summary).filter((w) => w.length === 1).map((w) => w[0])).size;
  const passed = r.verification.filter((c) => c.passed).length;
  const margin = (m) => (!m ? "—" : m.margin ?? (m.lower ? `${m.lower}–${m.upper}` : "—"));

  return [
    { title: "The problem", body: `
        <p class="slide-lead">${esc(e.description || "One group, one decision, several ways to count.")}</p>
        <div class="slide-chips">${C.map((c) => `<span class="chip big-chip">${esc(c)}</span>`).join("")}</div>
        <p class="slide-fact"><strong>${v}</strong> voters rank <strong>${n}</strong> options. There are <strong>${n}! = ${fact.toLocaleString()}</strong> possible rankings.</p>`,
      notes: `Introduce "${e.title}". ${v} people each rank all ${n} options. Ask the room: who should win? Point out that "most votes" is only one of several reasonable rules, and that n! = ${fact} different ballots are possible.` },
    { title: "The ballots", body: `
        <div class="slide-ballots">${prof.slice(0, 6).map((p) => `
          <div class="slide-ballot"><span class="count">${p.count}×</span><span>${p.ranking.map(esc).join(" › ")}</span>
            <span class="bar" style="--w:${(100 * p.count) / prof[0].count}%"></span></div>`).join("")}
          ${prof.length > 6 ? `<p class="muted">…and ${prof.length - 6} more ranking types</p>` : ""}</div>`,
      notes: `Only ${prof.length} of the ${fact} possible rankings were used. The most common, cast ${prof[0]?.count} times, is ${prof[0]?.ranking.join(" > ")}. Everything that follows is computed from exactly these ballots.` },
    { title: "Four rules, four answers?", body: `
        <div class="slide-winners">${METHODS.map((m) => `<div class="slide-win" style="--m:${m.color}"><span class="label">${m.name}</span><strong>${winnersOf(m.key)}</strong></div>`).join("")}
          <div class="slide-win" style="--m:var(--m-copeland)"><span class="label">Copeland (graph)</span><strong>${r.copeland.winners.map(esc).join(" and ")}</strong></div></div>
        <p class="slide-fact">${esc(r.story.headline)}</p>`,
      notes: `${distinct > 1 ? `${distinct} different winners from the same ballots.` : "Here every method agrees."} Plurality: ${r.summary.plurality.join(", ") || "none"}. Borda: ${r.summary.borda.join(", ") || "none"}. Instant runoff: ${r.summary.instant_runoff.join(", ") || "none"}. Condorcet: ${r.summary.condorcet.join(", ") || "none"}. Copeland is out-degree minus in-degree in the tournament graph.` },
    { title: "Why they disagree", body: `
        <ul class="slide-points">${r.story.points.map((p) => `<li style="--m:${METHOD_COLOR[p.method] || "var(--green)"}">${emphasise(p.text, C)}</li>`).join("")}</ul>`,
      notes: `Read one point per method. Link each to the maths: plurality only uses position 1; Borda is a weighted sum n − 1 − pos; instant runoff transfers ballots; Condorcet is about out-degree n − 1 in the tournament.` },
    { title: "How fragile is the result?", body: `
        <table class="slide-table"><thead><tr><th scope="col">Method</th><th scope="col">Winner</th><th scope="col" class="num">Ballots that must change</th></tr></thead>
          <tbody>${METHODS.map((m) => `<tr><th scope="row">${m.name}</th><td>${winnersOf(m.key)}</td><td class="num">${margin(rob[m.key])}</td></tr>`).join("")}</tbody></table>
        ${rob.cycle ? `<p class="slide-fact">Breaking the cycle ${rob.cycle.cycle.map(esc).join(" → ")} needs ${rob.cycle.margin} changed ballot${rob.cycle.margin === 1 ? "" : "s"}.</p>` : ""}`,
      notes: `Margins are exact for plurality, Borda and Condorcet: each has a lower-bound proof and a change that meets it, and tests compare them with brute force over all ways to change k ballots. Instant runoff is searched exhaustively up to a budget. Then open the what-if simulator and press "Move 1 ballot".` },
    { title: "Proof of correct counting", body: `
        <ul class="slide-checks">${r.verification.map((c) => `<li><span class="tick ${c.passed ? "pass" : "fail"}" aria-hidden="true">${c.passed ? "✓" : "✗"}</span>${esc(c.name)} <span class="muted">${esc(c.detail)}</span></li>`).join("")}</ul>
        <p class="slide-fact"><strong>${passed} of ${r.verification.length}</strong> invariants hold. Every ballot also has a receipt g<sup>k</sup> mod p.</p>`,
      notes: `Each line is a theorem about any valid set of ballots, re-checked on every load: e.g. Borda points sum to v·n(n−1)/2, and the handshake lemma Σ out-degree = Σ in-degree = |E|. If the code had a bug, one would fail. Close with the receipts: Fermat's little theorem and a hash-chained audit log.` },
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
      <section class="slide" id="slide" aria-live="polite"></section>
      <aside class="story-notes" id="story-notes-box" hidden aria-label="Speaker notes"></aside>
      <div class="story-nav">
        <button type="button" class="btn" id="story-prev" aria-label="Previous slide">←</button>
        <div class="story-dots" aria-hidden="true">${slides.map(() => "<span></span>").join("")}</div>
        <button type="button" class="btn btn-primary" id="story-next" aria-label="Next slide">→</button>
      </div>
    </div>`;

  const show = (k, from = "local") => {
    i = Math.max(0, Math.min(slides.length - 1, k));
    const s = slides[i];
    const el = document.getElementById("slide");
    el.innerHTML = `<div class="eyebrow">Step ${i + 1} of ${slides.length}</div><h1>${s.title}</h1>${s.body}`;
    el.classList.remove("slide-in"); void el.offsetWidth; el.classList.add("slide-in");
    document.getElementById("story-count").textContent = `${i + 1} / ${slides.length}`;
    document.getElementById("story-notes-box").innerHTML = `<strong>Notes</strong> ${esc(s.notes)}`;
    document.querySelectorAll(".story-dots span").forEach((d, j) => d.classList.toggle("on", j === i));
    document.getElementById("story-prev").disabled = i === 0;
    document.getElementById("story-next").disabled = i === slides.length - 1;
    if (from === "local") storyChannel?.postMessage({ id, i, title: s.title, notes: s.notes, total: slides.length });
  };
  const toggleNotes = () => {
    notes = !notes;
    document.getElementById("story-notes-box").hidden = !notes;
    document.getElementById("story-notes").setAttribute("aria-pressed", String(notes));
  };
  const onKey = (ev) => {
    if (ev.target.closest("input, textarea, select")) return;
    if (["ArrowRight", "PageDown", " "].includes(ev.key)) { ev.preventDefault(); show(i + 1); }
    else if (["ArrowLeft", "PageUp"].includes(ev.key)) { ev.preventDefault(); show(i - 1); }
    else if (ev.key === "Home") show(0);
    else if (ev.key === "End") show(slides.length - 1);
    else if (ev.key.toLowerCase() === "n" && !ev.ctrlKey && !ev.metaKey) toggleNotes();
    else if (ev.key === "Escape") location.hash = `#/e/${id}/results`;
  };
  const onMsg = (ev) => { if (ev.data?.id === id && ev.data.want === "sync") show(i); };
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
