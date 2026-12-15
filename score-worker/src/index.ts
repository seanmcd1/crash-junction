// Crash Junction score worker
// The game POSTs each saved run here. The worker:
//   1. adds it to the "Crash Junction high scores" database in Notion (the full record)
//   2. updates leaderboard.json (the combined top 10) on the repo's `scores` branch,
//      which every copy of the game reads at the end of a run.
import { Worker } from "@notionhq/workers";
import { registerGameTools } from "./game-tools.js";

const worker = new Worker();
export default worker;
registerGameTools(worker);

const HIGH_SCORES_DB = "437528c500f181e8b024f94934a907d5"; // Lumi Labs · 4. Crash Junction · high scores
const REPO = "seanmcd1/crash-junction";
const BRANCH = "scores";
const FILE = "leaderboard.json";
const TOP_N = 10;

type Run = { name: string; score: number; wrecked: number; chain: number; mult: number; crashbreaker: boolean; medal: string; build: string };
type Entry = { n: string; s: number; w?: number; t?: string; d?: string; cpu?: boolean };

const int = (v: unknown, max: number) => {
	const n = Math.round(Number(v));
	return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
};

function parseRun(body: unknown, raw: string): Run | null {
	let b = body as Record<string, unknown> | undefined;
	if (!b || typeof b !== "object" || !Object.keys(b).length) {
		try { b = JSON.parse(raw); } catch { return null; }
	}
	if (!b || typeof b !== "object") return null;
	// Same cleaning as the game: up to 24 characters of letters, digits, spaces and . ' -
	const name = String(b.name ?? "").toUpperCase().replace(/[^A-Z0-9 .'-]/g, "").replace(/\s+/g, " ").trim().slice(0, 24).trim();
	const score = int(b.score, 5_000_000);
	const wrecked = int(b.wrecked, 500);
	const chain = int(b.chain, 500);
	const mult = Math.min(10, Math.max(1, Number(b.mult) || 1));
	const medal = ["Gold", "Silver", "Bronze", "No medal"].includes(String(b.medal)) ? String(b.medal) : "No medal";
	if (!name || score === null || wrecked === null || chain === null) return null;
	return { name, score, wrecked, chain, mult: Math.round(mult * 100) / 100, crashbreaker: !!b.crashbreaker, medal, build: String(b.build ?? "").slice(0, 60) };
}

async function saveToNotion(run: Run, notion: any) {
	await notion.pages.create({
		parent: { database_id: HIGH_SCORES_DB },
		properties: {
			Player: { title: [{ text: { content: run.name } }] },
			Score: { number: run.score },
			Medal: { select: { name: run.medal } },
			"Cars wrecked": { number: run.wrecked },
			"Best chain": { number: run.chain },
			Multiplier: { number: run.mult },
			Crashbreaker: { checkbox: run.crashbreaker },
			Build: { rich_text: [{ text: { content: run.build } }] },
		},
	});
}

async function gh(path: string, init: RequestInit = {}) {
	const token = process.env.GITHUB_TOKEN;
	if (!token) throw new Error("GITHUB_TOKEN not set (ntn workers env set GITHUB_TOKEN=...)");
	return fetch(`https://api.github.com/repos/${REPO}/${path}`, {
		...init,
		headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "crash-junction-scores", "X-GitHub-Api-Version": "2022-11-28", ...(init.headers || {}) },
	});
}

async function updateLeaderboard(run: Run, deliveryId: string) {
	// Read, merge, write. Retry if another save landed at the same moment (409/422 on a stale sha).
	for (let attempt = 0; attempt < 4; attempt++) {
		const cur = await gh(`contents/${FILE}?ref=${BRANCH}`);
		let sha: string | undefined, list: Entry[] = [];
		if (cur.ok) {
			const j = (await cur.json()) as { sha: string; content: string };
			sha = j.sha;
			try { list = JSON.parse(Buffer.from(j.content, "base64").toString("utf8")).top ?? []; } catch { list = []; }
		} else if (cur.status !== 404) throw new Error(`GitHub read ${cur.status}`);
		if (list.some(e => e.d === deliveryId)) return; // a retry of a delivery we already recorded
		list.push({ n: run.name, s: run.score, w: run.wrecked, t: new Date().toISOString(), d: deliveryId });
		list.sort((a, b) => b.s - a.s);
		const top = list.slice(0, TOP_N);
		if (!top.some(e => e.n === run.name && e.s === run.score && !e.cpu)) return; // didn't make the top 10
		const content = Buffer.from(JSON.stringify({ updated: new Date().toISOString(), top }, null, 1) + "\n").toString("base64");
		const put = await gh(`contents/${FILE}`, { method: "PUT", body: JSON.stringify({ message: `Score: ${run.name} $${run.score.toLocaleString("en-US")}`, content, sha, branch: BRANCH }) });
		if (put.ok) return;
		if (put.status !== 409 && put.status !== 422) throw new Error(`GitHub write ${put.status}: ${(await put.text()).slice(0, 200)}`);
		await new Promise(r => setTimeout(r, 400 + Math.random() * 600));
	}
	throw new Error("GitHub write kept conflicting");
}

worker.webhook("score", {
	title: "Crash Junction score",
	description: "Saves a finished Crash Junction run to Notion and the shared top 10.",
	execute: async (events, context) => {
		for (const event of events) {
			const run = parseRun(event.body, event.rawBody);
			if (!run) { console.log("Ignored invalid score payload", event.rawBody?.slice(0, 200)); continue; }
			await updateLeaderboard(run, event.deliveryId);
			await saveToNotion(run, context.notion);
			console.log(`Saved ${run.name} ${run.score}`);
		}
	},
});
