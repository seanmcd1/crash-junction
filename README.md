# Crash Junction

Day 4 of the 12 Builds of Christmas: a Burnout 3 style crash mode for your phone, built from one prompt and then improved live from a Notion Kanban board.

## How it works

1. Add a card to the **Crash Junction build board** in Notion, using the "Ask for a change" form or by dragging an Idea into **To do**.
2. The **Crash Junction Builder** Notion agent triggers on the new card and moves it to **Building**.
3. The agent edits `index.html` here, following `CLAUDE.md`, bumps `version.json`, and commits to `main`.
4. GitHub Pages redeploys in about a minute. The game embedded in Notion checks `version.json` every 8 seconds and reloads itself between runs.
5. The agent moves the card to **Live** with build notes and a commit link.

`watcher/` is an optional fallback that runs the same loop from a Mac with Claude Code.

## Playing

Hold anywhere to rev, and release in the green zone for a perfect launch. Drag left or right to steer into traffic. After impact, drag to aftertouch the wreck. When the meter fills, tap **Crashbreaker**. Desktop uses the arrow keys and Space.
