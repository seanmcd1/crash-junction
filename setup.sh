#!/usr/bin/env bash
# One-time setup on your Mac: creates the GitHub repo, turns on Pages, writes .env.
set -euo pipefail
cd "$(dirname "$0")"
NAME="${1:-crash-junction}"
command -v gh >/dev/null || { echo "Install the GitHub CLI first: brew install gh && gh auth login"; exit 1; }
command -v claude >/dev/null || { echo "Install Claude Code first: npm i -g @anthropic-ai/claude-code"; exit 1; }
[ -d .git ] || { git init -q -b main; git add -A; git commit -qm "v1: First prompt: Burnout 3 style Crash Mode"; }
if ! git remote get-url origin >/dev/null 2>&1; then gh repo create "$NAME" --public --source . --push; else git push -u origin main; fi
OWNER=$(gh api user -q .login)
gh api -X POST "repos/$OWNER/$NAME/pages" -f "source[branch]=main" -f "source[path]=/" >/dev/null 2>&1 || true
PAGES="https://$OWNER.github.io/$NAME"
[ -f .env ] || cp .env.example .env
sed -i.bak "s#^PAGES_URL=.*#PAGES_URL=$PAGES#" .env && rm -f .env.bak
echo
echo "✓ Repo:  https://github.com/$OWNER/$NAME"
echo "✓ Game:  $PAGES  (first deploy takes ~1 minute)"
echo "Next: put your Notion token in .env, then run:  node watcher/watch.mjs"
