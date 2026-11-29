# FairVote

**A ranked-choice election analyser built on tournament graphs, combinatorics and modular arithmetic**

*MM0705 Discrete Mathematics · course project · Domain: discrete mathematics applied to e-governance · UN SDG 16, target 16.7 (responsive, inclusive, participatory and representative decision-making)*

![FairVote welcome page](docs/screenshots/welcome.jpg)

Voters rank every option. FairVote counts the **same ballots four different ways** (plurality, Borda count, instant runoff and Condorcet), adds a fifth ranking read straight off a graph (Copeland), and shows that the choice of counting rule can decide the result. It then explains *why* the rules disagree, measures how many ballots would have to change to overturn each result, and re-checks its own arithmetic against proven theorems every time a page loads.

Every formula on screen is shown with this election's own numbers plugged in, and every formula in the code is checked by tests against brute-force computation on small inputs.

---

## Contents

1. [The problem](#1-the-problem)
2. [A worked example: one set of ballots, four winners](#2-a-worked-example-one-set-of-ballots-four-winners)
3. [Key terms](#3-key-terms)
4. [The discrete mathematics, unit by unit](#4-the-discrete-mathematics-unit-by-unit)
5. [What the app does](#5-what-the-app-does)
6. [Getting started](#6-getting-started)
7. [How correctness is checked](#7-how-correctness-is-checked)
8. [Presenting it: an 8-minute viva script](#8-presenting-it-an-8-minute-viva-script)
9. [Project structure and API](#9-project-structure-and-api)
10. [Limitations and honest notes](#10-limitations-and-honest-notes)
11. [Ideas for later](#11-ideas-for-later)
12. [Author and credits](#12-author-and-credits)

---

## 1. The problem

Groups make collective decisions constantly: a club electing a president, judges awarding a hackathon prize, a panel ranking job candidates, a hostel choosing a breakfast menu, a committee allocating a grant. With more than two options, "the one with the most votes wins" is only **one** of several reasonable rules, and different rules can crown different winners from exactly the same ballots.

This matters for fair, transparent decision-making (SDG 16.7). If the counting rule can change the outcome, people deserve to see:

- **what each rule actually measures**,
- **why the rules disagree** on their ballots,
- **how close the result was** (could one changed ballot have flipped it?), and
- **evidence that the count is correct**.

Discrete mathematics answers each of these exactly: counting arguments measure the space of possible ballots, directed graphs capture head-to-head majorities, proofs give exact margins of victory, and modular arithmetic gives every voter a checkable receipt.

## 2. A worked example: one set of ballots, four winners

The built-in scenario *Student project fund (classic paradox)*: 19 students rank four proposals for one grant.

| Ballots | 1st | 2nd | 3rd | 4th |
| ---: | --- | --- | --- | --- |
| 3 | Library | Shuttle | Sports | Solar |
| 6 | Sports | Library | Solar | Shuttle |
| 5 | Shuttle | Solar | Library | Sports |
| 5 | Solar | Library | Shuttle | Sports |

| Rule | What it counts | Result | Winner |
| --- | --- | --- | --- |
| **Plurality** | first choices only | Sports 6, Solar 5, Shuttle 5, Library 3 | **Sports** |
| **Borda count** | 3, 2, 1, 0 points for 1st–4th | Library 36, Solar 31, Shuttle 26, Sports 21 | **Library** |
| **Instant runoff** | eliminate the fewest first choices, transfer ballots | Library out (its 3 ballots go to Shuttle), then Solar out (its 5 go to Shuttle); Shuttle wins 13–6 | **Shuttle** |
| **Condorcet** | every pair head to head | Solar beats Library 10–9, Sports 10–9, Shuttle 11–8 | **Solar** |
| **Copeland** (graph) | wins − losses in the tournament | Solar +3, Library +1, Shuttle −1, Sports −3 | **Solar** |

Four rules, four different winners. Two more facts make the point sharper:

- **Sports wins plurality yet loses every head-to-head contest** (it is the *Condorcet loser*).
- **Instant runoff eliminates Solar, the candidate who beats everyone**, because only 5 voters rank Solar first.

Every winner here can be overturned by changing **one** ballot (for plurality: ⌈(6 − 5)/2⌉ = 1). The Borda points add up to 114 = v · n(n − 1)/2 = 19 · 4 · 3/2, one of the invariants re-checked on every load.

![Results page: who won under each method, and why they disagree](docs/screenshots/results-winners.jpg)

## 3. Key terms

| Term | Meaning |
| --- | --- |
| **Ballot (ranking)** | A voter's full ordering of all *n* options: a permutation of the candidate set. There are *n!* possible ballots. |
| **Profile** | The multiset of all ballots cast. The order of voters does not matter, so there are C(n! + v − 1, v) possible profiles for *v* voters. |
| **Plurality** | The winner has the most first-choice votes. Ignores everything below the top line. |
| **Borda count** | A candidate in position *k* (1-based) earns *n − k* points; the highest total wins. Rewards broad support. |
| **Instant runoff (IRV)** | If no one has a majority of first choices, eliminate the candidate with the fewest and move those ballots to each voter's next surviving choice; repeat. FairVote breaks a tie for last place by lower Borda score. |
| **Majority** | More than half: ⌊v/2⌋ + 1 of *v* ballots. |
| **Pairwise matrix** | d[x][y] = the number of voters ranking *x* above *y*. |
| **Condorcet winner / loser** | A candidate who beats / loses to every other candidate head to head. Neither need exist. |
| **Tournament** | A directed graph with exactly one edge between every pair of vertices. Here: an edge x → y when d[x][y] > d[y][x] (tied pairs are shown separately). |
| **Out-degree / in-degree** | deg⁺(x) = contests *x* wins; deg⁻(x) = contests *x* loses. A Condorcet winner has deg⁺ = n − 1. |
| **Copeland score** | Wins minus losses in the tournament, deg⁺ − deg⁻ (a tied pair counts for neither). |
| **Condorcet paradox (cycle)** | Majorities that go round in a circle, e.g. A beats B, B beats C, C beats A. Then there is no Condorcet winner. |
| **Smith set** | The smallest non-empty group of candidates who each beat everyone outside the group. |
| **Hamiltonian path** | A path visiting every vertex exactly once. Rédei's theorem: every tournament has one, which gives a "consensus ranking" in which each candidate beats the next. |
| **Margin of victory** | The fewest ballots that must be rewritten (each replaced by any other ranking) before the winner is no longer the *unique* winner. |
| **Spoiler / independence of irrelevant alternatives (IIA)** | Removing a losing candidate should not change the winner. Plurality, Borda and IRV can all fail this; FairVote shows it by example. |
| **Pigeonhole principle** | Putting more than *k·m* objects into *m* boxes forces some box to hold at least *k + 1*. |
| **Inclusion–exclusion** | \|A ∪ B\| = \|A\| + \|B\| − \|A ∩ B\|, used to count rankings that avoid two conditions at once. |
| **Derangement** | A permutation with no element in its original position; D_n = n! Σₖ (−1)ᵏ / k!. |
| **Primitive root** | *g* is a primitive root modulo a prime *p* if its powers g¹ … g^(p−1) hit every non-zero residue. |
| **Fermat's little theorem** | For a prime *p* not dividing *g*: g^(p−1) ≡ 1 (mod p), so huge exponents can be reduced mod p − 1. |
| **Hash chain** | A log in which each entry's SHA-256 hash covers the previous entry's hash, so editing any earlier entry breaks every later link. |
| **Invariant** | A statement that must hold for *any* valid set of ballots (e.g. total Borda points = v · n(n − 1)/2). If the code violates one, the code is wrong. |

## 4. The discrete mathematics, unit by unit

The project uses five units of the MM0705 syllabus (Unit 4 is not used). Each feature below lists the result, where it lives in the code, and the tests that check it.

### Unit 1: Proof and correctness

- **Invariants re-checked on every load** (`voting.verify()`): every ballot is a permutation; plurality votes sum to *v*; Borda points sum to v · n(n − 1)/2; every pair is compared; double counting (the pairwise counts total v · C(n,2)); instant-runoff rounds conserve ballots; edges plus ties = C(n,2); the handshake lemma for digraphs (Σ deg⁺ = Σ deg⁻ = \|E\|); a Condorcet winner lies on no directed cycle.
- **Exact margins of victory**, each with a lower-bound proof and a matching witness (a concrete change that achieves the bound):
  - plurality: minₓ ⌈(P(w) − P(x))/2⌉
  - Condorcet: minₓ ⌈(d[w][x] − d[x][w])/2⌉
  - Borda: the fewest ballots whose best possible rewrite closes the points gap (a greedy sum, proved optimal)
  - instant runoff: there is no closed formula (IRV is not monotone), so FairVote searches exhaustively and reports an exact value or labelled bounds.
- **Induction proof** of Rédei's theorem (every tournament has a Hamiltonian path), shown on screen and run step by step on the election.
- **Lemma:** a Condorcet winner can never be spoiled, because removing other candidates leaves its pairwise wins unchanged.

### Unit 2: Counting

- *n!* possible rankings; C(n,2) pairwise contests; 2^C(n,2) possible tournaments.
- C(n! + v − 1, v) possible ballot profiles (multisets, "stars and bars").
- The size of the margin search space, C(n! + k − 1, k).

### Unit 3: Pigeonhole, inclusion–exclusion, derangements

- **Pigeonhole:** with *v* ballots and *n* candidates, someone has at least ⌈v/n⌉ first choices; once v > n!, some ranking must repeat; receipts repeat after p − 1 ballots.
- **Inclusion–exclusion:** rankings with candidate *x* not first and *y* not last = n! − 2(n − 1)! + (n − 2)!.
- **Derangements:** ballots that place no candidate in the same position as the Borda order, D_n = n! Σₖ (−1)ᵏ / k!.

### Unit 5: Modular arithmetic

- **Ballot receipts:** ballot number *k* gets receipt gᵏ mod p, with p = 10007 and g = 5. The code checks that 5 is a primitive root (10006 = 2 × 5003, and neither 5^5003 nor 5² is 1 mod 10007), so the first 10006 receipts are all distinct.
- **Fermat reduction** with square-and-multiply as a worked example: g^E ≡ g^(E mod (p − 1)) (mod p).

### Unit 6: Graph theory

- The **majority tournament** drawn as an interactive graph: in-degree and out-degree, Condorcet winner and loser, directed cycles, ties and the Smith set.
- **Copeland ranking:** deg⁺ − deg⁻ = 2 · Cop − (n − 1) when there are no ties.
- **Hamiltonian path** highlighted on the graph (a consensus ranking), with the insertion trace.
- **Cycle breaking:** the fewest ballots that break a Condorcet cycle, the minimum over the cycle's edges of ⌈(d[a][b] − d[b][a])/2⌉.

![The tournament graph with the Hamiltonian path highlighted and the formulas beside it](docs/screenshots/tournament-graph.jpg)

### Syllabus map: feature → unit → code → tests

| Feature | Unit | Maths | Code | Tests |
| --- | --- | --- | --- | --- |
| Four counting methods, Borda total | 2 | sums, v · n(n − 1)/2 | `voting.py` | `test_voting.py` |
| Proof of correct counting | 1 | invariants, double counting, handshake lemma | `voting.verify()` | `test_voting.py` |
| Why the methods disagree | 6 | in/out-degree, top-two counts | `story.py` | `test_story.py` |
| Tournament graph, cycles, Smith set | 6 | adjacency matrix, directed cycles | `voting.py` | `test_voting.py` |
| Copeland (graph) ranking | 6 | deg⁺ − deg⁻ = 2 · Cop − (n − 1) | `graphs.copeland` | `test_graphs.py` |
| Hamiltonian consensus path + proof | 6, 1 | Rédei's theorem, induction | `graphs.insertion_trace` | `test_graphs.py` |
| Margins of victory | 1, 2 | lower-bound proofs + witnesses; search space C(n! + k − 1, k) | `robustness.py` | `test_robustness.py` (brute force) |
| Cycle breaking | 6, 1 | min over edges of ⌈(d[a][b] − d[b][a])/2⌉ | `robustness.cycle_break` | `test_robustness.py` |
| Spoilers (IIA by example) | 6 | a Condorcet winner can never be spoiled | `robustness.spoilers` | `test_robustness.py` |
| Pigeonhole bounds | 3 | n! + 1 ⇒ repeat; ⌈V/n⌉, ⌈V/n!⌉ | `counting.py` | `test_counting.py` |
| Inclusion–exclusion | 3 | n! − 2(n − 1)! + (n − 2)! | `counting.py` | `test_counting.py` (enumeration) |
| Derangements | 3 | D_n = n! Σ (−1)^k / k! | `counting.py` | `test_counting.py` (enumeration) |
| Counting the possibilities | 2 | n!, C(n! + v − 1, v), C(n,2), 2^C(n,2) | `voting.combinatorics` | `test_voting.py` |
| Ballot receipts, Fermat reduction | 5 | g^k mod p, primitive roots, FLT | `audit.py` | `test_audit.py` |
| Receipt period | 3 | pigeonhole: p − 1 receipts | `audit.py` | `test_audit.py` |
| Hash-chained audit log | 1 | tamper evidence (each hash covers the previous) | `audit.py`, `storage.py` | `test_audit.py` |
| Scenarios, CSV import/export | – | hand-checked winners | `scenarios.py`, `exports.py` | `test_scenarios.py` |
| Offline assets, phones connected | – | – | `devices.py`, `frontend/vendor/` | `test_offline.py` |

## 5. What the app does

**Welcome page.** A calligraphic title and an engraved seal drawn in SVG: a four-candidate tournament with one arrow per pair (C(4,2) = 6) and a three-way cycle, 24 rim marks for the 4! rankings, and ballots drifting in. Links to a ballot or results page (the QR codes) skip it.

**Real-world scenarios.** Club president, hackathon judging, hiring panel, cafeteria menu and the grant paradox above, each with the everyday problem it models. You can also create your own election.

**Voting from phones.** Each voter drags candidates into order (mouse, touch or keyboard) and gets a receipt. *Live voting* refreshes the results every 3 seconds and shows a QR code to join.

<p align="center"><img src="docs/screenshots/phone-ballot.jpg" alt="Ranked ballot on a phone" width="300"></p>

**Results, told as a story in eight numbered steps:**

1. **Who won** under each method, plus Copeland.
2. **Why they disagree**, written from the actual ballots (e.g. *"Sports has the most first choices (6 of 19) but loses every head-to-head contest"*).
3. **How each method counted**, including a step-through instant runoff with animated ballot transfers.
4. **The tournament graph:** hover, tap or Tab to a candidate; **Show the path** highlights the Hamiltonian path with its induction proof.
5. **How fragile is this result?** Exact margins for each method, a *what-if simulator* that rewrites one ballot at a time while all four winners update live, a *spoiler table*, and the cost of breaking a cycle.
6. **Counting the possibilities:** pigeonhole, inclusion–exclusion and derangement cards.
7. **Proof of correct counting:** the invariants above, each with a ✓.
8. **Receipts and audit log:** check a receipt, see the Fermat worked example, and read the hash-chained log.

Every result has its formula beside it, with a one-line explanation and a *Here* line using this election's numbers. A **syllabus coverage** panel shows which units the sections on screen use, and **How it works** has the full formula sheet by unit.

![Fragility: the fewest ballots that must change, with the formula that proves it](docs/screenshots/fragility.jpg)

**Story mode.** A nine-chapter, keyboard-driven walkthrough of any election, each chapter illustrated from that election's own data: the question, the ballot piles, one chapter per rule with its own chart (plurality bars, Borda points staircase, instant-runoff rounds, the tournament graph), the verdict, fragility and proof. Arrow keys or the dots move between chapters, **N** shows speaker notes, and the **speaker window** keeps the notes on the laptop while the projector shows the slides.

![Story mode, chapter 5: the instant-runoff rounds](docs/screenshots/story-runoff.jpg)

![Story mode, chapter 6 in dark mode: the election's own tournament graph](docs/screenshots/story-tournament.jpg)

**Also:** CSV import (`count,1st,2nd,…`) and CSV/JSON export, a one-page printable report, presentation mode (**P**) for projectors, a pre-viva check page (LAN address, QR code, phones connected), light and dark themes, full keyboard access, WCAG AA contrast and reduced-motion support. Everything works offline: the fonts and the QR library are served by the app itself.

## 6. Getting started

Requires **Python 3.10 or newer**. No internet is needed once the dependencies are installed.

```bash
git clone https://github.com/sameera-7-hash/MDM-CP.git
cd MDM-CP
python -m venv .venv
# Windows (PowerShell):  .venv\Scripts\Activate.ps1
# macOS / Linux:         source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Open **http://localhost:8000**. It starts on the welcome page; press **Enter** for the elections home page. The FastAPI server also serves the frontend, so this one command runs everything. Interactive API docs are at http://localhost:8000/docs.

If PowerShell refuses to run `Activate.ps1`, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or skip activation and use `.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000`.

**Voting from phones on the same Wi-Fi.** Open **Pre-viva check** (link on the home page, or `#/check`). It shows the laptop's LAN address and a QR code, and counts the phones that reach the server.

- `--host 0.0.0.0` lets phones connect; `localhost` alone does not.
- If no phone connects within a minute, allow Python through Windows Firewall on *Private* networks and set the Wi-Fi to *Private*, or use a phone hotspot if the network isolates devices.

**Run the tests:** `python -m pytest` (865 tests, a few seconds).

## 7. How correctness is checked

No formula is trusted on its own; each is compared with a slower method that is obviously correct.

| Test file | Tests | What it checks |
| --- | ---: | --- |
| `test_robustness.py` | 478 | Every margin formula against **brute force** over all ways to rewrite *k* ballots (n ≤ 5), including margins of 2 to 4; IRV search and bounds; spoilers; cycle breaking |
| `test_graphs.py` | 143 | The Copeland identity, and that the Hamiltonian path visits every vertex once and follows majority edges, on many random elections |
| `test_counting.py` | 117 | Pigeonhole bounds, inclusion–exclusion and derangement formulas against **full enumeration** of permutations |
| `test_voting.py` | 46 | The four methods, the pairwise matrix and tournament, and all invariants |
| `test_story.py` | 35 | The plain-English explanations agree with the computed results |
| `test_audit.py` | 22 | Primality, the primitive-root check, receipts, Fermat reduction, square-and-multiply, hash-chain tamper detection |
| `test_scenarios.py` | 12 | Hand-checked winners for every scenario; CSV import and export |
| `test_api.py`, `test_offline.py` | 12 | API routes; every asset served locally with no external hosts |

The interface is also audited with **axe-core** (WCAG 2.1 A/AA plus best practice) on every page and every story chapter, in light and dark themes, with and without presentation mode: **0 violations**.

## 8. Presenting it: an 8-minute viva script

Before starting: run the pre-viva check, press **P** for presentation mode, and open the bare address so the welcome page is on screen as the audience sits down.

1. **The problem (1 min).** Home → **Real-world scenarios** → load *Student project fund (classic paradox)* → **Story mode**. Chapters 1–2: 19 students, 4 proposals, 4! = 24 possible rankings, only 4 used (the ballot piles).
2. **Four winners (1 min).** Chapters 3–6, one rule each with its chart and a one-sentence reason: Sports (plurality bars), Library (Borda points staircase), Shuttle (instant-runoff rounds), Solar (the tournament graph; also Copeland). Chapter 7: four different answers from the same ballots.
3. **Fragility (1.5 min).** Chapter 8, then **Esc** to the results page, step 5: every winner can be overturned by changing one ballot. Press **Try it** on plurality, then **Move 1 ballot**: the plurality winner flips. Point at the spoiler table: removing Solar (who wins nothing under plurality) changes the plurality winner.
4. **The graph (1.5 min).** Step 4: tap Solar (out-degree 3 = n − 1, the Condorcet winner) and Sports (in-degree 3, the Condorcet loser). **Show the path**: every tournament has a Hamiltonian path; read the induction proof.
5. **A paradox (1 min).** Load *Robotics club president*: Sana wins everything, yet Ananya → Rohit → Vikram → Ananya is a cycle, and one changed ballot breaks it.
6. **Live round and receipts (1.5 min).** Turn on **Live voting** and show the QR code; evaluators vote and see their receipt. Paste one into **Check a receipt** (step 8) and explain gᵏ mod p, the primitive-root test and Fermat reduction.
7. **Proof of correct counting (0.5 min).** Chapter 9 or step 7: nine invariants such as Σ deg⁺ = Σ deg⁻ = \|E\|, re-checked on every load, and the pigeonhole card (⌈V/n⌉ ≤ the most first choices).

## 9. Project structure and API

```
MDM-CP/
├── backend/
│   ├── voting.py      # the core discrete maths: four methods, pairwise matrix, tournament, invariants
│   ├── story.py       # plain-English "why the methods disagree"
│   ├── graphs.py      # Copeland (out − in), Hamiltonian path insertion trace
│   ├── robustness.py  # margins of victory, cycle breaking, spoilers
│   ├── counting.py    # pigeonhole, inclusion–exclusion, derangements
│   ├── audit.py       # receipts g^k mod p, Fermat, hash-chained log
│   ├── scenarios.py   # real-world scenarios
│   ├── exports.py     # CSV import/export
│   ├── devices.py     # phones-connected counter for the pre-viva check
│   ├── storage.py     # JSON-file storage, hashed voter IDs, audit log
│   ├── demos.py       # the original three demos
│   └── main.py        # FastAPI routes; also serves the frontend
├── frontend/          # plain HTML, CSS and JavaScript, no build step
│   ├── index.html, style.css, app.js
│   ├── splash.js      # the welcome page
│   ├── story-mode.js  # the nine-chapter story and speaker window
│   ├── check.js, report.js, fragility.js, audit.js
│   └── vendor/        # self-hosted fonts (SIL OFL) and QR library (MIT)
├── tests/             # 865 pytest tests
├── docs/screenshots/  # images used in this README
├── requirements.txt
└── requirements-dev.txt  # adds Playwright, used only for screenshots during development
```

Elections are stored in `data/elections.json`, which is created automatically on first run and kept out of version control.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health`, `/api/network`, `/api/devices` | Health, LAN address, phones connected |
| GET / POST | `/api/elections` | List, or create `{title, candidates[]}` |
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

## 10. Limitations and honest notes

- **Receipts are a teaching demonstration, not real cryptography.** They use a small public prime (p = 10007) and generator (g = 5), so anyone can compute every receipt. They show that a ballot was counted; they do not keep ballots secret and must not be used for a real election.
- **The instant-runoff margin** is exact only within its search budget (150,000 evaluations). Beyond that, FairVote shows a labelled range: a proven lower bound and an upper bound from a change it has verified.
- **Spoilers (IIA)** are shown by example, not by a general theorem. The one general claim, that a Condorcet winner can never be spoiled, is proved and tested.
- **Derangements** are measured against the Borda order as the reference ranking; this choice is stated on the card.
- **Full rankings only:** every voter must rank every option.

## 11. Ideas for later

- Partial rankings (voters rank only their top few)
- More methods: Schulze, ranked pairs
- An exact instant-runoff margin for larger elections (integer programming)
- Admin login and closing an election
- SQLite instead of the JSON file

## 12. Author and credits

**Author:** Sameera, MM0705 Discrete Mathematics course project.

Third-party assets, all served locally:

- Fonts: Fraunces, IBM Plex Sans, IBM Plex Mono and Great Vibes, under the SIL Open Font License (`frontend/vendor/fonts/OFL-*.txt`).
- QR codes: qrcode-generator 1.4.4 by Kazuhiko Arase, MIT License (`frontend/vendor/LICENSE-qrcode-generator.txt`).
