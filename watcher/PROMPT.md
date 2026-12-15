You are iterating on Crash Junction, a mobile-first Burnout-style crash mode game. The whole game is `index.html` in this repo (Three.js from jsDelivr, no build step).

A new card has landed on the Kanban board. Implement it now, in one pass, without asking questions.

Card: {{TITLE}}
Details:
{{DETAILS}}

This will ship as build {{VERSION}}.

Rules:
- Read CLAUDE.md first and follow it.
- Edit `index.html` only (you may add small asset files if truly needed). Do not touch `watcher/`, `version.json`, `.env` or `setup.sh`.
- Keep it fast on phones: no new heavy libraries, no extra post-processing passes, reuse pools and shared geometries.
- Keep touch controls simple (one finger: hold, drag, tap).
- Do not break the version polling block or the leaderboard.
- If the request is ambiguous, choose the most fun, visually impressive interpretation.

When finished, reply with 2–4 short plain-English sentences for the card's build notes: what changed and how to see it in the game. No code, no markdown.
