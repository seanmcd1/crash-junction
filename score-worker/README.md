# Crash Junction score worker

A Notion Worker that receives each saved run from the game and adds it to the **Crash Junction high scores** database on the "4. Crash Junction" page in the Lumi Labs workspace (12 Builds of Christmas).

## Deploy (once, about 3 minutes)

1. In the **Lumi Labs** workspace, create a Notion connection at https://app.notion.com/developers/connections, name it "Crash Junction scores", and copy its token. Then add it to the "4. Crash Junction" page (••• → Connections).
2. In a terminal:
   ```bash
   curl -fsSL https://ntn.dev | bash          # installs the ntn CLI
   git clone https://github.com/seanmcd1/crash-junction
   cd crash-junction/score-worker
   npm install
   ntn workers deploy                         # sign in and pick the Lumi Labs workspace
   ntn workers env set NOTION_API_TOKEN=<token from step 1>
   ntn workers webhooks list                  # copy the "score" URL
   ```
3. Put that URL in `SCORE_URL` in `index.html` and bump `version.json`. The embedded game reloads, and from then on every SAVE on the results screen adds a row in Notion.
