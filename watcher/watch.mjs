#!/usr/bin/env node
// Crash Junction Kanban watcher
// Polls the Notion board for cards in "To do", hands each one to Claude Code,
// pushes the result to GitHub Pages, waits until it's live, then moves the card.
// Node 18+ only, no dependencies. Run:  node watcher/watch.mjs

import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
loadEnv(join(REPO, '.env'));

const NOTION_TOKEN = need('NOTION_TOKEN');
const DATABASE_ID = need('NOTION_DATABASE_ID').replace(/-/g, '');
const PAGES_URL = (process.env.PAGES_URL || '').replace(/\/$/, '');
const POLL_MS = +(process.env.POLL_SECONDS || 10) * 1000;
const CLAUDE_BIN = process.env.CLAUDE_BIN || 'claude';
const MODEL = process.env.CLAUDE_MODEL || '';
const STATUS = { todo: 'To do', building: 'Building', deploying: 'Deploying', live: 'Live', blocked: 'Blocked' };

const log = (...a) => console.log(new Date().toLocaleTimeString('en-GB'), '·', ...a);

/* ---------------- Notion ---------------- */
async function notion(path, method = 'GET', body) {
  const r = await fetch('https://api.notion.com/v1' + path, {
    method,
    headers: { Authorization: `Bearer ${NOTION_TOKEN}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`Notion ${method} ${path} → ${r.status}: ${await r.text()}`);
  return r.json();
}
const rt = s => [{ type: 'text', text: { content: String(s).slice(0, 1990) } }];
const plain = arr => (arr || []).map(t => t.plain_text).join('');

async function nextCard() {
  const res = await notion(`/databases/${DATABASE_ID}/query`, 'POST', {
    // Form submissions arrive with no status, so treat empty the same as "To do"
    filter: { or: [{ property: 'Status', select: { equals: STATUS.todo } }, { property: 'Status', select: { is_empty: true } }] },
    sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
    page_size: 1,
  });
  return res.results[0];
}
async function cardBody(pageId) {
  const out = [];
  let cursor;
  do {
    const r = await notion(`/blocks/${pageId}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
    for (const b of r.results) { const v = b[b.type]; if (v?.rich_text) out.push(plain(v.rich_text)); }
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  return out.filter(Boolean).join('\n');
}
async function setCard(pageId, props) {
  const p = {};
  if (props.status) p.Status = { select: { name: props.status } };
  if (props.version != null) p.Version = { rich_text: rt(props.version) };
  if (props.notes != null) p['Build notes'] = { rich_text: rt(props.notes) };
  if (props.commit != null) p.Commit = { url: props.commit };
  if (props.builtAt) p['Built at'] = { date: { start: props.builtAt } };
  await notion(`/pages/${pageId}`, 'PATCH', { properties: p });
}

/* ---------------- git / build ---------------- */
const git = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();

function readVersion() {
  try { return JSON.parse(readFileSync(join(REPO, 'version.json'), 'utf8')); } catch { return { version: 'v0' }; }
}

function runClaude(prompt) {
  return new Promise((ok, fail) => {
    const args = ['-p', prompt, '--output-format', 'json', '--permission-mode', 'acceptEdits',
      '--allowedTools', 'Read,Edit,Write,Glob,Grep'];
    if (MODEL) args.push('--model', MODEL);
    const p = spawn(CLAUDE_BIN, args, { cwd: REPO, env: process.env });
    let out = '', err = '';
    p.stdout.on('data', d => out += d);
    p.stderr.on('data', d => { err += d; process.stderr.write(d); });
    p.on('error', fail);
    p.on('close', code => {
      if (code !== 0) return fail(new Error(`claude exited ${code}: ${err.slice(-600)}`));
      try { const j = JSON.parse(out); ok(j.result || ''); } catch { ok(out.slice(-1500)); }
    });
  });
}

async function waitForPages(version) {
  if (!PAGES_URL) return false;
  for (let i = 0; i < 36; i++) {
    await sleep(5000);
    try {
      const r = await fetch(`${PAGES_URL}/version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (r.ok && (await r.json()).version === version) return true;
    } catch { }
  }
  return false;
}

function buildPrompt(title, body, nextVersion) {
  const template = readFileSync(join(REPO, 'watcher', 'PROMPT.md'), 'utf8');
  return template.replace('{{TITLE}}', title).replace('{{DETAILS}}', body || '(no extra details)').replace('{{VERSION}}', nextVersion);
}

/* ---------------- main loop ---------------- */
async function handle(card) {
  const id = card.id;
  const title = plain(card.properties.Name?.title) || 'Untitled request';
  const body = await cardBody(id);
  const cur = readVersion();
  const n = (parseInt(String(cur.version).replace(/\D/g, ''), 10) || 0) + 1;
  const version = `v${n}`;
  log(`▶ ${version}: ${title}`);
  await setCard(id, { status: STATUS.building, version });

  try {
    git('pull', '--rebase', '--autostash');
    const summary = await runClaude(buildPrompt(title, body, version));
    const builtAt = new Date().toISOString();
    writeFileSync(join(REPO, 'version.json'), JSON.stringify({ version, title, builtAt }, null, 2) + '\n');
    git('add', '-A');
    git('commit', '-m', `${version}: ${title}`, '-m', summary.slice(0, 3000));
    git('push');
    const sha = git('rev-parse', 'HEAD');
    const remote = git('remote', 'get-url', 'origin').replace(/^git@github.com:/, 'https://github.com/').replace(/\.git$/, '');
    const commit = `${remote}/commit/${sha}`;
    await setCard(id, { status: STATUS.deploying, notes: summary, commit, builtAt });
    log(`⇡ pushed ${sha.slice(0, 7)}, waiting for GitHub Pages…`);
    const live = await waitForPages(version);
    await setCard(id, { status: live ? STATUS.live : STATUS.deploying });
    log(live ? `✓ ${version} is live, the Notion embed will reload itself` : `… ${version} pushed but Pages hasn't caught up yet`);
  } catch (e) {
    log('✗ build failed:', e.message);
    try { git('checkout', '--', '.'); git('clean', '-fd', '--', '.'); } catch { }
    await setCard(id, { status: STATUS.blocked, notes: 'Build failed: ' + e.message });
  }
}

let busy = false;
async function tick() {
  if (busy) return; busy = true;
  try { const card = await nextCard(); if (card) await handle(card); }
  catch (e) { log('poll error:', e.message); }
  finally { busy = false; }
}

log(`Watching Notion board ${DATABASE_ID} every ${POLL_MS / 1000}s · repo ${REPO}`);
tick(); setInterval(tick, POLL_MS);

/* ---------------- helpers ---------------- */
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function need(k) { const v = process.env[k]; if (!v) { console.error(`Missing ${k} (set it in .env)`); process.exit(1); } return v; }
function loadEnv(f) {
  if (!existsSync(f)) return;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
