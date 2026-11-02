# FairVote

**Ranked-Choice Election Analyzer Using Tournament Graphs and Combinatorics**

MM0705 Discrete Mathematics course project · Domain: discrete mathematics applied to e-governance · SDG 16 (target 16.7)

Voters rank every candidate. FairVote counts the same ballots four ways (plurality, Borda, instant runoff, Condorcet), explains in plain English why the winners differ, draws the majority tournament graph, detects Condorcet cycles, and re-checks its own arithmetic with proven invariants.

## Run it

Requires Python 3.10 or newer.

```bash
cd fairvote
python -m venv .venv
# Windows (PowerShell):  .venv\Scripts\Activate.ps1
# macOS/Linux:           source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --reload
```

Open http://localhost:8000. The API docs are at http://localhost:8000/docs. One command runs everything: the FastAPI server also serves the frontend.

If PowerShell refuses to run `Activate.ps1`, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or skip activation and use `.venv\Scripts\python.exe -m uvicorn backend.main:app --reload`.

Run the tests with `python -m pytest`.

### Letting phones vote (live demo)

A phone cannot open `localhost`, because on the phone that means the phone. Start the server on all network interfaces instead:

```bash
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

- When Windows asks, allow Python through the firewall on **private** networks.
- The laptop and the phones must be on the same Wi-Fi. Campus Wi-Fi often blocks devices from reaching each other; if phones can't load the page, turn on your phone's hotspot and connect the laptop and evaluators to it.
- Turn on **Live voting** on a results page. The QR code uses this computer's LAN address (from `GET /api/network`), and the panel warns you if the server isn't reachable from other devices.
- The fonts and the QR library load from the internet (Google Fonts, cdnjs). Without internet the page still works with fallback fonts, and the live panel shows the link as text instead of a QR code.

## Features

**Results page as a story.** The sections read top to bottom: who won, why the methods disagree, how each method counted, the head-to-head graph, the counting, and the proofs. Each section is numbered.

- **"Why do the methods disagree?"** is generated from the actual ballots by `backend/story.py`, for example: *"Kabir has the most first choices (6 of 17) but loses every head-to-head contest."* Every number in it comes from the analysis below it.
- **Interactive tournament graph.** Hover, tap or Tab to a candidate to highlight its out-edges (wins, green) and in-edges (losses, blue) and show its out-degree and in-degree. Directed cycles keep a red halo throughout. Edge labels are placed so they never overlap. In crowded graphs (7–8 candidates, or a phone), only the selected candidate's margins are shown.
- **Step-through instant runoff.** Previous/Next (or ← →) walk the rounds. The eliminated candidate's bar shrinks while transferred ballots grow as striped segments, with a one-line explanation of each round. The full table is still available underneath.
- **Live voting mode.** A toggle refreshes results every 3 seconds, only redrawing when a new ballot arrives. Your scroll position, open panels, runoff round and graph selection are kept. A large QR code (with a full-screen view) points phones at the ballot.
- **Presentation mode.** The **Present** button, or the **P** key, enlarges text and charts for a projector and hides bulk entry and admin panels. It stays on after a reload.
- **Syllabus tags.** Each section carries a tag such as *Unit 6: Graph theory*. Hover, focus or tap it for a one-line explanation of the concept used.
- **Ballot.** Drag with a mouse, or with a finger on the ⋮⋮ handle (a swipe elsewhere on the row still scrolls the page). The ↑/↓ buttons and Alt + ↑/↓ also work. Moves animate and are announced to screen readers. Casting shows a stamped confirmation with your ranking.
- **A formula beside every result.** Each chart, table and graph shows the formula that produced it, a one-line explanation, and a *Here* line with this election's numbers plugged in (for example *m = ⌊17 / 2⌋ + 1 = 9*). The **How it works** page has the full formula sheet, grouped by syllabus unit.
- **Animations.** Sections fade in as you scroll, bars grow, graph edges draw themselves, vertices pop in, counts tick up and proof checks tick in one by one. They never replay during live refreshes and switch off when the device asks for reduced motion.
- **Light and dark themes.** These follow the device setting until you pick one with the moon/sun button.
- **Accessibility.** Keyboard access everywhere, a visible focus ring, a skip link, labelled controls, and WCAG AA colour contrast. axe-core reports no violations on any page in either theme.

## Demo script for the viva

Before the viva: start the server with `--host 0.0.0.0`, open the home page on the projector laptop, press **P** for presentation mode, and pick light or dark to suit the room.

1. **Student council president** (load the demo). Read step 1 aloud: four methods, four winners from the same 17 ballots.
   - Step 2 explains each one. Point at *"Kabir has the most first choices but loses every head-to-head contest."*
   - Step 3: press **Next round** twice. Meera's 2 ballots move to Kabir, then Diya's 4 move to Aarav, who wins 9–8. Diya is the Condorcet winner, yet Diya is eliminated in round 2.
   - Step 4: tap **Kabir** in the graph: out-degree 0, in-degree 3, so Kabir is the Condorcet loser. Tap **Diya**: out-degree 3 = n − 1, so Diya is the Condorcet winner.
2. **Hostel breakfast menu.** The red cycle Poha → Upma → Idli → Poha is a directed 3-cycle, so there is no Condorcet winner. Tap Poha: it beats one candidate and loses to one, and the cycle stays highlighted. Show the Hamiltonian path (Rédei's theorem) under the graph.
3. **Tech fest theme.** All four methods agree, which shows the disagreement isn't a bug.
4. **Live round.** Create a new election (or reuse one) and open its results. Turn on **Live voting**, then press **Show QR full screen**. Evaluators scan and rank on their phones. Close the QR and the results update every 3 seconds as ballots arrive.
5. **Proofs.** Scroll to step 6. Every invariant is re-checked on each page load, for example *Σ out-degree = Σ in-degree = |E|* (handshake lemma for digraphs).

## Where the syllabus shows up

| Unit | Topic | In the code | On the results page |
| --- | --- | --- | --- |
| 1 | Proving correctness of programs | `verify()` in `voting.py`: invariants re-checked on every results page | Step 6 "Proof of correct counting" (tag *Unit 1: Proof of correctness*) |
| 2 | Permutations, balls and bins, C(n, 2), double counting | `combinatorics()` and the double-counting check | Step 5 "Counting the possibilities" (tag *Unit 2: Counting*) |
| 2 | Counting rules as sums | `plurality()`, `borda()`, `instant_runoff()` | Steps 1 and 3; Borda total v·n(n−1)/2 |
| 6 | Adjacency matrix, directed graphs, degree, cycles | `pairwise_matrix()`, `tournament()`, `find_cycles()` | Step 4 graph and matrix (tag *Unit 6: Graph theory*); degrees shown on hover/tap |
| 6 | In-degree / out-degree as an explanation | `story.py` reads the tournament degrees | Step 2: "loses every head-to-head contest" = in-degree n − 1 |
| 6 | Hamiltonian paths | `hamiltonian_path()`: Rédei's theorem, constructive induction proof | Step 4, under the graph |

## Project layout

```
fairvote/
├── backend/
│   ├── voting.py     # all the discrete math (pure functions, no web code)
│   ├── story.py      # plain-English "why the methods disagree", built from voting.py's output
│   ├── main.py       # FastAPI routes; also serves the frontend
│   ├── storage.py    # JSON-file storage, hashed voter IDs
│   └── demos.py      # ready-made elections for the viva
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── app.js        # plain JavaScript, no build step
├── tests/            # unit tests for the math, the story, and the API
├── requirements.txt
├── requirements-dev.txt  # adds Playwright, used only for screenshots during development
└── data/             # created automatically; holds elections.json
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| GET | `/api/network` | This computer's LAN addresses and port, for the voting QR code |
| GET | `/api/elections` | List elections |
| POST | `/api/elections` | Create `{title, candidates[]}` |
| GET / DELETE | `/api/elections/{id}` | Fetch or delete |
| POST | `/api/elections/{id}/ballots` | Cast `{ranking[], voter_id?}` |
| POST | `/api/elections/{id}/ballots/bulk` | Add `{ballots: [{ranking[], count}]}` |
| DELETE | `/api/elections/{id}/ballots` | Clear ballots |
| GET | `/api/elections/{id}/results` | Full analysis, plus a `story` with `headline` and `points` |
| GET / POST | `/api/demos`, `/api/demos/{key}` | List or load demos |

## Ideas for later upgrades

- Partial rankings (voters rank only their top few)
- More methods: Copeland, Schulze, ranked pairs
- Ramsey/pigeonhole angle: minimum voters guaranteeing a repeated ranking (n! + 1)
- Admin login and closing an election
- SQLite instead of the JSON file
- Export results as PDF or CSV
