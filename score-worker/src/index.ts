// Crash Junction score worker
// The game POSTs each saved run here; the worker writes it to the
// "Crash Junction high scores" database on the Day 4 Notion page.
import { Worker } from "@notionhq/workers";

const worker = new Worker();
export default worker;

const HIGH_SCORES_DB = "437528c500f181e8b024f94934a907d5"; // Lumi Labs · 4. Crash Junction · high scores

type Run = { name: string; score: number; wrecked: number; chain: number; mult: number; crashbreaker: boolean; medal: string; build: string };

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
	const name = String(b.name ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
	const score = int(b.score, 5_000_000);
	const wrecked = int(b.wrecked, 500);
	const chain = int(b.chain, 500);
	const mult = Math.min(10, Math.max(1, Number(b.mult) || 1));
	const medal = ["Gold", "Silver", "Bronze", "No medal"].includes(String(b.medal)) ? String(b.medal) : "No medal";
	if (!name || score === null || wrecked === null || chain === null) return null;
	return { name, score, wrecked, chain, mult: Math.round(mult * 100) / 100, crashbreaker: !!b.crashbreaker, medal, build: String(b.build ?? "").slice(0, 60) };
}

worker.webhook("score", {
	title: "Crash Junction score",
	description: "Saves a finished Crash Junction run into the high scores database.",
	execute: async (events, context) => {
		for (const event of events) {
			const run = parseRun(event.body, event.rawBody);
			if (!run) { console.log("Ignored invalid score payload", event.rawBody?.slice(0, 200)); continue; }
			await context.notion.pages.create({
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
			console.log(`Saved ${run.name} ${run.score}`);
		}
	},
});
