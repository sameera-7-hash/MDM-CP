"""Real-world decision problems as ready-made elections.

Each scenario is a ranked-ballot profile, (ranking, number of voters), plus a
one-line note on the real problem it models. The winners quoted in each
`lesson` were checked by hand and are asserted in tests/test_scenarios.py.
"""

SCENARIOS = {
    "club-president": {
        "title": "Robotics club president",
        "models": "Electing one leader from several candidates by secret ballot.",
        "lesson": "Every method picks Sana, yet the three runners-up form a cycle "
                  "(Ananya → Rohit → Vikram → Ananya): a Condorcet winner can exist above a paradox.",
        "candidates": ["Ananya", "Rohit", "Sana", "Vikram"],
        "profile": [
            (["Rohit", "Vikram", "Sana", "Ananya"], 9),
            (["Sana", "Ananya", "Rohit", "Vikram"], 7),
            (["Ananya", "Sana", "Vikram", "Rohit"], 6),
            (["Vikram", "Sana", "Rohit", "Ananya"], 5),
            (["Sana", "Vikram", "Ananya", "Rohit"], 3),
        ],
    },
    "hackathon": {
        "title": "Hackathon final judging",
        "models": "A panel of judges ranking competing entries to award first prize.",
        "lesson": "Nine judges, five teams: all four methods agree on MediTrack, so the prize is robust to the rule chosen.",
        "candidates": ["AgriSense", "MediTrack", "CampusNav", "EcoBin", "StudySync"],
        "profile": [
            (["MediTrack", "AgriSense", "EcoBin", "StudySync", "CampusNav"], 3),
            (["AgriSense", "EcoBin", "MediTrack", "CampusNav", "StudySync"], 2),
            (["CampusNav", "StudySync", "MediTrack", "AgriSense", "EcoBin"], 2),
            (["EcoBin", "AgriSense", "MediTrack", "StudySync", "CampusNav"], 1),
            (["StudySync", "MediTrack", "CampusNav", "EcoBin", "AgriSense"], 1),
        ],
    },
    "hiring": {
        "title": "Hiring shortlist",
        "models": "An interview panel choosing one hire when each panellist has a favourite.",
        "lesson": "Priya is nobody's first choice but every panellist's second: she beats each rival "
                  "head-to-head and wins Borda, yet plurality picks Arjun and instant runoff drops Priya first.",
        "candidates": ["Arjun", "Priya", "Meena", "Farhan"],
        "profile": [
            (["Arjun", "Priya", "Meena", "Farhan"], 3),
            (["Meena", "Priya", "Farhan", "Arjun"], 2),
            (["Farhan", "Priya", "Meena", "Arjun"], 2),
        ],
    },
    "cafeteria": {
        "title": "Cafeteria weekly menu",
        "models": "Choosing one option for a whole group when tastes are split.",
        "lesson": "Biryani has the most first choices, Pasta wins Borda and instant runoff, "
                  "and Dosa beats every other dish head-to-head.",
        "candidates": ["Biryani", "Pasta", "Dosa", "Salad bowl"],
        "profile": [
            (["Biryani", "Dosa", "Pasta", "Salad bowl"], 14),
            (["Pasta", "Salad bowl", "Dosa", "Biryani"], 11),
            (["Dosa", "Pasta", "Biryani", "Salad bowl"], 9),
            (["Salad bowl", "Pasta", "Dosa", "Biryani"], 6),
        ],
    },
    "classic-paradox": {
        "title": "Student project fund (classic paradox)",
        "models": "Allocating one grant among competing proposals, where the counting rule decides the winner.",
        "lesson": "Four methods, four winners from the same 19 ballots: Sports (plurality), Library (Borda), "
                  "Shuttle (instant runoff) and Solar (Condorcet), and instant runoff eliminates the Condorcet winner.",
        "candidates": ["Solar", "Library", "Sports", "Shuttle"],
        "profile": [
            (["Library", "Shuttle", "Sports", "Solar"], 3),
            (["Sports", "Library", "Solar", "Shuttle"], 6),
            (["Shuttle", "Solar", "Library", "Sports"], 5),
            (["Solar", "Library", "Shuttle", "Sports"], 5),
        ],
    },
}


def expand(profile: list) -> list[list[str]]:
    return [list(r) for r, count in profile for _ in range(count)]
