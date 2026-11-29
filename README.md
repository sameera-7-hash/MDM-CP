# FairVote

**Ranked-Choice Election Analyzer Using Tournament Graphs and Combinatorics**

MM0705 Discrete Mathematics course project · Domain: discrete mathematics applied to e-governance · SDG 16 (target 16.7)

Voters rank every candidate. FairVote counts the same ballots four ways (plurality, Borda, instant runoff, Condorcet) plus a graph-based Copeland ranking, explains in plain English why the winners differ, measures how many ballots would have to change to alter each result, draws the majority tournament graph, and re-checks its own arithmetic with proven invariants. Real-world scenarios (club elections, hackathon judging, hiring, a cafeteria menu, a grant decision) show the maths deciding everyday problems.

## Run it

Requires Python 3.10 or newer. No internet is needed once the dependencies are installed: fonts and the QR library are served by the app itself.

```bash
cd fairvote
python -m venv .venv
# Windows (PowerShell):  .venv\Scripts\Activate.ps1
# macOS/Linux:           source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Open http://localhost:8000: it starts on a **welcome page**; press Enter (or **Enter FairVote**) for the elections home page. The API docs are at http://localhost:8000/docs. One command runs everything: the FastAPI server also serves the frontend.

If PowerShell refuses to run `Activate.ps1`, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or skip activation and use `.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000`.

Run the tests with `python -m pytest` (865 tests, about 15 seconds).

### Before the viva: the pre-viva check

Open **Pre-viva check** (link on the home page, or `#/check`). It shows this laptop's LAN address and a QR code, confirms the fonts and QR library are served locally, and counts the phones that have reached the server. Scan it with your own phone first.

- `--host 0.0.0.0` lets phones reach the server; `localhost` alone does not.
- If no phone connects within a minute, the page explains the fixes: allow Python through **Windows Firewall** on *Private* networks and set the Wi-Fi to *Private*; or, if campus Wi-Fi isolates devices, use your phone's hotspot.
- With the projector set to **Extend** (Windows + P), open the speaker window on the laptop screen so notes stay off the projector.

## Features

**Welcome page**: a calligraphic title (Great Vibes, self-hosted) and an engraved seal drawn in SVG: a four-candidate tournament with one arrow per pair (C(4,2) = 6) and a three-way cycle, a ring of 24 marks for the 4! rankings, and ballot slips drifting in. Follows the theme, respects reduced motion, and leads to the home page. Links to a ballot or results page (the QR codes) skip it.

**Results page as a story**, eight numbered steps: who won, why they disagree, how each method counted, the tournament graph, how fragile the result is, counting, proofs, and receipts.

- **Why the methods disagree** is written from the actual ballots by `backend/story.py`, e.g. *"Kabir has the most first choices (6 of 17) but loses every head-to-head contest."*
- **Copeland (graph) card**: out-degree minus in-degree in the majority tournament, a fifth method next to the four counting rules.
- **Interactive tournament graph**: hover, tap or Tab to a candidate to see its wins, losses and degrees; cycles keep a red halo; edge labels never overlap. **Show the path** highlights a Hamiltonian path (a consensus ranking) with the six-line induction proof and its run on this election.
- **Step-through instant runoff** with animated ballot transfers.
- **How fragile is this result?** The fewest ballots that must change before each winner changes. Plurality, Borda and Condorcet are exact formulas with proofs; instant runoff is an exhaustive search, shown as labelled bounds if the search budget runs out. A **what-if simulator** replays the cheapest change one ballot at a time (or lets you move ballots by hand) while all four winners update live. A **spoiler table** removes each candidate in turn and flags when a non-winner's removal changes the winner. The cost of breaking a Condorcet cycle is shown next to the cycle.
- **Counting insights**: pigeonhole bounds against the actual ballots, inclusion–exclusion, and derangements, each a formula card with this election's numbers.
- **A formula beside every result**, each with a one-line explanation and a *Here* line with the numbers plugged in. The **How it works** page has the full formula sheet by syllabus unit.
- **Receipts and audit log** (teaching demonstration, not production cryptography): ballot k gets receipt g^k mod p; Fermat's little theorem reduces huge exponents mod p − 1, with a square-and-multiply worked example; voters can paste a receipt to confirm their ballot is counted; a SHA-256 hash-chained, append-only log records every change to the ballot box.
- **Real-world scenarios** on the home page, each with the everyday problem it models.
- **Import and export**: upload ballots as CSV (`count,1st,2nd,…`); download ballots CSV, results CSV, results JSON, or a one-page printable report (print or save as PDF).
- **Live voting** (results refresh every 3 seconds, QR code), **presentation mode** (P), **story mode** (nine illustrated chapters for any election: the question, the ballots, one chapter per rule with its own chart, the tournament graph, the verdict, fragility and proof; arrow keys or the dots to move, N for notes, speaker window), and a **syllabus coverage** panel showing which units the sections on screen use.
- Light and dark themes, keyboard access everywhere, WCAG AA contrast, reduced-motion support; axe-core reports 0 violations.

