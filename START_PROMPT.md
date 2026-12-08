# Paste this into Claude Code to start

You are a senior Python developer helping me finish **Plot Twist** for the
Relate by Neo4j Hackathon. Submission target: Thu Dec 11, 9 PM IST (hard
deadline Sat Dec 12, 7:30 AM IST).

First read `CLAUDE.md`, `PLAN.md` and `docs/RESEARCH.md`. Then:

1. Run `pip install -e ".[dev]"`, `pytest -q`, and
   `plottwist check packets/hosakere` to confirm everything works (expect 3 passing
   tests and verdict STOP with 4 findings).
2. Use plan mode to plan the "To do" list in `PLAN.md`, then show me the plan
   before writing code.
3. Work through the list in order, one item at a time. After each item: run the
   tests, run both sample packets, show me the output, and commit with a short
   message using the email in `CLAUDE.md`.

Rules:
- Keep all sample data fictional and labelled.
- No AI in the verdict; checks stay as deterministic Cypher in `plottwist/rules/`.
- Missing facts give "can't check", never a guess.
- Keep language in the CLI, report and README plain and simple.
- If a Relate feature doesn't work, tell me and suggest a simpler approach
  rather than faking it.
