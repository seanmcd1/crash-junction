// Agent tools for the Crash Junction Builder (a Notion custom agent).
// They let the agent read the game's code and ship a change to GitHub
// using this worker's GITHUB_TOKEN, so the agent needs no GitHub connection of its own.
import { Worker } from "@notionhq/workers";
import { j } from "@notionhq/workers/schema-builder";
import * as acorn from "acorn";

const REPO = "seanmcd1/crash-junction";
const BRANCH = "main";
const GAME = "index.html";
const PAGES_URL = "https://seanmcd1.github.io/crash-junction";

async function gh(path: string, init: RequestInit = {}) {
	const token = process.env.GITHUB_TOKEN;
	if (!token) throw new Error("GITHUB_TOKEN is not set on the worker.");
	const r = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
		...init,
		headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "crash-junction-builder", "X-GitHub-Api-Version": "2022-11-28", ...(init.headers || {}) },
	});
	if (!r.ok) throw new Error(`GitHub ${init.method || "GET"} ${path} → ${r.status}: ${(await r.text()).slice(0, 300)}`);
	return r;
}
async function readFile(path: string): Promise<string> {
	const r = await gh(`contents/${path}?ref=${BRANCH}`, { headers: { Accept: "application/vnd.github.raw+json" } });
	return r.text();
}
const numbered = (lines: string[], from: number, to: number) =>
	lines.slice(from, to).map((l, i) => `${String(from + i + 1).padStart(5)}| ${l}`).join("\n");

function checkGame(html: string): string | null {
	const m = html.match(/<script type="module">([\s\S]*)<\/script>/);
	if (!m) return "The <script type=\"module\"> block is missing.";
	try { acorn.parse(m[1], { ecmaVersion: "latest", sourceType: "module" }); }
	catch (e: any) {
		const line = html.slice(0, html.indexOf(m[1])).split("\n").length + (e.loc?.line ?? 1) - 1;
		return `JavaScript syntax error near index.html line ${line}: ${e.message}`;
	}
	for (const must of ["function checkVersion", "const SCORE_URL", "const GLOBAL_LB_URL", "crashjunction.lb.v1"])
		if (!html.includes(must)) return `Required code was removed: ${must}`;
	return null;
}

