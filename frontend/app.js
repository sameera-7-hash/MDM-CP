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
  // The bare address opens the welcome page; links to a ballot or results page go straight there.
  if (!route.ran && !location.hash) history.replaceState(null, "", "#/welcome");
  const hash = location.hash.slice(1) || "/";
  document.documentElement.classList.toggle("splash-on", hash === "/welcome");
  document.querySelectorAll(".nav a").forEach((a) => {
    const here = a.getAttribute("href") === `#${hash}`;
    a.classList.toggle("active", here);
    if (here) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  const m = hash.match(/^\/e\/([\w-]+)\/(vote|results|report|story|speaker)$/);
  if (!(m && (m[2] === "story" || m[2] === "speaker"))) storyCleanup?.();
  if (!(m && m[2] === "results" && m[1] === live.id)) stopLive();
  try {
    if (m && m[2] === "vote") await renderVote(m[1]);
    else if (m && m[2] === "report") await renderReport(m[1]);
    else if (m && m[2] === "story") await renderStory(m[1]);
    else if (m && m[2] === "speaker") renderSpeaker(m[1]);
    else if (m) await renderResults(m[1]);
    else if (hash === "/about") renderAbout();
    else if (hash === "/check") await renderCheck();
    else if (hash === "/welcome") renderSplash();
    else await renderHome();
  } catch (err) {
    app.innerHTML = `<div class="card empty"><h2>Couldn't load this page</h2><p>${esc(err.message)}</p><a class="btn" href="#/">Back to elections</a></div>`;
  }
  window.scrollTo(0, 0);
  updateSyllabusDock();
  // Name the page and move focus to it, so screen readers announce the new view.
  const h1 = app.querySelector("h1, h2");
  document.title = h1 && hash !== "/welcome" ? `${h1.textContent.trim()} · FairVote` : "FairVote";
  if (route.ran) app.focus({ preventScroll: true });
  app.classList.remove("enter");
  void app.offsetWidth; // restart the CSS animation
  app.classList.add("enter");
  route.ran = true;
}
window.addEventListener("hashchange", (ev) => {
  if (location.hash === "#app") { history.replaceState(null, "", ev.oldURL); app.focus(); return; }
  route();
});
window.addEventListener("DOMContentLoaded", route);

// ---------------------------------------------------------------------------
// Theme: light or dark. Follows the OS until the user picks one.
// ---------------------------------------------------------------------------

const root = document.documentElement;
const themeBtn = document.getElementById("theme-toggle");
const syncTheme = () => themeBtn.setAttribute("aria-pressed", String(root.dataset.theme === "dark"));
themeBtn.onclick = () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("fv-theme", root.dataset.theme); } catch {}
  syncTheme();
};
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (ev) => {
  let saved = null;
  try { saved = localStorage.getItem("fv-theme"); } catch {}
  if (!saved) { root.dataset.theme = ev.matches ? "dark" : "light"; syncTheme(); }
});
syncTheme();

// ---------------------------------------------------------------------------
// Syllabus tag tooltips: hover and focus are handled in CSS; taps toggle them,
// Escape or a tap elsewhere closes them. Tooltips open towards the roomier side.
// ---------------------------------------------------------------------------

const closeTips = (except) => document.querySelectorAll('.tag[aria-expanded="true"]').forEach((t) => t !== except && t.setAttribute("aria-expanded", "false"));
const placeTip = (tag) => tag.parentElement.classList.toggle("flip", tag.getBoundingClientRect().left > innerWidth / 2);
document.addEventListener("click", (ev) => {
  const tag = ev.target.closest(".tag");
  closeTips(tag);
  if (tag) {
    tag.parentElement.classList.remove("hush");
    placeTip(tag);
    tag.setAttribute("aria-expanded", String(tag.getAttribute("aria-expanded") !== "true"));
  }
});
document.addEventListener("pointerover", (ev) => { const t = ev.target.closest?.(".tag"); if (t) placeTip(t); });
document.addEventListener("focusin", (ev) => { if (ev.target.matches?.(".tag")) placeTip(ev.target); });
document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape") return;
  const open = document.querySelector('.tag[aria-expanded="true"]') || (document.activeElement?.matches(".tag") && document.activeElement);
  if (open) { closeTips(); open.parentElement.classList.add("hush"); }
});
document.addEventListener("focusout", (ev) => ev.target.closest?.(".tag-wrap")?.classList.remove("hush"));
document.addEventListener("pointerout", (ev) => ev.target.closest?.(".tag-wrap")?.classList.remove("hush"));

// ---------------------------------------------------------------------------
// Presentation mode: large type for a projector, admin panels hidden. Press P.
// ---------------------------------------------------------------------------

