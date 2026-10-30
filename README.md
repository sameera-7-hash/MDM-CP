# FairVote

**Ranked-Choice Election Analyzer Using Tournament Graphs and Combinatorics**

MM0705 Discrete Mathematics course project · Domain: discrete mathematics applied to e-governance · SDG 16 (target 16.7)

Voters rank every candidate. FairVote counts the same ballots four ways (plurality, Borda, instant runoff, Condorcet), draws the majority tournament graph, detects Condorcet cycles, and re-checks its own arithmetic with proven invariants.

## Run it

Requires Python 3.10 or newer.

```bash
cd fairvote
python -m venv .venv
# Windows:      .venv\Scripts\activate
# macOS/Linux:  source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --reload
```

Open http://localhost:8000. The API docs are at http://localhost:8000/docs.

Run the tests with `python -m pytest`.

## Project layout

```
fairvote/
├── backend/
│   ├── voting.py     # all the discrete math (pure functions, no web code)
│   ├── main.py       # FastAPI routes; also serves the frontend
│   ├── storage.py    # JSON-file storage, hashed voter IDs
│   └── demos.py      # ready-made elections for the viva
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── app.js        # plain JavaScript, no build step
├── tests/            # unit tests for the math + API tests
└── data/             # created automatically; holds elections.json
```

## Where the syllabus shows up

| Unit | Topic | Where in the code |
| --- | --- | --- |
| 1 | Proving correctness of programs | `verify()` in `voting.py`: invariants re-checked on every results page |
| 2 | Permutations, balls and bins, C(n, 2), double counting | `combinatorics()` and the double-counting check |
| 6 | Adjacency matrix, directed graphs, degree, cycles | `pairwise_matrix()`, `tournament()`, `find_cycles()` |
| 6 | Hamiltonian paths | `hamiltonian_path()`: Rédei's theorem, constructive induction proof |

## Demo script for the viva

1. **Student council president**: four methods, four different winners from the same 17 ballots.
2. **Hostel breakfast menu**: Poha beats Upma, Upma beats Idli, Idli beats Poha. The graph highlights the cycle in red and no Condorcet winner exists.
3. **Tech fest theme**: everyone agrees, which shows the disagreement isn't a bug.
4. Live: let evaluators vote on the ballot page (drag or use the arrows), then open the results.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/elections` | List elections |
| POST | `/api/elections` | Create `{title, candidates[]}` |
| GET / DELETE | `/api/elections/{id}` | Fetch or delete |
| POST | `/api/elections/{id}/ballots` | Cast `{ranking[], voter_id?}` |
| POST | `/api/elections/{id}/ballots/bulk` | Add `{ballots: [{ranking[], count}]}` |
| DELETE | `/api/elections/{id}/ballots` | Clear ballots |
| GET | `/api/elections/{id}/results` | Full analysis |
| GET / POST | `/api/demos`, `/api/demos/{key}` | List or load demos |

## Ideas for later upgrades

- Partial rankings (voters rank only their top few)
- More methods: Copeland, Schulze, ranked pairs
- Ramsey/pigeonhole angle: minimum voters guaranteeing a repeated ranking (n! + 1)
- Admin login and closing an election
- SQLite instead of the JSON file
- Export results as PDF or CSV