export function registerGameTools(worker: Worker) {
	worker.tool("searchGameCode", {
		title: "Search Crash Junction code",
		description: "Find text in the game's index.html on GitHub. Returns each match with surrounding lines and line numbers. Use it to locate the code to change and copy exact text for shipGameChange.",
		schema: j.object({
			query: j.string().describe("Text to look for, case-insensitive, e.g. 'TYPES = {' or 'function involve'"),
			contextLines: j.number().describe("Lines of context around each match (default 15, max 60)").nullable(),
		}),
		execute: async ({ query, contextLines }) => {
			const lines = (await readFile(GAME)).split("\n");
			const ctx = Math.min(60, Math.max(0, contextLines ?? 15));
			const q = query.toLowerCase();
			const hits = lines.map((l, i) => (l.toLowerCase().includes(q) ? i : -1)).filter(i => i >= 0).slice(0, 8);
			if (!hits.length) return `No matches for "${query}" in ${GAME} (${lines.length} lines).`;
			return hits.map(i => `--- match at line ${i + 1} ---\n${numbered(lines, Math.max(0, i - ctx), Math.min(lines.length, i + ctx + 1))}`).join("\n\n");
		},
	});

	worker.tool("readGameLines", {
		title: "Read Crash Junction code lines",
		description: "Read a range of lines (up to 400) from the game's index.html on GitHub, with line numbers. Also reads CLAUDE.md when file is 'CLAUDE.md'.",
		schema: j.object({
			startLine: j.number().describe("First line, starting at 1"),
			endLine: j.number().describe("Last line (at most startLine + 399)"),
			file: j.string().describe("'index.html' (default) or 'CLAUDE.md'").nullable(),
		}),
		execute: async ({ startLine, endLine, file }) => {
			const path = file === "CLAUDE.md" ? "CLAUDE.md" : GAME;
			const lines = (await readFile(path)).split("\n");
			const a = Math.max(1, Math.floor(startLine)), b = Math.min(lines.length, Math.floor(endLine), a + 399);
			return `${path}: lines ${a}-${b} of ${lines.length}\n${numbered(lines, a - 1, b)}`;
		},
	});

	worker.tool("shipGameChange", {
		title: "Ship a Crash Junction change",
		description: "Apply exact find-and-replace edits to the game's index.html, check the JavaScript still parses, bump version.json and commit both to main in one commit. GitHub Pages then redeploys and every embedded copy reloads itself. Nothing is committed if any edit fails or the check fails.",
		schema: j.object({
			title: j.string().describe("The card title; used for the version title and commit message"),
			edits: j.array(j.object({
				find: j.string().describe("Exact existing text from index.html. It must appear exactly once, so include enough surrounding lines to make it unique."),
				replace: j.string().describe("The new text that replaces it"),
			})).describe("Edits, applied in order"),
		}),
		execute: async ({ title, edits }) => {
			const ref = (await (await gh(`git/ref/heads/${BRANCH}`)).json()) as { object: { sha: string } };
			const parent = ref.object.sha;
			let html = await readFile(GAME);
			for (const [i, e] of edits.entries()) {
				const count = html.split(e.find).length - 1;
				if (count !== 1) return `FAILED: edit ${i + 1} not applied, because its find text appears ${count} times (it must appear exactly once). Nothing was committed.`;
				html = html.replace(e.find, () => e.replace);
			}
			const problem = checkGame(html);
			if (problem) return `FAILED: ${problem} Nothing was committed.`;
			let prev = "v0";
			try { prev = JSON.parse(await readFile("version.json")).version || "v0"; } catch { }
			const version = `v${(parseInt(String(prev).replace(/\D/g, ""), 10) || 0) + 1}`;
			const versionJson = JSON.stringify({ version, title, builtAt: new Date().toISOString() }, null, 2) + "\n";
			const baseTree = ((await (await gh(`git/commits/${parent}`)).json()) as { tree: { sha: string } }).tree.sha;
			const tree = (await (await gh("git/trees", { method: "POST", body: JSON.stringify({ base_tree: baseTree, tree: [
				{ path: GAME, mode: "100644", type: "blob", content: html },
				{ path: "version.json", mode: "100644", type: "blob", content: versionJson },
			] }) })).json()) as { sha: string };
			const commit = (await (await gh("git/commits", { method: "POST", body: JSON.stringify({ message: `${version}: ${title}`, tree: tree.sha, parents: [parent] }) })).json()) as { sha: string };
			await gh(`git/refs/heads/${BRANCH}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
			return `SHIPPED ${version}. Commit: https://github.com/${REPO}/commit/${commit.sha} . Live in about a minute; embedded copies reload themselves.`;
		},
	});

	worker.tool("waitUntilLive", {
		title: "Wait until Crash Junction is live",
		description: "After shipping, check GitHub Pages until it serves the given version (waits up to about 50 seconds per call). Returns LIVE when players can see it, or NOT YET with the version currently served. Call it again if it says NOT YET.",
		schema: j.object({
			version: j.string().describe("The version returned by shipGameChange, e.g. v4"),
		}),
		execute: async ({ version }) => {
			let seen = "unknown";
			for (let i = 0; i < 10; i++) {
				try {
					const r = await fetch(`${PAGES_URL}/version.json?t=${Date.now()}`, { cache: "no-store" } as RequestInit);
					if (r.ok) { seen = String(((await r.json()) as { version?: string }).version); if (seen === version) return `LIVE ${version} at ${PAGES_URL}/`; }
				} catch { }
				await new Promise(res => setTimeout(res, 5000));
			}
			return `NOT YET: GitHub Pages is still serving ${seen}. Call waitUntilLive again.`;
		},
	});
}