const presentBtn = document.getElementById("present-btn");
const syncPresent = () => presentBtn.setAttribute("aria-pressed", String(root.classList.contains("present")));
function togglePresent() {
  const on = root.classList.toggle("present");
  try { localStorage.setItem("fv-present", on ? "on" : "off"); } catch {}
  syncPresent();
  // The graph is laid out for its drawn size, so redraw the results page.
  const m = location.hash.match(/^#\/e\/([\w-]+)\/results$/);
  if (m) renderResults(m[1], { keep: true });
}
presentBtn.onclick = togglePresent;
document.addEventListener("keydown", (ev) => {
  if (ev.key.toLowerCase() !== "p" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.target.closest("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]")) return;
  togglePresent();
});
syncPresent();

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

async function renderHome() {
  const [elections, demos, scenarios] = await Promise.all([api("/elections"), api("/demos"), api("/scenarios")]);

  app.innerHTML = `
    <section class="hero">
      <div class="eyebrow">Ranked-choice election analyzer</div>
      <h1>Same ballots, <span class="hl">different winners.</span></h1>
      <p>Voters rank every candidate. FairVote counts the ballots four different ways, draws the head-to-head tournament graph, and checks its own arithmetic, so you can see exactly when and why "the winner" depends on the rules.</p>
    </section>

    <div class="grid grid-2">
      <form class="card" id="create-form" novalidate>
        <h2>New election</h2>
        <div class="field">
          <label for="title">Title</label>
          <input type="text" id="title" placeholder="Class representative, 2nd year CS" maxlength="120" />
        </div>
        <fieldset>
          <legend>Candidates <span class="muted small">(2 to 8)</span></legend>
          <div id="cand-list"></div>
        </fieldset>
        <button type="button" class="btn btn-ghost btn-sm" id="add-cand">+ Add candidate</button>
        <div class="error" id="create-error" role="alert"></div>
        <div class="actions"><button class="btn btn-primary" type="submit">Create election</button></div>
      </form>

      <div>
        <div class="section-head" style="margin-bottom:.75rem"><h2 style="margin:0">Try a demo</h2><a class="small" href="#/check">Pre-viva check →</a></div>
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

    <section class="section" aria-labelledby="scen-h">
      <div class="section-head"><h2 id="scen-h">Real-world scenarios</h2><span class="muted small">Ready-made elections that model everyday decisions</span></div>
      <div class="scenario-grid">
        ${scenarios.map((s, i) => `
          <article class="card scenario" style="--i:${i}">
            <h3>${esc(s.title)}</h3>
            <p class="scenario-models"><span>Models</span>${esc(s.models)}</p>
            <p class="muted small">${esc(s.lesson)}</p>
            <div class="scenario-foot">
              <span class="muted small">${s.voters} voters · ${s.candidates.length} options</span>
              <button class="btn btn-sm btn-primary" data-scenario="${esc(s.id)}" aria-label="Load ${esc(s.title)}">Load →</button>
            </div>
          </article>`).join("")}
      </div>
    </section>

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
    const k = list.children.length + 1;
    row.innerHTML = `<input type="text" class="cand" maxlength="40" placeholder="Candidate ${k}" aria-label="Candidate ${k}" value="${esc(value)}" />
      <button type="button" class="btn btn-icon btn-ghost" aria-label="Remove candidate ${k}">×</button>`;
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

  app.querySelectorAll("[data-scenario]").forEach((btn) => (btn.onclick = async () => {
    const e = await api(`/scenarios/${btn.dataset.scenario}/load`, { method: "POST" });
    location.hash = `#/e/${e.id}/results`;
  }));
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
        <h1 style="font-size:1.8rem" id="ballot-title">${esc(e.title)}</h1>
        <p class="muted small" id="ballot-help">Drag the candidates, or use the arrows, so your favourite is at the top. On a keyboard, Alt + ↑ / ↓ moves the focused candidate. Every candidate must be ranked. The starting order is shuffled for each voter.</p>
        <ol class="rank-list" id="ranks" aria-labelledby="ballot-title" aria-describedby="ballot-help"></ol>
        <p class="sr-only" id="rank-live" aria-live="assertive"></p>
        <div class="field">
          <label for="voter">Voter ID <span class="muted small">(optional, stops double voting; stored only as a hash)</span></label>
          <input type="text" id="voter" placeholder="22CS1042" maxlength="64" autocomplete="off" />
        </div>
        <div class="error" id="vote-error" role="alert"></div>
        <div class="actions">
          <button class="btn btn-primary" id="submit">Cast ballot</button>
          <a class="btn" href="#/e/${id}/results">See results</a>
        </div>
      </div>
      <p class="muted small" id="cast-count" style="text-align:center;margin-top:14px">${e.ballot_count} ballot${e.ballot_count === 1 ? "" : "s"} cast so far</p>
    </div>`;

  const ol = document.getElementById("ranks");
  const say = (msg) => (document.getElementById("rank-live").textContent = msg);

  const draw = () => {
    ol.innerHTML = order.map((c, i) => `
      <li class="rank-item" data-c="${esc(c)}">
        <span class="rank-num" aria-hidden="true">${i + 1}</span>
        <span class="rank-name">${esc(c)}<span class="sr-only">, rank ${i + 1} of ${order.length}</span></span>
        <span class="rank-btns">
          <button class="btn btn-icon btn-ghost" data-move="-1" data-i="${i}" aria-label="Move ${esc(c)} up" aria-keyshortcuts="Alt+ArrowUp" ${i === 0 ? "disabled" : ""}>↑</button>
          <button class="btn btn-icon btn-ghost" data-move="1" data-i="${i}" aria-label="Move ${esc(c)} down" aria-keyshortcuts="Alt+ArrowDown" ${i === order.length - 1 ? "disabled" : ""}>↓</button>
        </span>
        <span class="grip" aria-hidden="true" title="Drag to reorder"><svg viewBox="0 0 12 20" width="12" height="20"><g fill="currentColor"><circle cx="3" cy="4" r="1.6"/><circle cx="9" cy="4" r="1.6"/><circle cx="3" cy="10" r="1.6"/><circle cx="9" cy="10" r="1.6"/><circle cx="3" cy="16" r="1.6"/><circle cx="9" cy="16" r="1.6"/></g></svg></span>
      </li>`).join("");
  };

  // FLIP: remember where each row was, redraw, then slide rows from old to new spots.
  const reorder = (from, to, focusDir) => {
    const before = new Map([...ol.children].map((li) => [li.dataset.c, li.getBoundingClientRect().top]));
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    draw();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      [...ol.children].forEach((li) => {
        const dy = before.get(li.dataset.c) - li.getBoundingClientRect().top;
        if (!dy) return;
        li.style.transition = "none";
        li.style.transform = `translateY(${dy}px)`;
        requestAnimationFrame(() => requestAnimationFrame(() => { li.style.transition = ""; li.style.transform = ""; }));
      });
    }
    ol.children[to].classList.add("just-moved");
    setTimeout(() => ol.children[to]?.classList.remove("just-moved"), 600);
    say(`${moved} moved to rank ${to + 1} of ${order.length}.`);
    if (focusDir) {
      const btn = ol.children[to].querySelector(`[data-move="${focusDir}"]`);
      (btn.disabled ? ol.children[to].querySelector(`[data-move="${-focusDir}"]`) : btn).focus();
    }
  };

  ol.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-move]");
    if (!b) return;
    const i = +b.dataset.i, d = +b.dataset.move;
    reorder(i, i + d, d);
  });
  ol.addEventListener("keydown", (ev) => {
    if (!ev.altKey || (ev.key !== "ArrowUp" && ev.key !== "ArrowDown")) return;
    const li = ev.target.closest(".rank-item");
    if (!li) return;
    ev.preventDefault();
    const i = [...ol.children].indexOf(li), d = ev.key === "ArrowUp" ? -1 : 1;
    if (i + d >= 0 && i + d < order.length) reorder(i, i + d, d);
  });

  // Pointer dragging works for mouse, touch and pen. With a mouse the whole row
  // is a handle; on touch only the grip is, so the page can still be scrolled.
  let drag = null;
  ol.addEventListener("pointerdown", (ev) => {
    const li = ev.target.closest(".rank-item");
    if (!li || ev.button !== 0 || ev.target.closest("button")) return;
    if (ev.pointerType !== "mouse" && !ev.target.closest(".grip")) return;
    ev.preventDefault();
    const items = [...ol.children], from = items.indexOf(li);
    const mids = items.map((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; });
    const pitch = items.length > 1 ? mids[1] - mids[0] : 0;
    drag = { li, items, from, to: from, y0: ev.clientY, mids, pitch, id: ev.pointerId };
    li.setPointerCapture(ev.pointerId);
    li.classList.add("dragging");
    ol.classList.add("sorting");
  });
  ol.addEventListener("pointermove", (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const { li, items, from, mids, pitch } = drag;
    const dy = Math.max(mids[0] - mids[from], Math.min(mids.at(-1) - mids[from], ev.clientY - drag.y0));
    li.style.transform = `translateY(${dy}px)`;
    const centre = mids[from] + dy;
    let to = from;
    mids.forEach((m, i) => { if (i < from && centre <= m) to = Math.min(to, i); if (i > from && centre >= m) to = Math.max(to, i); });
    drag.to = to;
    items.forEach((el, i) => {
      if (el === li) return;
      const shift = from < to && i > from && i <= to ? -pitch : to < from && i >= to && i < from ? pitch : 0;
      el.style.transform = shift ? `translateY(${shift}px)` : "";
    });
  });
  const endDrag = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const { from, to } = drag;
    drag = null;
    ol.classList.remove("sorting");
    if (from !== to) reorder(from, to); // FLIP from the dragged positions to the final ones
    else draw();
  };
  ol.addEventListener("pointerup", endDrag);
  ol.addEventListener("pointercancel", endDrag);

  draw();

  document.getElementById("voter").oninput = () => (document.getElementById("vote-error").textContent = "");
  const submit = document.getElementById("submit");
  submit.onclick = async () => {
    const voter_id = document.getElementById("voter").value.trim() || null;
    submit.disabled = true;
    submit.textContent = "Casting…";
    try {
      const r = await api(`/elections/${id}/ballots`, { method: "POST", body: { ranking: order, voter_id } });
      document.querySelector(".ballot-paper").innerHTML = `
        <div class="stamped" role="status">
          <div class="stamp" tabindex="-1" id="stamp">Ballot counted</div>
          <h2 class="stamped-h">Thank you, your vote is in.</h2>
          <p class="muted small">Your ranking</p>
          <ol class="final-ranking">${order.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
          <p class="receipt-line">Your receipt: <strong class="mono" id="my-receipt">${r.receipt}</strong>
            <button type="button" class="btn btn-sm btn-ghost" id="copy-receipt">Copy</button></p>
          <p class="muted small">Ballot #${r.sequence}. Check it under <em>Receipts and audit log</em> on the results page. (A teaching demo: receipts are g<sup>k</sup> mod p, so they are not secret.)</p>
          <p class="muted small">${r.ballot_count} ballot${r.ballot_count === 1 ? "" : "s"} in total.</p>
          <div class="actions" style="justify-content:center">
            <button class="btn" id="again">Next voter</button>
            <a class="btn btn-primary" href="#/e/${id}/results">See results</a>
          </div>
        </div>`;
      document.getElementById("cast-count").textContent = `${r.ballot_count} ballot${r.ballot_count === 1 ? "" : "s"} cast so far`;
      document.getElementById("stamp").focus();
      document.getElementById("again").onclick = () => renderVote(id);
      document.getElementById("copy-receipt").onclick = async () => {
        try { await navigator.clipboard.writeText(String(r.receipt)); toast("Receipt copied"); }
        catch { toast("Couldn't copy. Write the number down instead.", true); }
      };
    } catch (err) {
      document.getElementById("vote-error").textContent = err.message;
      submit.disabled = false;
      submit.textContent = "Cast ballot";
    }
  };
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Formulas: every formula FairVote uses, with a one-line explanation. Shown
// beside the result it produces, and all together on the How it works page.
// ---------------------------------------------------------------------------

const FORMULAS = {
  plurality: { name: "Plurality score", unit: 2,
    eq: "P(<i>c</i>) = Σ<sub><i>b</i>∈<i>B</i></sub> [ <i>b</i><sub>1</sub> = <i>c</i> ]",
    why: "Each ballot b gives one point to its first choice b₁. The bracket is 1 when true and 0 otherwise; the largest P(c) wins." },
  borda: { name: "Borda score", unit: 2,
    eq: "B(<i>c</i>) = Σ<sub><i>b</i>∈<i>B</i></sub> ( <i>n</i> − 1 − pos<sub><i>b</i></sub>(<i>c</i>) )",
    why: "pos_b(c) is c's place on ballot b, counting from 0, so first place earns n − 1 points and last place earns 0." },
  bordaTotal: { name: "Borda total", unit: 2,
    eq: "Σ<sub><i>c</i></sub> B(<i>c</i>) = <i>v</i> · <i>n</i>(<i>n</i> − 1) / 2",
    why: "Every ballot hands out 0 + 1 + … + (n − 1) points, an arithmetic series." },
  topTwo: { name: "Top-two support", unit: 2,
    eq: "T<sub>2</sub>(<i>c</i>) = | { <i>b</i> ∈ <i>B</i> : pos<sub><i>b</i></sub>(<i>c</i>) ≤ 1 } |",
    why: "How many ballots put c first or second. It is why Borda can reward a candidate few people rank first." },
  majority: { name: "Majority threshold", unit: 2,
    eq: "<i>m</i> = ⌊ <i>v</i> / 2 ⌋ + 1",
    why: "Instant runoff stops as soon as one candidate holds at least m of the v ballots, which is more than half." },
  irvElim: { name: "Runoff elimination", unit: 2,
    eq: "<i>x</i><sub>out</sub> = argmin<sub><i>c</i></sub> count<sub><i>r</i></sub>(<i>c</i>)",
    why: "Otherwise the candidate with the fewest votes in round r is removed and each of their ballots moves to its next surviving choice. Ties for last go to the lowest Borda score." },
  pairwise: { name: "Pairwise matrix", unit: 6,
    eq: "<i>d</i>[<i>x</i>][<i>y</i>] = | { <i>b</i> ∈ <i>B</i> : <i>x</i> ≻<sub><i>b</i></sub> <i>y</i> } |",
    why: "The number of ballots that rank x above y: the weighted adjacency matrix of the preference digraph." },
  complement: { name: "Pair completeness", unit: 6,
    eq: "<i>d</i>[<i>x</i>][<i>y</i>] + <i>d</i>[<i>y</i>][<i>x</i>] = <i>v</i>",
    why: "Every voter ranks one of the two above the other, so opposite cells always add up to the number of ballots." },
  edge: { name: "Majority edge", unit: 6,
    eq: "<i>x</i> → <i>y</i> ⇔ <i>d</i>[<i>x</i>][<i>y</i>] &gt; <i>d</i>[<i>y</i>][<i>x</i>]",
    why: "Draw an edge from x to y when a majority prefers x. With no ties every pair gets exactly one edge, which makes a tournament." },
  degree: { name: "Out-degree and in-degree", unit: 6,
    eq: "deg<sup>+</sup>(<i>x</i>) = | { <i>y</i> : <i>x</i> → <i>y</i> } |,  deg<sup>−</sup>(<i>x</i>) = | { <i>y</i> : <i>y</i> → <i>x</i> } |",
    why: "Out-degree counts head-to-head wins; in-degree counts losses." },
  handshake: { name: "Handshake lemma for digraphs", unit: 6,
    eq: "Σ<sub><i>x</i></sub> deg<sup>+</sup>(<i>x</i>) = Σ<sub><i>x</i></sub> deg<sup>−</sup>(<i>x</i>) = |<i>E</i>|",
    why: "Each edge adds one to exactly one out-degree and one in-degree." },
  condorcet: { name: "Condorcet winner and loser", unit: 6,
    eq: "deg<sup>+</sup>(<i>c</i>) = <i>n</i> − 1   (loser: deg<sup>−</sup>(<i>c</i>) = <i>n</i> − 1)",
    why: "A Condorcet winner beats all n − 1 rivals head-to-head; a Condorcet loser loses to all of them." },
  cycle: { name: "Directed cycle", unit: 6,
    eq: "<i>x</i><sub>1</sub> → <i>x</i><sub>2</sub> → ⋯ → <i>x</i><sub><i>k</i></sub> → <i>x</i><sub>1</sub>",
    why: "The majority preference goes round in a circle, so it is not transitive (the Condorcet paradox)." },
  copelandDiff: { name: "Copeland ranking (graph-based)", unit: 6,
    eq: "Cop<sub>±</sub>(<i>x</i>) = deg<sup>+</sup>(<i>x</i>) − deg<sup>−</sup>(<i>x</i>)",
    why: "Head-to-head wins minus losses; a tied pair counts for neither. It equals 2·Cop(x) − (n − 1), so it ranks candidates exactly as the Copeland score below does." },
  copeland: { name: "Copeland score", unit: 6,
    eq: "Cop(<i>x</i>) = deg<sup>+</sup>(<i>x</i>) + ½ · ties(<i>x</i>)",
    why: "Wins plus half a point per tied pair. The Smith set is always a prefix of the Copeland ranking, so only prefixes need checking." },
  smith: { name: "Smith set", unit: 6,
    eq: "smallest <i>S</i> ≠ ∅ with ∀<i>s</i> ∈ <i>S</i>, ∀<i>t</i> ∉ <i>S</i> : <i>s</i> → <i>t</i>",
    why: "The smallest group of candidates in which every member beats everyone outside it." },
  hamiltonian: { name: "Hamiltonian path (Rédei)", unit: 6,
    eq: "<i>v</i><sub>1</sub> → <i>v</i><sub>2</sub> → ⋯ → <i>v</i><sub><i>n</i></sub>",
    why: "Every tournament has a path through all vertices. Insert each new vertex just before the first one it beats; that insertion is the induction proof." },
  factorial: { name: "Possible rankings", unit: 2,
    eq: "<i>n</i>! = <i>n</i> · (<i>n</i> − 1) ⋯ 2 · 1",
    why: "The number of ways to order n candidates (permutations)." },
  stars: { name: "Ballot profiles", unit: 2,
    eq: "C(<i>n</i>! + <i>v</i> − 1, <i>v</i>)",
    why: "Balls and bins (stars and bars): v identical voters dropped into n! ranking types." },
  pairs: { name: "Head-to-head contests", unit: 2,
    eq: "C(<i>n</i>, 2) = <i>n</i>(<i>n</i> − 1) / 2",
    why: "Unordered pairs of candidates: each pair meets once." },
  tournaments: { name: "Possible tournaments", unit: 2,
    eq: "2<sup>C(<i>n</i>, 2)</sup>",
    why: "Each of the C(n, 2) edges can point either way." },
  pigeonhole: { name: "Pigeonhole: repeated ballots", unit: 3,
    eq: "<i>V</i> &gt; <i>n</i>! ⇒ two ballots are identical;  some ranking is cast ≥ ⌈ <i>V</i> / <i>n</i>! ⌉ times",
    why: "n! rankings are the pigeonholes and the V ballots are the pigeons. More pigeons than holes forces a shared hole." },
  pigeonholeFirst: { name: "Pigeonhole: first choices", unit: 3,
    eq: "max<sub><i>c</i></sub> P(<i>c</i>) ≥ ⌈ <i>V</i> / <i>n</i> ⌉",
    why: "V first choices shared among n candidates: if every candidate had fewer than V/n, the total would be below V." },
  inclusionExclusion: { name: "Inclusion–exclusion", unit: 3,
    eq: "|¬A ∩ ¬B| = <i>n</i>! − |A| − |B| + |A ∩ B| = <i>n</i>! − 2(<i>n</i> − 1)! + (<i>n</i> − 2)!",
    why: "A = rankings with X first, B = rankings with Y last. Subtracting both removes the rankings with X first and Y last twice, so add them back once." },
  derangement: { name: "Derangements", unit: 3,
    eq: "D<sub><i>n</i></sub> = <i>n</i>! Σ<sub><i>k</i>=0</sub><sup><i>n</i></sup> (−1)<sup><i>k</i></sup> / <i>k</i>!  ≈ <i>n</i>! / e",
    why: "Rankings that put no candidate in the same place as a reference ranking: inclusion–exclusion over the n fixed points." },
  doubleCount: { name: "Double counting", unit: 1,
    eq: "Σ<sub><i>x</i>≠<i>y</i></sub> <i>d</i>[<i>x</i>][<i>y</i>] = <i>v</i> · C(<i>n</i>, 2)",
    why: "Counting pairwise preferences by matrix cells and by ballots must give the same total." },
};

// A formula box. `here` is HTML that is already escaped: the formula with this
// election's numbers plugged in.
function fx(key, here = "") {
  const f = FORMULAS[key];
  return `<div class="formula">
    <div class="f-eq math" role="math" aria-label="${esc(f.name)}">${f.eq}</div>
    <p class="f-why">${esc(f.why)}</p>
    ${here ? `<p class="f-here"><span>Here</span>${here}</p>` : ""}
  </div>`;
}

// Unit 3 cards for the counting step, with this election's numbers plugged in.
function insightCards(ins) {
  if (!ins) return "";
  const ph = ins.pigeonhole, ie = ins.inclusion_exclusion, de = ins.derangements;
  const series = [...Array(de.n + 1).keys()].map((kk) => (kk === 0 ? "1" : `${kk % 2 ? "−" : "+"} 1/${kk}!`)).join(" ");
  const ballots = (x) => `${x} of ${ph.voters} cast ballot${ph.voters === 1 ? "" : "s"}`;
  return `
    <h3 class="sub-h">What the counting guarantees about these ballots</h3>
    <div class="formulas two" style="--m:var(--m-borda)">
      ${fx("pigeonhole", `n! = ${ph.rankings} rankings, V = ${ph.voters}: ${ph.repeat_forced ? `${ph.voters} &gt; ${ph.rankings}, so a repeat is forced` : `${ph.voters} ≤ ${ph.rankings}, so no repeat is forced`}; bound ⌈${ph.voters} / ${ph.rankings}⌉ = ${ph.ranking_bound}, actual maximum ${ph.ranking_max} (${ph.ranking_max_example.map(esc).join(" › ")})`)}
      ${fx("pigeonholeFirst", `⌈${ph.voters} / ${ph.n}⌉ = ${ph.first_bound} ≤ actual maximum ${ph.first_max} (${ph.first_max_candidates.map(esc).join(", ")})`)}
      ${fx("inclusionExclusion", `X = ${esc(ie.x)} (Borda first), Y = ${esc(ie.y)} (Borda last): ${ie.total} − ${ie.x_first} − ${ie.y_last} + ${ie.both} = ${ie.count} of ${ie.total} rankings; ${ballots(ie.cast)} qualify`)}
      ${fx("derangement", `reference = Borda order ${de.reference.map(esc).join(" › ")}: D<sub>${de.n}</sub> = ${de.total}(${series}) = ${de.d_n} of ${de.total} rankings (${(100 * de.fraction).toFixed(1)}%); ${ballots(de.cast)} disagree in every position (${de.expected_if_random.toFixed(1)} expected if ballots were random)`)}
    </div>`;
}

// Animated entrances. Sections fade in as they scroll into view; bars, graph
// edges, checks and counters run their own animation when their section appears.
// Live refreshes pass instant = true so nothing replays every 3 seconds.
function reveal(scope, instant) {
  const steps = scope.querySelectorAll(".step");
  if (instant || matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
    steps.forEach((s) => s.classList.add("in"));
    return;
  }
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    en.target.classList.add("in");
    countUp(en.target);
    io.unobserve(en.target);
  }), { rootMargin: "0px 0px -6% 0px", threshold: 0.05 });
  steps.forEach((s) => { s.classList.add("will-reveal"); io.observe(s); });
}

// Count whole numbers up from zero.
function countUp(scope) {
  scope.querySelectorAll("[data-count]").forEach((el) => {
    const target = +el.dataset.count, t0 = performance.now(), dur = 900;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur), eased = 1 - (1 - p) ** 3;
      el.textContent = Math.round(target * eased).toLocaleString();
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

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
    .map(([c, v], i) => `
      <div class="bar-row ${winners.includes(c) ? "win" : ""}" style="--i:${i}">
        <span class="name">${esc(c)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${(v / max) * 100}%"></div></div>
        <span class="val">${v}</span>
      </div>`).join("")}</div>`;
}

// Overlap area of two {x, y, w, h} boxes.
const overlap = (a, b) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

const short = (s, n = 14) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// Width the graph column will have, from the layout in style.css. The SVG is
// drawn at this size so that one SVG unit is one screen pixel and text stays legible.
// In presentation mode the drawing is laid out smaller than its column and
// scaled up, which enlarges every label and vertex by the same factor.
const graphWidth = () => {
  const present = root.classList.contains("present");
  const w = Math.min(app.clientWidth, present ? 1600 : 1080);
  const col = w < 760 ? w - 66 : present ? ((w - 106) * 1.6) / 2.6 : ((w - 106) * 1.2) / 2.2;
  return present && w >= 760 ? col / 1.6 : col; // a phone graph already fills the screen
};

// Put each margin label at the first point along its own edge that is clear of
// everything in `taken`. Shorter edges have fewer free spots, so they choose first.
// With `hub`, every edge touches that vertex, so labels prefer the far half where
// the edges have spread apart. As a last resort a label is nudged sideways.
// Returns Map(edge -> {x, y, text}) and whether any label still had to overlap.
function placeLabels(edges, seg, taken, hub = null) {
  const T = hub ? [0.62, 0.7, 0.55, 0.78, 0.48, 0.85, 0.42, 0.35, 0.9]
    : [0.5, 0.4, 0.6, 0.32, 0.68, 0.25, 0.75, 0.45, 0.55, 0.36, 0.64, 0.2, 0.8];
  const placed = new Map();
  let crowded = false;
  edges.map((e) => ({ e, s: seg(e.from, e.to) })).sort((a, b) => a.s.len - b.s.len).forEach(({ e, s }) => {
    const text = `${e.for}–${e.against}`, w = text.length * 7.4 + 8, h = 16;
    const nx = -(s.y2 - s.y1) / s.len, ny = (s.x2 - s.x1) / s.len; // unit normal
    let best = null;
    search: for (const off of [0, 11, -11, 20, -20]) {
      for (const g of T) {
        const f = hub && e.to === hub ? 1 - g : g;
        const x = s.x1 + (s.x2 - s.x1) * f + nx * off, y = s.y1 + (s.y2 - s.y1) * f + ny * off;
        const box = { x: x - w / 2 - 4, y: y - h / 2 - 2, w: w + 8, h: h + 4 }; // keep a small gap
        const hit = taken.reduce((sum, o) => sum + overlap(box, o), 0);
        if (!best || hit < best.hit) best = { x, y, box, hit };
        if (!hit) break search;
      }
      if (!hub) break; // with every label showing, keep labels on their own edge
    }
    taken.push(best.box);
    crowded ||= best.hit > 0;
    placed.set(e, { x: best.x, y: best.y, text });
  });
  return { placed, crowded };
}

function graphSVG(candidates, t, width) {
  const hamPos = t.hamiltonian_path ? Object.fromEntries(t.hamiltonian_path.map((c, i) => [c, i])) : null;
  const n = candidates.length, W = Math.max(300, Math.round(width));
  // On narrow screens names sit above or below their vertex instead of beside it,
  // which leaves far more width for the circle itself.
  const narrow = W < 480, r = narrow ? 19 : 24;
  const nameW = (c) => short(c).length * 8.2, widest = Math.max(...candidates.map(nameW));
  const R = Math.max(2.4 * r, Math.min(230, narrow ? W / 2 - Math.max(r, widest / 2) - 6 : W / 2 - r - 16 - widest));
  const cx = W / 2, angle = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const lowest = Math.max(...candidates.map((_, i) => Math.sin(angle(i))));
  const cy = R + r + 34, H = Math.round(cy + R * lowest + r + 36);
  const pos = {};
  candidates.forEach((c, i) => {
    const a = angle(i);
    pos[c] = { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a), a };
  });
  const cycleEdges = new Set();
  t.cycles.forEach((cyc) => { for (let i = 0; i < cyc.length - 1; i++) cycleEdges.add(`${cyc[i]}→${cyc[i + 1]}`); });
  const smith = new Set(t.smith_set.length < n ? t.smith_set : []);

  // Vertices and their names are obstacles that edge labels must avoid.
  const obstacles = [];
  const nodes = candidates.map((c) => {
    const p = pos[c], name = short(c), w = nameW(c);
    let lx = cx + (R + r + 10) * Math.cos(p.a), ly = cy + (R + r + 10) * Math.sin(p.a) + 5 + 6 * Math.sin(p.a);
    let anchor = Math.abs(Math.cos(p.a)) < 0.3 ? "middle" : Math.cos(p.a) > 0 ? "start" : "end";
    if (narrow) {
      anchor = "middle";
      lx = Math.min(W - w / 2 - 2, Math.max(w / 2 + 2, p.x));
      ly = Math.sin(p.a) > 0.05 ? p.y + r + 17 : p.y - r - 8;
    }
    const x0 = anchor === "middle" ? lx - w / 2 : anchor === "start" ? lx : lx - w;
    obstacles.push({ x: p.x - r - 3, y: p.y - r - 3, w: 2 * r + 6, h: 2 * r + 6 }, { x: x0, y: ly - 14, w, h: 18 });
    const cls = c === t.condorcet_winner ? "cw" : smith.has(c) ? "smith" : "";
    const order = hamPos ? hamPos[c] + 1 : null;
    return `<g class="node ${cls}" style="--k:${candidates.indexOf(c)}" data-c="${esc(c)}" tabindex="0" role="button" aria-pressed="false"
        aria-label="${esc(c)}: wins ${t.out_degree[c]}, loses ${t.in_degree[c]}. Show wins and losses.">
      <circle cx="${p.x}" cy="${p.y}" r="${r}"/>
      <text x="${p.x}" y="${p.y + 5}" text-anchor="middle" aria-hidden="true">${t.out_degree[c]}</text>
      <text class="name" x="${lx}" y="${ly}" text-anchor="${anchor}" aria-hidden="true">${esc(name)}</text>
      ${order ? `<g class="ham-badge" aria-hidden="true"><circle cx="${p.x + r * 0.8}" cy="${p.y - r * 0.8}" r="9"/><text x="${p.x + r * 0.8}" y="${p.y - r * 0.8 + 4}" text-anchor="middle">${order}</text></g>` : ""}</g>`;
  }).join("");

  const seg = (a, b, gap = 6) => {
    const p = pos[a], q = pos[b];
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    return { x1: p.x + ux * r, y1: p.y + uy * r, x2: q.x - ux * (r + gap), y2: q.y - uy * (r + gap), len };
  };
  const label = (e, l) => `<text class="margin ${cycleEdges.has(`${e.from}→${e.to}`) ? "cycle" : ""}" data-from="${esc(e.from)}" data-to="${esc(e.to)}" x="${l.x}" y="${l.y + 4}" text-anchor="middle">${l.text}</text>`;

  // First try to fit every label at once. If that is impossible at this width,
  // lay out each vertex's own labels separately and show only the selected one's.
  const all = placeLabels(t.edges, seg, [...obstacles]);
  let labels;
  if (!all.crowded) {
    labels = t.edges.map((e) => label(e, all.placed.get(e))).join("");
  } else {
    labels = candidates.map((c) => {
      const mine = t.edges.filter((e) => e.from === c || e.to === c);
      const { placed } = placeLabels(mine, seg, [...obstacles], c);
      return `<g class="vlabels" data-c="${esc(c)}">${mine.map((e) => label(e, placed.get(e))).join("")}</g>`;
    }).join("");
  }

  let edges = "", k = 0;
  t.edges.forEach((e) => {
    const s = seg(e.from, e.to), cyc = cycleEdges.has(`${e.from}→${e.to}`);
    const d = `x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}"`;
    const ham = hamPos && hamPos[e.to] === hamPos[e.from] + 1;
    edges += `<g class="edge-g ${cyc ? "cycle" : ""} ${ham ? "ham" : ""}" data-from="${esc(e.from)}" data-to="${esc(e.to)}" style="--len:${Math.hypot(s.x2 - s.x1, s.y2 - s.y1).toFixed(1)};--k:${k++}">${cyc ? `<line class="halo" ${d}/>` : ""}<line class="edge" ${d}/></g>`;
  });
  t.ties.forEach(([a, b]) => {
    const s = seg(a, b, 0);
    edges += `<g class="edge-g tie" data-from="${esc(a)}" data-to="${esc(b)}"><line class="edge" x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}"/></g>`;
  });

  const marker = (id, color) => `<marker id="${id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${color}"/></marker>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="${all.crowded ? "crowded" : ""}" role="group" aria-label="Majority tournament graph. Select a candidate to highlight its wins and losses.">
    <defs>${marker("arr", "var(--ink-3)")}${marker("arr-c", "var(--stamp)")}${marker("arr-w", "var(--green)")}${marker("arr-l", "var(--indigo)")}${marker("arr-h", "var(--m-copeland)")}</defs>
    <rect class="bg" width="${W}" height="${H}" fill="transparent"/>${edges}${labels}${nodes}</svg>`;
}

