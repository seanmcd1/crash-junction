# Crash Junction

Day 4 of the 12 Builds of Christmas: a Burnout 3 style crash mode for your phone, built from one prompt and then improved live from a Notion Kanban board.

## How it works

1. You add a card to the **Crash Junction build board** in Notion, using the "Ask for a change" form or by dragging an Idea into **To do**.
2. `watcher/watch.mjs`, running on your Mac, checks the board every 10 seconds. It takes the oldest To do card and moves it to **Building**.
3. Claude Code (`claude -p`) edits `index.html` using the card text plus `watcher/PROMPT.md` and `CLAUDE.md`.
4. The watcher bumps `version.json`, commits, and pushes. The card moves to **Deploying**, and to **Live** once GitHub Pages serves the new version.
5. The game in the Notion embed checks `version.json` every 8 seconds and reloads itself between runs. You never refresh Notion.

## Setup (once)

```bash
brew install gh && gh auth login        # GitHub CLI
npm i -g @anthropic-ai/claude-code      # Claude Code, signed in
./setup.sh crash-junction               # creates the repo, turns on Pages, writes .env
```

Then:

1. Create a Notion internal integration, paste its token into `.env` as `NOTION_TOKEN`, and add the integration to the Day 4 page (••• → Connections).
2. In Notion, paste the Pages URL into the Day 4 page and choose **Embed**.
3. Run `node watcher/watch.mjs` and leave it running while you record.

## Playing

Hold anywhere to rev, and release in the green zone for a perfect launch. Drag left or right to steer into traffic. After impact, drag to aftertouch the wreck. When the meter fills, tap **Crashbreaker**. Desktop uses the arrow keys and Space.