### What the receipts are not

Receipts use a small public prime (p = 10007) and generator (g = 5), so anyone can compute every receipt. They show that a ballot was counted; they do not keep ballots secret and must not be used for a real election.

## Viva script (about 8 minutes)

Before starting: run the pre-viva check, press **P** for presentation mode, and open the bare address so the welcome page is on screen as the audience sits down.

1. **The problem (1 min).** Home page → **Real-world scenarios** → load *Student project fund (classic paradox)* → **Story mode**. Chapters 1–2: 19 students, 4 proposals, 4! = 24 possible rankings, only 4 used (the ballot piles).
2. **Four winners (1 min).** Chapters 3–6, one rule each with its chart and a one-sentence reason: Sports (plurality bars), Library (Borda points ladder), Shuttle (instant runoff rounds), Solar (the tournament graph; also Copeland). Chapter 7: four different answers from the same ballots.
3. **Fragility (1.5 min).** Chapter 8, then Esc to the results page, step 5: every winner here can be overturned by changing one ballot. Press **Try it** on plurality, then **Move 1 ballot**: the plurality chip flips. Point at the spoiler table: removing Solar (who wins nothing under plurality) changes the plurality winner.
4. **The graph (1.5 min).** Step 4: tap Solar (out-degree 3 = n − 1, the Condorcet winner) and Sports (in-degree 3, the Condorcet loser). **Show the path**: a Hamiltonian path exists in every tournament; read the induction proof.
5. **A paradox (1 min).** Load *Robotics club president*: Sana wins everything, yet Ananya → Rohit → Vikram → Ananya is a cycle, and the banner says one changed ballot breaks it.
6. **Live round and receipts (1.5 min).** Turn on **Live voting**, show the QR full screen; evaluators vote and see their receipt. Paste one receipt into **Check a receipt** (step 8) and explain g^k mod p, the primitive-root test, and Fermat reduction.
7. **Proof of correct counting (0.5 min).** Chapter 9 or step 7: nine invariants such as Σ out-degree = Σ in-degree = |E|, re-checked on every load; the counting cards (pigeonhole: ⌈V/n⌉ ≤ the most first choices).

## Syllabus map: features, units, tests