// Hover, focus or tap a vertex to light up its out-edges (wins) and in-edges
// (losses). A tap or Enter pins the selection; Escape or tapping empty space clears it.
let graphPin = null;
function bindGraph(box, candidates, t) {
  const svg = box.querySelector("svg"), info = box.querySelector(".graph-info");
  const margin = Object.fromEntries(t.edges.map((e) => [`${e.from}→${e.to}`, `${e.for}–${e.against}`]));
  const tiedWith = (c) => t.ties.filter((p) => p.includes(c)).map((p) => (p[0] === c ? p[1] : p[0]));
  const list = (xs, key) => (xs.length ? xs.map((x) => `${esc(x)} <span class="mono">${margin[key(x)]}</span>`).join(", ") : "nobody");

  const show = (c) => {
    svg.classList.toggle("focusing", !!c);
    svg.querySelectorAll(".node").forEach((g) => {
      g.classList.toggle("active", g.dataset.c === c);
      g.setAttribute("aria-pressed", String(g.dataset.c === graphPin));
    });
    svg.querySelectorAll(".vlabels").forEach((g) => g.classList.toggle("show", g.dataset.c === c));
    svg.querySelectorAll("[data-from]").forEach((el) => {
      const tie = el.classList.contains("tie");
      el.classList.toggle("out", !tie && el.dataset.from === c);
      el.classList.toggle("in", !tie && el.dataset.to === c);
      el.classList.toggle("touch", tie && (el.dataset.from === c || el.dataset.to === c));
    });
    if (!c) {
      info.innerHTML = `<span class="muted">Hover over, tap or tab to a candidate to see who they beat and who beats them.${
        svg.classList.contains("crowded") ? " Vote margins appear for the selected candidate." : ""}</span>`;
      return;
    }
    const wins = t.edges.filter((e) => e.from === c).map((e) => e.to);
    const losses = t.edges.filter((e) => e.to === c).map((e) => e.from);
    const ties = tiedWith(c);
    info.innerHTML = `
      <div class="gi-head"><strong>${esc(c)}</strong>
        <span class="deg out">out-degree ${t.out_degree[c]}</span><span class="deg in">in-degree ${t.in_degree[c]}</span></div>
      <div><span class="gi-k win">Beats</span> ${list(wins, (x) => `${c}→${x}`)}</div>
      <div><span class="gi-k lose">Loses to</span> ${list(losses, (x) => `${x}→${c}`)}</div>
      ${ties.length ? `<div><span class="gi-k">Ties with</span> ${ties.map(esc).join(", ")}</div>` : ""}`;
  };

  svg.querySelectorAll(".node").forEach((g) => {
    const c = g.dataset.c;
    const toggle = () => { graphPin = graphPin === c ? null : c; show(graphPin || c); };
    g.addEventListener("pointerenter", () => show(c));
    g.addEventListener("pointerleave", () => show(graphPin));
    g.addEventListener("focus", () => show(c));
    g.addEventListener("blur", () => show(graphPin));
    g.addEventListener("click", toggle);
    g.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(); }
      if (ev.key === "Escape") { graphPin = null; show(null); g.blur(); }
    });
  });
  svg.querySelector(".bg").addEventListener("click", () => { graphPin = null; show(null); });
  if (graphPin && !candidates.includes(graphPin)) graphPin = null;
  show(graphPin);
}

