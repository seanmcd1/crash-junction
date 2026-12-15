# Crash Junction score worker

A Notion Worker that receives each saved run from the game. It updates the combined top 10 (`leaderboard.json` on this repo's `scores` branch, which every copy of the game reads) and adds the run to the **Crash Junction high scores** database on the "4. Crash Junction" page in the Lumi Labs workspace (12 Builds of Christmas).

## Deploy (once, about 3 minutes)

1. In the **Lumi Labs** workspace, create a Notion connection at https://app.notion.com/developers/connections, name it "Crash Junction scores", and copy its token. Then add it to the "4. Crash Junction" page (••• → Connections).
2. Create a GitHub fine-grained token at https://github.com/settings/personal-access-tokens/new:
   - Repository access: **Only select repositories** → `crash-junction`
   - Permissions → Repository → **Contents: Read and write**
3. In a terminal:
   ```bash
   curl -fsSL https://ntn.dev | bash          # installs the ntn CLI
   git clone https://github.com/seanmcd1/crash-junction
   cd crash-junction/score-worker
   npm install
   ntn workers deploy                         # sign in and pick the Lumi Labs workspace
   ntn workers env set NOTION_API_TOKEN=<token from step 1>
   ntn workers env set GITHUB_TOKEN=<token from step 2>
   ntn workers webhooks list                  # copy the "score" URL
   ```
4. Put that URL in `SCORE_URL` in `index.html` and bump `version.json`. The embedded game reloads, and from then on every SAVE on the results screen adds a row in Notion.