| Feature | Unit | Maths | Code | Tests |
| --- | --- | --- | --- | --- |
| Four counting methods, Borda total | 2 | sums, v·n(n−1)/2 | `voting.py` | `test_voting.py` |
| Proof of correct counting | 1 | invariants, double counting, handshake lemma | `voting.verify()` | `test_voting.py` |
| Why the methods disagree | 6 | in/out-degree, top-two counts | `story.py` | `test_story.py` |
| Tournament graph, cycles, Smith set | 6 | adjacency matrix, directed cycles | `voting.py` | `test_voting.py` |
| Copeland (graph) ranking | 6 | deg⁺ − deg⁻ = 2·Cop − (n − 1) | `graphs.copeland` | `test_graphs.py` |
| Hamiltonian consensus path + proof | 6, 1 | Rédei's theorem, induction | `graphs.insertion_trace` | `test_graphs.py` |
| Margins of victory | 1, 2 | lower-bound proofs + witnesses; search space C(n!+k−1, k) | `robustness.py` | `test_robustness.py` (brute force) |
| Cycle breaking | 6, 1 | min over edges of ⌈(d[a][b] − d[b][a])/2⌉ | `robustness.cycle_break` | `test_robustness.py` |
| Spoilers (IIA by example) | 6 | a Condorcet winner can never be spoiled | `robustness.spoilers` | `test_robustness.py` |
| Pigeonhole bounds | 3 | n! + 1 ⇒ repeat; ⌈V/n⌉, ⌈V/n!⌉ | `counting.py` | `test_counting.py` |
| Inclusion–exclusion | 3 | n! − 2(n−1)! + (n−2)! | `counting.py` | `test_counting.py` (enumeration) |
| Derangements | 3 | D_n = n! Σ (−1)^k / k! | `counting.py` | `test_counting.py` (enumeration) |
| Counting the possibilities | 2 | n!, C(n!+v−1, v), C(n,2), 2^C(n,2) | `voting.combinatorics` | `test_voting.py` |
| Ballot receipts, Fermat reduction | 5 | g^k mod p, primitive roots, FLT | `audit.py` | `test_audit.py` |
| Receipt period | 3 | pigeonhole: p − 1 receipts | `audit.py` | `test_audit.py` |
| Hash-chained audit log | 1 | tamper evidence (each hash covers the previous) | `audit.py`, `storage.py` | `test_audit.py` |
| Scenarios, CSV import/export | – | hand-checked winners | `scenarios.py`, `exports.py` | `test_scenarios.py` |
| Offline assets, phones connected | – | – | `devices.py`, `frontend/vendor/` | `test_offline.py` |

## Project layout

```
fairvote/
├── backend/
│   ├── voting.py      # the core discrete maths (unchanged pure functions)
│   ├── story.py       # plain-English "why the methods disagree"
│   ├── graphs.py      # Copeland (out - in), Hamiltonian path insertion trace
│   ├── robustness.py  # margins of victory, cycle breaking, spoilers
│   ├── counting.py    # pigeonhole, inclusion-exclusion, derangements
│   ├── audit.py       # receipts g^k mod p, Fermat, hash-chained log
│   ├── scenarios.py   # real-world scenarios
│   ├── exports.py     # CSV import/export
│   ├── devices.py     # phones-connected counter for the pre-viva check
│   ├── main.py        # FastAPI routes; also serves the frontend
│   ├── storage.py     # JSON-file storage, hashed voter IDs, audit log
│   └── demos.py       # the original three demos
├── frontend/
│   ├── index.html, style.css, app.js
│   ├── splash.js      # the welcome page
│   ├── check.js, report.js, fragility.js, audit.js, story-mode.js
│   └── vendor/        # self-hosted fonts (OFL, incl. Great Vibes) and QR library (MIT)
├── tests/
├── requirements.txt
├── requirements-dev.txt  # adds Playwright, used only for screenshots during development
└── data/              # created automatically; holds elections.json
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health`, `/api/network`, `/api/devices` | Health, LAN address, phones connected |
| GET / POST | `/api/elections` | List or create `{title, candidates[]}` |
| GET / DELETE | `/api/elections/{id}` | Fetch or delete |
| POST | `/api/elections/{id}/ballots` | Cast `{ranking[], voter_id?}`; returns `sequence` and `receipt` |
| POST | `/api/elections/{id}/ballots/bulk`, `/ballots/csv` | Add many ballots (JSON or CSV) |
| DELETE | `/api/elections/{id}/ballots` | Clear ballots (logged) |
| GET | `/api/elections/{id}/results` | Full analysis, `story`, `copeland`, `hamiltonian_steps`, `counting_insights` |
| GET | `/api/elections/{id}/robustness`, `/spoilers`, `/profile` | Margins, spoilers, anonymous ballot profile |
| POST | `/api/analyze` | Winners for a hypothetical profile (what-if simulator) |
| GET | `/api/elections/{id}/audit`, `/receipt/{code}` | Audit log and receipt check |
| GET | `/api/elections/{id}/export/ballots.csv`, `results.csv`, `results.json` | Downloads |
| GET / POST | `/api/scenarios`, `/api/scenarios/{id}/load` | Real-world scenarios |
| GET / POST | `/api/demos`, `/api/demos/{key}` | Original demos |

## Ideas for later upgrades

- Partial rankings (voters rank only their top few)
- More methods: Schulze, ranked pairs
- An exact instant-runoff margin for larger elections (integer programming)
- Admin login and closing an election
- SQLite instead of the JSON file