// Wrap each candidate name in <strong> inside already-escaped story text.
function emphasise(text, candidates) {
  const names = candidates.map(esc).sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return esc(text).replace(new RegExp(`(?<![\\w&])(${names.join("|")})(?![\\w;])`, "g"), "<strong>$1</strong>");
}

const METHOD_COLOR = Object.fromEntries(METHODS.map((m) => [m.key, m.color]));
const METHOD_NAME = Object.fromEntries(METHODS.map((m) => [m.key, m.name]));

// One numbered step of the results story.
// Syllabus units (MM0705) and the one-line concept each section relies on.
const UNITS = {
  1: "Unit 1: Proof of correctness",
  2: "Unit 2: Counting",
  3: "Unit 3: Pigeonhole, inclusion–exclusion",
  5: "Unit 5: Modular arithmetic",
  6: "Unit 6: Graph theory",
};

// A small tag whose tooltip opens on hover, keyboard focus or tap.
let tipCount = 0;
function syllabusTag(unit, tip) {
  const tid = `tip-${++tipCount}`;
  return `<span class="tag-wrap"><button type="button" class="tag" data-unit="${unit}" aria-describedby="${tid}" aria-expanded="false">${UNITS[unit]}</button><span class="tip" role="tooltip" id="${tid}">${tip}</span></span>`;
}

