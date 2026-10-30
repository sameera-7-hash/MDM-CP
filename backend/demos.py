"""Ready-made elections for the viva demo. Each entry is (ranking, number of voters)."""

DEMOS = {
    "disagree": {
        "title": "Student council president",
        "description": "17 voters. Plurality, Borda, instant runoff and Condorcet each pick a different winner.",
        "candidates": ["Aarav", "Diya", "Kabir", "Meera"],
        "profile": [
            (["Kabir", "Diya", "Meera", "Aarav"], 6),
            (["Diya", "Meera", "Aarav", "Kabir"], 4),
            (["Meera", "Kabir", "Aarav", "Diya"], 2),
            (["Aarav", "Meera", "Diya", "Kabir"], 5),
        ],
    },
    "paradox": {
        "title": "Hostel breakfast menu",
        "description": "9 voters. Poha beats Upma, Upma beats Idli, and Idli beats Poha: a Condorcet cycle.",
        "candidates": ["Poha", "Upma", "Idli"],
        "profile": [
            (["Poha", "Upma", "Idli"], 4),
            (["Upma", "Idli", "Poha"], 3),
            (["Idli", "Poha", "Upma"], 2),
        ],
    },
    "consensus": {
        "title": "Tech fest theme",
        "description": "20 voters with a clear favourite. All four methods agree.",
        "candidates": ["Space", "Cyberpunk", "Retro", "Nature"],
        "profile": [
            (["Cyberpunk", "Space", "Retro", "Nature"], 8),
            (["Space", "Cyberpunk", "Nature", "Retro"], 5),
            (["Cyberpunk", "Retro", "Space", "Nature"], 4),
            (["Nature", "Cyberpunk", "Space", "Retro"], 3),
        ],
    },
}