// One numbered step of the results story. `tags` is a list of [unit, tooltip].
function step(id, n, title, body, { sub = "", tags = [], after = "" } = {}) {
  return `<section class="section step" id="${id}" aria-labelledby="${id}-h">
    <div class="section-head">
      <h2 id="${id}-h"><span class="step-num" aria-hidden="true">${n}</span>${title}</h2>
      ${tags.length ? `<div class="tags">${tags.map(([u, tip]) => syllabusTag(u, tip)).join("")}</div>` : ""}
    </div>
    ${sub ? `<p class="muted step-sub">${sub}</p>` : ""}${body}${after}
  </section>`;
}

// ---------------------------------------------------------------------------
// Instant runoff, one round at a time
// ---------------------------------------------------------------------------

// Remembered per election so a live refresh doesn't jump back to round 1.
const irvStep = {};

function irvStepper(r, C) {
  const rounds = r.instant_runoff.rounds;
  if (!rounds.length) return `<p class="muted">No rounds yet.</p>`;
  const order = [...C].sort((a, b) => rounds[0].counts[b] - rounds[0].counts[a]);
  const v = r.election.ballot_count, maj = rounds[0].majority_needed;
  return `
    <div class="irv" id="irv" style="--maj:${(maj / v) * 100}%">
      <div class="irv-head">
        <div class="irv-round" aria-hidden="true"></div>
        <div class="row">
          <button type="button" class="btn btn-sm" data-irv="-1">← Previous</button>
          <button type="button" class="btn btn-sm btn-primary" data-irv="1">Next round →</button>
        </div>
      </div>
      <div class="irv-scale" aria-hidden="true"><span>0</span><span class="maj-label">majority: ${maj}</span><span>${v}</span></div>
      <div class="irv-bars">${order.map((c) => `
        <div class="irv-row" data-c="${esc(c)}">
          <span class="name">${esc(c)}</span>
          <div class="track"><div class="base"></div><div class="gain"></div></div>
          <span class="val"><span class="n"></span><span class="plus"></span></span>
        </div>`).join("")}
      </div>
      <p class="irv-say" aria-live="polite"></p>
      <details class="irv-table" id="irv-details"><summary>All rounds as a table</summary>${irvTableHTML(r, C)}</details>
    </div>`;
}

function irvTableHTML(r, C) {
  const rounds = r.instant_runoff.rounds;
  return `
    <div class="table-wrap"><table>
      <thead><tr><th scope="col">Candidate</th>${rounds.map((_, i) => `<th scope="col" class="num">Round ${i + 1}</th>`).join("")}</tr></thead>
      <tbody>${C.map((c) => `<tr><th scope="row">${esc(c)}</th>${rounds.map((rd) => {
        if (!(c in rd.counts)) return `<td class="num lose">—</td>`;
        const cls = rd.eliminated === c ? "elim" : r.instant_runoff.winners.includes(c) && rd === rounds.at(-1) ? "win" : "";
        return `<td class="num ${cls}">${rd.counts[c]}</td>`;
      }).join("")}</tr>`).join("")}</tbody>
    </table></div>
    <p class="muted small note">Majority needed: ${rounds[0].majority_needed}. Struck-through numbers were eliminated that round${rounds.some((x) => x.tie_break) ? "; a tie for last place was broken by lowest Borda score" : ""}.</p>`;
}

function bindIRV(id, r) {
  const box = document.getElementById("irv");
  if (!box) return;
  const rounds = r.instant_runoff.rounds, winners = r.instant_runoff.winners, v = r.election.ballot_count;
  const N = rounds.length;
  const pct = (x) => `${(x / v) * 100}%`;
  const ballots = (n) => `${n} ballot${n === 1 ? "" : "s"}`;

  const say = (k) => {
    const rd = rounds[k], total = Object.values(rd.counts).reduce((a, b) => a + b, 0);
    let s;
    if (k === 0) {
      s = `Every ballot counts for its first choice. A majority means at least ${rd.majority_needed} of ${total}.`;
    } else {
      const gone = rounds[k - 1].eliminated, prev = rounds[k - 1].counts;
      const moves = Object.keys(rd.counts).filter((c) => rd.counts[c] > prev[c])
        .map((c) => `+${rd.counts[c] - prev[c]} to <strong>${esc(c)}</strong>`);
      s = `<strong>${esc(gone)}</strong>'s ${ballots(prev[gone])} move to each voter's next choice still in the race: ${moves.join(", ")}.`;
    }
    if (rd.eliminated) {
      s += ` Nobody has a majority, so <strong>${esc(rd.eliminated)}</strong>, with the fewest votes (${rd.counts[rd.eliminated]}), is eliminated${rd.tie_break ? " (a tie for last place, broken by lowest Borda score)" : ""}.`;
    } else if (winners.length === 1) {
      const w = winners[0];
      s += ` <strong>${esc(w)}</strong> has ${rd.counts[w]} of ${total}, a majority. <strong>${esc(w)}</strong> wins.`;
    } else {
      s += ` Everyone left is tied, so instant runoff ends in a tie between ${winners.map((w) => `<strong>${esc(w)}</strong>`).join(" and ")}.`;
    }
    return s;
  };

  const show = (k) => {
    irvStep[id] = k;
    const rd = rounds[k], prev = k ? rounds[k - 1].counts : null;
    box.querySelector(".irv-round").innerHTML = `<strong>Round ${k + 1}</strong> of ${N}`;
    box.querySelectorAll(".irv-row").forEach((row) => {
      const c = row.dataset.c, inRace = c in rd.counts;
      const now = inRace ? rd.counts[c] : 0, gain = inRace && prev ? now - prev[c] : 0;
      row.querySelector(".base").style.width = pct(now - gain);
      row.querySelector(".gain").style.width = pct(gain);
      row.querySelector(".n").textContent = inRace ? now : "out";
      row.querySelector(".plus").textContent = gain ? `+${gain}` : "";
      row.classList.toggle("out", !inRace);
      row.classList.toggle("elim", rd.eliminated === c);
      row.classList.toggle("win", !rd.eliminated && winners.includes(c));
    });
    box.querySelector(".irv-say").innerHTML = `<span class="sr-only">Round ${k + 1} of ${N}. </span>${say(k)}`;
    box.querySelector('[data-irv="-1"]').disabled = k === 0;
    box.querySelector('[data-irv="1"]').disabled = k === N - 1;
  };

  const go = (d) => {
    const k = Math.max(0, Math.min(N - 1, (irvStep[id] ?? 0) + d));
    if (k === irvStep[id]) return;
    show(k);
    // A disabled button drops keyboard focus, so hand it to the other one.
    if (document.activeElement?.disabled) box.querySelector(`[data-irv="${k === 0 ? 1 : -1}"]`).focus();
  };
  box.querySelectorAll("[data-irv]").forEach((b) => (b.onclick = () => go(+b.dataset.irv)));
  box.addEventListener("keydown", (ev) => {
    if (ev.target.closest("details")) return;
    if (ev.key === "ArrowRight") { ev.preventDefault(); go(1); }
    if (ev.key === "ArrowLeft") { ev.preventDefault(); go(-1); }
  });
  show(Math.min(irvStep[id] ?? 0, N - 1));
}

// ---------------------------------------------------------------------------
// Live voting: QR code for the ballot page, results refresh every 3 seconds
// ---------------------------------------------------------------------------

// Served by this app (frontend/vendor), so the QR code works without internet.
const QR_SRC = "vendor/qrcode-generator-1.4.4.min.js";
const QR_SRI = "sha384-mZT2gIty7ZDdOGkxfP6joZcYdMW1Jvj9dRlfpTmaJAKKXTqzygtB22k7FLe+KZC1";
const LIVE_EVERY = 3000;
const live = { id: null, timer: null, count: null, checked: null, failed: false };

// Only fetched when a QR code is first needed, so voters' phones never load it.
// The integrity hash still guards against the vendored file being altered.
let qrLib;
const loadQR = () => (qrLib ??= new Promise((resolve, reject) => {
  const s = document.createElement("script");
  Object.assign(s, { src: QR_SRC, integrity: QR_SRI });
  s.onload = () => resolve(window.qrcode);
  s.onerror = () => { qrLib = null; reject(new Error("QR library unavailable")); };
  document.head.appendChild(s);
}));

// Draw the QR modules as one SVG path. Always dark on white, even in dark mode,
// because phone cameras read that most reliably.
function qrSVG(qrcode, text, label) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), q = 4;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + q},${y + q}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" role="img" aria-label="${esc(label)}" shape-rendering="crispEdges">
    <rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
}

// A phone cannot open "localhost", so swap in this computer's LAN address.
let lanInfo;
async function votingURL(id) {
  const local = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(location.hostname);
  if (!local) return { url: `${location.origin}/#/e/${id}/vote`, reachable: true };
  lanInfo ??= await api("/network").catch(() => ({ addresses: [], port: location.port }));
  const ip = lanInfo.addresses[0];
  if (!ip) return { url: `${location.origin}/#/e/${id}/vote`, reachable: false };
  const origin = `${location.protocol}//${ip}${lanInfo.port && lanInfo.port !== 80 ? `:${lanInfo.port}` : ""}`;
  // If the server only listens on 127.0.0.1, the LAN address refuses connections.
  const reachable = await fetch(`${origin}/api/health`, { mode: "no-cors", cache: "no-store" }).then(() => true, () => false);
  return { url: `${origin}/#/e/${id}/vote`, reachable };
}

function livePanelHTML() {
  return `
    <section class="card live-panel" id="live-panel" aria-label="Live voting">
      <div class="qr-box" id="qr-box"><div class="qr-placeholder" aria-hidden="true"></div></div>
      <div class="live-text">
        <div class="eyebrow"><span class="pulse" aria-hidden="true"></span> Live voting</div>
        <h2>Scan to vote</h2>
        <p class="live-url mono" id="live-url">Finding this computer's address…</p>
        <p class="live-warn" id="live-warn" hidden></p>
        <p class="muted small" id="live-status">Results refresh every 3 seconds.</p>
        <div class="actions">
          <button type="button" class="btn btn-primary" id="qr-big">Show QR full screen</button>
          <button type="button" class="btn" id="copy-live">Copy link</button>
        </div>
      </div>
    </section>
    <dialog class="qr-dialog" id="qr-dialog" aria-label="Voting QR code">
      <div class="qr-dialog-body">
        <div id="qr-dialog-code"></div>
        <p class="live-url mono" id="qr-dialog-url"></p>
        <form method="dialog"><button class="btn btn-primary" autofocus>Close and show results</button></form>
      </div>
    </dialog>`;
}

// Worked out once per election, so live refreshes redraw the QR code instantly.
const voteLinks = {};

async function bindLivePanel(id) {
  const panel = document.getElementById("live-panel");
  if (!panel) return;
  const { url, reachable } = await (voteLinks[id] ??= votingURL(id));
  if (!panel.isConnected) return;
  document.getElementById("live-url").textContent = url;
  document.getElementById("qr-dialog-url").textContent = url;
  const warn = document.getElementById("live-warn");
  if (!reachable) {
    warn.hidden = false;
    warn.innerHTML = `Phones can't reach this server yet. Restart it with <code>--host 0.0.0.0</code> and allow Python through the firewall.`;
  }
  document.getElementById("copy-live").onclick = async () => {
    try { await navigator.clipboard.writeText(url); toast("Link copied"); }
    catch { toast("Couldn't copy. Select the link and copy it manually.", true); }
  };
  const dialog = document.getElementById("qr-dialog");
  document.getElementById("qr-big").onclick = () => dialog.showModal();
  try {
    const qrcode = await loadQR();
    document.getElementById("qr-box").innerHTML = qrSVG(qrcode, url, `QR code for ${url}`);
    document.getElementById("qr-dialog-code").innerHTML = qrSVG(qrcode, url, `QR code for ${url}`);
  } catch {
    document.getElementById("qr-box").innerHTML = `<p class="small muted qr-fail">QR code unavailable offline. Share the link instead.</p>`;
    document.getElementById("qr-dialog-code").innerHTML = "";
  }
  liveStatus();
}

function liveStatus() {
  const el = document.getElementById("live-status");
  if (!el || !live.id) return;
  el.textContent = live.failed ? "Can't reach the server. Retrying every 3 seconds…"
    : `${live.count} ballot${live.count === 1 ? "" : "s"} · checked ${new Date(live.checked).toLocaleTimeString()} · refreshes every 3 seconds`;
}

async function pollLive() {
  const id = live.id;
  try {
    const e = await api(`/elections/${id}`);
    if (live.id !== id) return;
    live.failed = false;
    live.checked = Date.now();
    if (e.ballot_count !== live.count) {
      const added = e.ballot_count - live.count;
      live.count = e.ballot_count;
      await renderResults(id, { keep: true });
      if (added > 0) toast(`${added} new ballot${added === 1 ? "" : "s"}`);
    }
  } catch {
    live.failed = true;
  }
  liveStatus();
}

function startLive(id, count) {
  stopLive();
  Object.assign(live, { id, count, checked: Date.now(), failed: false });
  live.timer = setInterval(pollLive, LIVE_EVERY);
}

function stopLive() {
  clearInterval(live.timer);
  Object.assign(live, { id: null, timer: null });
}

// With { keep: true } (live refresh) the page is redrawn without losing the
// viewer's place: scroll position, open panels, focus and unsent bulk input.
async function renderResults(id, { keep = false } = {}) {
  const r = await api(`/elections/${id}/results`);
  // Anchor on the first section still on screen: text above it may change length.
  const anchor = keep && [...app.querySelectorAll(".step, .admin")].find((s) => s.getBoundingClientRect().bottom > 0);
  const saved = keep && {
    y: scrollY,
    anchor: anchor?.id,
    anchorTop: anchor?.getBoundingClientRect().top,
    open: [...app.querySelectorAll("details[id]")].filter((d) => d.open).map((d) => d.id),
    focus: document.activeElement?.id,
    bulk: document.getElementById("bulk")?.value,
    // Async panels: keep their last contents so nothing below them jumps while they reload.
    boxes: Object.fromEntries(["fragility-box", "audit-box"].map((b) => [b, document.getElementById(b)?.innerHTML]).filter(([, h]) => h)),
  };
  const e = r.election, C = e.candidates, t = r.tournament, k = r.combinatorics, v = e.ballot_count;

  const tone = !v ? "info" : r.methods_agree ? "ok" : "warn";
  const banner = `<div class="banner ${tone}"><div><strong>${esc(r.story.headline)}</strong>${
    !v ? "Cast some ballots or paste a batch below to see the analysis."
    : r.methods_agree ? "This electorate has a clear consensus winner."
    : "Nothing about the ballots changed, only the rule used to count them."}</div></div>`;

  const methodCards = METHODS.map((m, i) => {
    const w = r.summary[m.key];
    const how = m.key === "condorcet" ? r.condorcet_note : w.length > 1 ? "Tie between these candidates." : m.how;
    return `<div class="card method-card" style="--m:${m.color};--i:${i}">
      <div class="label">${m.name}</div>
      <div class="winner ${w.length ? "" : "none"}">${w.length ? listNames(w) : "No winner"}</div>
      <p>${esc(how)}</p></div>`;
  }).join("");

  const cp = r.copeland;
  const copelandCard = v ? `<div class="card method-card graph-method" style="--m:var(--m-copeland);--i:4">
      <div class="label">Copeland (graph)</div>
      <div class="winner">${listNames(cp.winners)}</div>
      <p>Wins minus losses in the tournament: ${cp.ranking.map((c) => `${esc(c)} ${cp.scores[c] > 0 ? "+" : cp.scores[c] < 0 ? "−" : ""}${Math.abs(cp.scores[c])}`).join(" › ")}</p></div>` : "";

  const story = r.story.points.length ? `
    <ul class="story">${r.story.points.map((p, i) => `
      <li style="--m:${METHOD_COLOR[p.method] || "var(--green)"};--i:${i}">
        <span class="label">${p.method === "agree" ? "All methods" : METHOD_NAME[p.method]}</span>
        <p>${emphasise(p.text, C)}</p>
      </li>`).join("")}
    </ul>` : "";

  const matrix = `
    <div class="table-wrap"><table>
      <thead><tr><th scope="col">Prefers ↓ over →</th>${C.map((c) => `<th scope="col" class="num">${esc(c)}</th>`).join("")}<th scope="col" class="num">Wins</th></tr></thead>
      <tbody>${C.map((a) => `<tr><th scope="row">${esc(a)}</th>${C.map((b) => {
        if (a === b) return `<td class="self"><span class="sr-only">—</span></td>`;
        const x = r.pairwise[a][b], y = r.pairwise[b][a];
        return `<td class="num ${x > y ? "win" : x < y ? "lose" : ""}">${x}</td>`;
      }).join("")}<td class="num">${t.out_degree[a]}</td></tr>`).join("")}</tbody>
    </table></div>
    <p class="muted small note">Cell (row, column) = voters ranking the row candidate above the column candidate. This is the weighted adjacency matrix of the preference digraph; green cells are majority wins.</p>`;

  const graphFacts = `
    <div class="facts">
      <div class="fact"><span class="k">Condorcet winner (out-degree n−1)</span><span class="v">${esc(t.condorcet_winner || "none")}</span></div>
      <div class="fact"><span class="k">Condorcet loser (in-degree n−1)</span><span class="v">${esc(t.condorcet_loser || "none")}</span></div>
      <div class="fact"><span class="k">Directed cycles found</span><span class="v">${t.cycles.length}</span></div>
      <div class="fact"><span class="k">Smith set</span><span class="v">${t.smith_set.map(esc).join(", ")}</span></div>
      <div class="fact"><span class="k">Tied pairs</span><span class="v">${t.ties.length}</span></div>
    </div>
    ${t.cycles.length ? `<div class="banner warn"><div><strong>Condorcet paradox</strong>${t.cycles.slice(0, 3).map((c) => c.map(esc).join(" → ")).join("<br>")}${t.cycles.length > 3 ? `<br>…and ${t.cycles.length - 3} more` : ""}<span class="cycle-break-note" id="cycle-break-note"></span></div></div>` : ""}
    <h3 class="sub-h">Hamiltonian path</h3>
    ${t.hamiltonian_path ? `<div class="path">${t.hamiltonian_path.map((c) => `<span>${esc(c)}</span>`).join('<span class="arrow" aria-label="beats">→</span>')}</div>
      <p class="muted small note">A consensus ranking read off the graph: each candidate beats the next one head-to-head. Rédei's theorem guarantees one exists in every tournament.</p>
      <button type="button" class="btn btn-sm" id="show-path" aria-pressed="false">Show the path on the graph</button>
      <details class="proof" id="ham-proof">
        <summary>Why such a path always exists (proof by induction)</summary>
        <ol class="proof-lines">
          <li><strong>Base.</strong> One vertex on its own is a Hamiltonian path.</li>
          <li><strong>Hypothesis.</strong> Suppose p<sub>1</sub> → ⋯ → p<sub>k</sub> visits the first k vertices; add a new vertex v.</li>
          <li>If v → p<sub>1</sub>, put v at the front. If p<sub>k</sub> → v, put v at the end.</li>
          <li>Otherwise p<sub>1</sub> → v and v → p<sub>k</sub>, so walking along the path there is a first i with v → p<sub>i+1</sub>; then p<sub>i</sub> → v.</li>
          <li>Insert v between p<sub>i</sub> and p<sub>i+1</sub>: every edge on the path still points forward.</li>
          <li>By induction all n vertices lie on one directed path, so every tournament has a Hamiltonian path. ∎</li>
        </ol>
        ${r.hamiltonian_steps ? `<p class="small"><strong>Run on this election</strong> (vertices added in list order):</p>
        <ol class="trace small">${r.hamiltonian_steps.map((s) => `<li>${
          s.case === "base" ? `Start with <strong>${esc(s.vertex)}</strong>.`
          : s.case === "front" ? `<strong>${esc(s.vertex)}</strong> beats ${esc(s.beats)} → front.`
          : s.case === "back" ? `${esc(s.beaten_by)} beats <strong>${esc(s.vertex)}</strong> → end.`
          : `${esc(s.beaten_by)} beats <strong>${esc(s.vertex)}</strong>, which beats ${esc(s.beats)} → between them.`
        } <span class="mono muted">${s.path.map(esc).join(" → ")}</span></li>`).join("")}</ol>` : ""}
      </details>`
      : `<p class="muted small">Needs a complete tournament with no tied pairs.</p>`}`;

  // "Here" lines: each formula with this election's numbers plugged in.
  const nc = C.length, sorted = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]);
  const ps = sorted(r.plurality.scores), bs = sorted(r.borda.scores);
  const rounds = r.instant_runoff.rounds, maj = rounds[0]?.majority_needed;
  const e0 = t.edges[0], E = t.edges.length;
  const focus = t.condorcet_winner || ps[0]?.[0] || C[0];
  const cop = Object.entries(t.copeland).sort((a, b) => b[1] - a[1]);
  const here = {
    plurality: `P(${esc(ps[0]?.[0] ?? "")}) = ${ps[0]?.[1] ?? 0};  Σ P = ${ps.map((x) => x[1]).join(" + ")} = ${v} = v`,
    borda: `n = ${nc}, so places earn ${[...Array(nc).keys()].reverse().join(", ")} points;  B(${esc(bs[0]?.[0] ?? "")}) = ${bs[0]?.[1] ?? 0}`,
    bordaTotal: `${bs.map((x) => x[1]).join(" + ")} = ${v} · ${nc} · ${nc - 1} / 2 = ${(v * nc * (nc - 1)) / 2}`,
    majority: `m = ⌊${v} / 2⌋ + 1 = ${maj}`,
    irvElim: rounds.filter((x) => x.eliminated).map((x, i) => `round ${i + 1}: ${esc(x.eliminated)} (${x.counts[x.eliminated]})`).join(";  ") || "nobody: a majority in round 1",
    pairwise: e0 ? `d[${esc(e0.from)}][${esc(e0.to)}] = ${e0.for}` : "",
    complement: e0 ? `${e0.for} + ${e0.against} = ${v} = v` : "",
    edge: e0 ? `${e0.for} &gt; ${e0.against}, so ${esc(e0.from)} → ${esc(e0.to)}` : "every pair is tied",
    degree: `deg⁺(${esc(focus)}) = ${t.out_degree[focus]},  deg⁻(${esc(focus)}) = ${t.in_degree[focus]}`,
    handshake: `${Object.values(t.out_degree).reduce((a, b) => a + b, 0)} = ${Object.values(t.in_degree).reduce((a, b) => a + b, 0)} = ${E}`,
    condorcet: t.condorcet_winner ? `deg⁺(${esc(t.condorcet_winner)}) = ${nc - 1} = n − 1` : `no vertex has deg⁺ = ${nc - 1}`,
    cycle: t.cycles.length ? t.cycles[0].map(esc).join(" → ") : "none: the majority relation is transitive here",
    copeland: cop.map(([c, s]) => `${esc(c)} ${s}`).join(", "),
    copelandDiff: r.copeland ? r.copeland.ranking.map((c) => `${esc(c)} ${t.out_degree[c]} − ${t.in_degree[c]} = ${String(r.copeland.scores[c]).replace("-", "−")}`).join(";  ") : "",
    smith: `S = { ${t.smith_set.map(esc).join(", ")} }`,
    hamiltonian: t.hamiltonian_path ? t.hamiltonian_path.map(esc).join(" → ") : "needs a tournament with no tied pairs",
  };

  const counted = `
    <div class="grid grid-2">
      <div class="card" style="--m:var(--m-plurality)"><h3>Plurality</h3>${fx("plurality", here.plurality)}${bars(r.plurality.scores, r.plurality.winners, "var(--m-plurality)")}</div>
      <div class="card" style="--m:var(--m-borda)"><h3>Borda count</h3>${fx("borda", here.borda)}${bars(r.borda.scores, r.borda.winners, "var(--m-borda)")}${fx("bordaTotal", here.bordaTotal)}</div>
    </div>
    <div class="card irv-card" style="--m:var(--m-irv)"><h3>Instant runoff, round by round</h3>
      <div class="formulas two">${fx("majority", here.majority)}${fx("irvElim", here.irvElim)}</div>
      ${irvStepper(r, C)}</div>`;

  const graph = `
    <div class="card graph-wrap">
      <div class="graph" id="graph-box">${graphSVG(C, t, graphWidth())}
        <div class="graph-info" aria-live="polite"></div>
        <div class="legend"><span>majority edge (for–against)</span><span class="l-win">win (out-edge)</span><span class="l-loss">loss (in-edge)</span><span class="l-cycle">on a directed cycle</span><span class="l-tie">tied pair</span><span class="l-cw">Condorcet winner</span></div>
        <p class="muted small note">The number inside each vertex is its out-degree: how many head-to-head contests it wins.</p>
      </div>
      <div>${graphFacts}</div>
      <div class="graph-formulas">
        <h3 class="sub-h">Formulas used in this graph</h3>
        <div class="formulas two" style="--m:var(--indigo)">
          ${fx("edge", here.edge)}${fx("degree", here.degree)}${fx("handshake", here.handshake)}${fx("condorcet", here.condorcet)}
          ${fx("cycle", here.cycle)}${fx("copelandDiff", here.copelandDiff)}${fx("copeland", here.copeland)}${fx("smith", here.smith)}${fx("hamiltonian", here.hamiltonian)}
        </div>
      </div>
    </div>
    <div class="card" style="--m:var(--indigo)"><h3>Pairwise preference matrix</h3>
      <div class="formulas two">${fx("pairwise", here.pairwise)}${fx("complement", here.complement)}</div>
      ${matrix}</div>`;

  const stat = (label, value, key, plug, count = true) => `
    <div class="stat"><div class="k">${label}</div>
      <div class="v"${count && Number.isSafeInteger(value) ? ` data-count="${value}"` : ""}>${typeof value === "number" ? value.toLocaleString() : esc(value)}</div>
      <div class="f math">${FORMULAS[key].eq}${plug ? ` = ${plug}` : ""}</div>
      <div class="e">${esc(FORMULAS[key].why)}</div></div>`;
  const counting = `
    <div class="stat-grid">
      ${stat("Possible rankings", k.possible_rankings, "factorial", `${nc}!`)}
      ${stat("Possible election outcomes", k.ballot_profiles, "stars", `C(${k.possible_rankings.toLocaleString()} + ${v} − 1, ${v})`, false)}
      ${stat("Head-to-head contests", k.pairwise_contests, "pairs", `${nc} · ${nc - 1} / 2`)}
      ${stat("Possible tournaments", k.possible_tournaments, "tournaments", `2<sup>${k.pairwise_contests}</sup>`)}
      ${stat("Pairwise preferences counted", v * k.pairwise_contests, "doubleCount", `${v} × ${k.pairwise_contests}`)}
    </div>
    ${insightCards(r.counting_insights)}
    <p class="muted small note">Only ${k.distinct_rankings_used} of the ${k.possible_rankings.toLocaleString()} possible rankings were actually used. "Possible election outcomes" counts distinct anonymous ballot profiles: ${v} identical voters (balls) dropped into ${k.possible_rankings.toLocaleString()} ranking types (bins). The exact number has ${k.ballot_profiles_digits} digit${k.ballot_profiles_digits === 1 ? "" : "s"}.</p>`;

  const proofs = `
    <div class="card"><ul class="checks">${r.verification.map((c, i) => `
      <li style="--i:${i}"><span class="tick ${c.passed ? "pass" : "fail"}" aria-hidden="true">${c.passed ? "✓" : "✗"}</span>
        <div><strong>${esc(c.name)}</strong> <span class="sr-only">${c.passed ? "passed" : "failed"}</span><div class="stmt">${esc(c.statement)}</div><div class="detail">${esc(c.detail)}</div></div></li>`).join("")}
    </ul></div>`;

  const admin = `
    <section class="section grid grid-2 admin" id="admin" aria-label="Election admin">
      <details class="card" id="bulk-panel">
        <summary>Add ballots in bulk</summary>
        <p class="muted small">One line per ranking, with an optional count. Example:<br><code>4: ${C.map(esc).join(" &gt; ")}</code></p>
        <label for="bulk" class="sr-only">Rankings, one per line</label>
        <textarea id="bulk" placeholder="${C.map(esc).join(" > ")}"></textarea>
        <div class="error" id="bulk-error" role="alert"></div>
        <div class="actions"><button class="btn btn-primary" id="bulk-add">Add ballots</button></div>
        <h3 class="sub-h">Import a CSV file</h3>
        <p class="muted small">One ranking per row: a count, then every candidate in order. A header row is optional.<br><code>count,1st,2nd,…</code></p>
        <label class="btn btn-sm file-btn"><input type="file" id="csv-file" accept=".csv,text/csv,text/plain" class="sr-only" />Choose CSV file…</label>
        <div class="error" id="csv-error" role="alert"></div>
      </details>
      <details class="card" id="manage-panel">
        <summary>Manage election</summary>
        <p class="muted small">Share the voting page: <code>${esc(location.origin)}/#/e/${id}/vote</code></p>
        <div class="actions">
          <button class="btn" id="copy-link">Copy voting link</button>
          <button class="btn btn-danger" id="reset">Clear all ballots</button>
        </div>
        <h3 class="sub-h">Export</h3>
        <div class="actions export-links">
          <a class="btn btn-sm" href="/api/elections/${id}/export/ballots.csv" download>Ballots CSV</a>
          <a class="btn btn-sm" href="/api/elections/${id}/export/results.csv" download>Results CSV</a>
          <a class="btn btn-sm" href="/api/elections/${id}/export/results.json" download>Results JSON</a>
          <a class="btn btn-sm btn-primary" href="#/e/${id}/report">Printable report</a>
        </div>
      </details>
    </section>`;

  let n = 0;
  app.innerHTML = `
    <a href="#/" class="back muted small">← All elections</a>
    <div class="section-head results-head">
      <div><div class="eyebrow">Results · ${v} ballot${v === 1 ? "" : "s"} · ${C.length} candidates</div><h1>${esc(e.title)}</h1>
      ${e.description ? `<p class="muted">${esc(e.description)}</p>` : ""}</div>
      <div class="row toolbar">
        <button type="button" class="btn live-btn" id="live-btn" aria-pressed="${live.id === id}"><span class="dot" aria-hidden="true"></span>Live voting</button>
        ${v ? `<a class="btn" href="#/e/${id}/story">Story mode</a>` : ""}
        <a class="btn" href="#/e/${id}/vote">Cast a ballot</a>
        <button type="button" class="btn btn-ghost" id="refresh">Refresh</button>
      </div>
    </div>
    ${live.id === id ? livePanelHTML() : ""}
    ${banner}

    ${step("winners", ++n, "Who won under each method?", `<div class="grid grid-5">${methodCards}${copelandCard}</div>`, { tags: [
      [2, "Four different rules for counting the same multiset of rankings: first-place tallies, weighted position sums, repeated recounts and pairwise comparisons."]] })}

    ${v ? `
    ${step("why", ++n, r.methods_agree ? "Why do the methods agree?" : "Why do the methods disagree?", story,
      { sub: "Generated from these ballots: every number below comes from the tables further down.", after: `<div class="formulas two" style="--m:var(--indigo)">${fx("condorcet", here.condorcet)}${fx("topTwo")}</div>`, tags: [
        [6, "“Loses every head-to-head contest” means in-degree n − 1 in the tournament graph; a Condorcet winner has out-degree n − 1."]] })}

    ${step("counted", ++n, "How each method counted", counted, { tags: [
      [2, "Borda is a weighted sum over positions: each ballot hands out 0 + 1 + … + (n − 1) = n(n − 1)/2 points in total."]] })}

    ${step("graph", ++n, "Head-to-head: the tournament graph", graph, {
      sub: "Edge a → b means a majority of voters prefer a to b. The pairwise matrix below is its weighted adjacency matrix.",
      tags: [[6, "A tournament is a complete directed graph: out-degree counts wins, a directed cycle is a Condorcet paradox, and Rédei's theorem guarantees a Hamiltonian path."]] })}
    ` : ""}

    ${v ? step("fragile", ++n, "How fragile is this result?", fragilityHTML(), {
      sub: "How many ballots would have to change before each method picks someone else, and what happens if a losing candidate drops out.",
      tags: [[1, "Each margin is a small proved lemma (a lower bound plus a change that meets it), checked against brute force over every way to change k ballots."],
             [2, "The instant-runoff search counts its own work: replacing k ballots means choosing k removals and a multiset of k new rankings, C(n! + k − 1, k)."]] }) : ""}

    ${step("counting", ++n, "Counting the possibilities", counting, { tags: [
      [3, "Pigeonhole guarantees repeats and a popular candidate; inclusion–exclusion and derangements count rankings that avoid given positions."],
      [2, "Permutations (n!), balls into bins (C(n! + v − 1, v)), pairs (C(n, 2)) and the 2^C(n, 2) ways to orient every edge of Kₙ."]] })}

    ${step("proofs", ++n, "Proof of correct counting", proofs,
      { sub: "Each invariant below is a theorem about any valid set of ballots. If the tally code had a bug, at least one would fail.", tags: [
        [1, "Invariants that hold for every valid input, such as Σ out-degree = Σ in-degree = |E|, are re-checked on every page load: a run-time proof that the tally is correct."]] })}

    ${v ? step("audit", ++n, "Receipts and audit log", auditHTML(), {
      sub: "Every ballot gets a receipt computed with modular arithmetic, and every change to the ballot box is written to a hash-chained log.",
      tags: [[5, "Receipts are powers of a primitive root mod a prime; Fermat's little theorem reduces huge exponents mod p − 1."],
             [3, "Only p − 1 different receipts exist, so the pigeonhole principle forces a repeat after p − 1 ballots."]] }) : ""}

    ${admin}`;

  reveal(app, keep);
  loadFragility(id, r);
  loadAudit(id);
  if (v) bindGraph(document.getElementById("graph-box"), C, t);
  const pathBtn = document.getElementById("show-path");
  if (pathBtn) pathBtn.onclick = () => {
    const on = document.querySelector("#graph-box svg").classList.toggle("show-path");
    pathBtn.setAttribute("aria-pressed", String(on));
    pathBtn.textContent = on ? "Hide the path" : "Show the path on the graph";
  };
  bindIRV(id, r);
  document.getElementById("refresh").onclick = () => renderResults(id, { keep: true });
  document.getElementById("live-btn").onclick = () => {
    if (live.id === id) stopLive(); else startLive(id, v);
    renderResults(id, { keep: true });
  };
  bindLivePanel(id);

  if (saved) {
    Object.entries(saved.boxes).forEach(([b, html]) => { const el = document.getElementById(b); if (el) el.innerHTML = html; });
    saved.open.forEach((d) => document.getElementById(d)?.setAttribute("open", ""));
    if (saved.bulk) document.getElementById("bulk").value = saved.bulk;
    if (saved.focus) document.getElementById(saved.focus)?.focus({ preventScroll: true });
    const a = saved.anchor && document.getElementById(saved.anchor);
    scrollTo(0, a ? scrollY + a.getBoundingClientRect().top - saved.anchorTop : saved.y);
  }
  bindCsvImport(id, C);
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

      <h2 id="formula-sheet">5. Formula sheet</h2>
      <p class="muted">Every formula FairVote uses, grouped by syllabus unit. On a results page each one also appears next to the result it produces, with that election's numbers plugged in.</p>
      ${[2, 6, 1].map((u) => `
        <h3 class="sheet-h"><span class="unit-chip" data-unit="${u}">${UNITS[u]}</span></h3>
        <div class="formulas sheet">${Object.entries(FORMULAS).filter(([, f]) => f.unit === u).map(([key, f]) => `
          <div class="sheet-item"><div class="sheet-name">${esc(f.name)}</div>${fx(key)}</div>`).join("")}
        </div>`).join("")}

      <div class="actions"><a class="btn btn-primary" href="#/">Try a demo</a></div>
    </article>`;
}
