import type { Request, Response } from "express";
import { type SeoRoute, seoRoutes } from "../lib/seo-routes";
import { isSystemHost } from "./seo-host";

export interface SitemapSource {
	name: string;
	entries(signal?: AbortSignal): Promise<SeoRoute[]>;
}

export const SITEMAP_SOURCE_TIMEOUT_MS = 3000;
export const SITEMAP_MAX_URLS = 50000;

const LOG_ORIGINS = {
	staticRoutes: "static-routes",
	sitemapSource: "sitemap-source",
} as const;
const MAX_PATH_LENGTH = 2048;

function hasUnsafePathChar(path: string): boolean {
	for (const char of path) {
		const code = char.charCodeAt(0);
		if (code <= 0x1f || code === 0x7f || /\s/.test(char)) return true;
	}
	return false;
}
const CHANGEFREQS: ReadonlySet<unknown> = new Set(["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"]);

const FAILURE_STAGES = {
	load: "load",
	entries: "entries",
	result: "result",
} as const;
type FailureStage = (typeof FAILURE_STAGES)[keyof typeof FAILURE_STAGES];

const LOGGED_ERROR_CLASSES: ReadonlySet<string> = new Set([
	"Error",
	"TypeError",
	"RangeError",
	"SyntaxError",
	"ReferenceError",
	"URIError",
	"EvalError",
	"AggregateError",
	"AbortError",
	"ZodError",
]);

class SitemapSourceLoadError extends Error {
	constructor(cause: unknown) {
		super("sitemap source failed to load", { cause });
	}
}

function loggedErrorClass(err: unknown): string {
	return err instanceof Error && LOGGED_ERROR_CLASSES.has(err.name) ? err.name : "other";
}

function logSourceFailure(stage: FailureStage, errorClass: string): void {
	console.error("ssr.sitemap.source-failed", { origin: LOG_ORIGINS.sitemapSource, stage, errorClass });
}

type SitemapSourceModule = Record<string, unknown>;

export function sitemapSourcesFromModules(
	loaders: Record<string, () => Promise<SitemapSourceModule>>,
): SitemapSource[] {
	return Object.entries(loaders).map(([file, load]) => ({
		name: file,
		entries: async (signal?: AbortSignal) => {
			const mod = await load().catch((cause: unknown) => {
				throw new SitemapSourceLoadError(cause);
			});
			const source = mod.default as Partial<SitemapSource> | null | undefined;
			if (typeof source !== "object" || source === null || typeof source.entries !== "function") {
				console.error("ssr.sitemap.source-invalid", { origin: LOG_ORIGINS.sitemapSource });
				return [];
			}
			return source.entries(signal);
		},
	}));
}

const sitemapSources: SitemapSource[] = sitemapSourcesFromModules(
	import.meta.glob<SitemapSourceModule>("./sitemap-sources/*.ts"),
);

function isValidPath(path: unknown): path is string {
	return (
		typeof path === "string" &&
		path.startsWith("/") &&
		!path.startsWith("//") &&
		path.length <= MAX_PATH_LENGTH &&
		!hasUnsafePathChar(path)
	);
}

function isValidPriority(priority: unknown): priority is number {
	return typeof priority === "number" && Number.isFinite(priority) && priority >= 0 && priority <= 1;
}

function isValidLastmod(lastmod: unknown): lastmod is string {
	return typeof lastmod === "string" && !Number.isNaN(Date.parse(lastmod));
}

function toSitemapRoute(entry: unknown): { route: SeoRoute; fieldsDropped: number } | null {
	if (typeof entry !== "object" || entry === null) return null;
	const { path, priority, changefreq, lastmod } = entry as Record<string, unknown>;
	if (!isValidPath(path)) return null;
	const route: SeoRoute = { path };
	let fieldsDropped = 0;
	if (priority !== undefined) {
		if (isValidPriority(priority)) route.priority = priority;
		else fieldsDropped++;
	}
	if (changefreq !== undefined) {
		if (CHANGEFREQS.has(changefreq)) route.changefreq = changefreq as SeoRoute["changefreq"];
		else fieldsDropped++;
	}
	if (lastmod !== undefined) {
		if (isValidLastmod(lastmod)) route.lastmod = lastmod;
		else fieldsDropped++;
	}
	return { route, fieldsDropped };
}

function runSource(source: SitemapSource): Promise<unknown[]> {
	const controller = new AbortController();
	return new Promise<unknown[]>((resolve) => {
		const timer = setTimeout(() => {
			controller.abort();
			console.error("ssr.sitemap.source-timeout", {
				origin: LOG_ORIGINS.sitemapSource,
				timeoutMs: SITEMAP_SOURCE_TIMEOUT_MS,
			});
			resolve([]);
		}, SITEMAP_SOURCE_TIMEOUT_MS);
		timer.unref();
		Promise.resolve()
			.then(() => source.entries(controller.signal))
			.then(
				(entries: unknown) => {
					if (controller.signal.aborted) return;
					clearTimeout(timer);
					if (!Array.isArray(entries)) {
						logSourceFailure(FAILURE_STAGES.result, "none");
						resolve([]);
						return;
					}
					resolve(entries);
				},
				(err: unknown) => {
					if (controller.signal.aborted) return;
					clearTimeout(timer);
					if (err instanceof SitemapSourceLoadError) logSourceFailure(FAILURE_STAGES.load, loggedErrorClass(err.cause));
					else logSourceFailure(FAILURE_STAGES.entries, loggedErrorClass(err));
					resolve([]);
				},
			);
	});
}

export async function collectSitemapRoutes(
	staticRoutes: SeoRoute[],
	sources: SitemapSource[] = sitemapSources,
): Promise<SeoRoute[]> {
	const sourceEntries = await Promise.all(sources.map(runSource));
	const groups = [
		{ origin: LOG_ORIGINS.staticRoutes, entries: staticRoutes as unknown[] },
		...sourceEntries.map((entries) => ({ origin: LOG_ORIGINS.sitemapSource, entries })),
	];
	const routes: SeoRoute[] = [];
	const seen = new Set<string>();
	for (const { origin, entries } of groups) {
		let dropped = 0;
		let fieldsDropped = 0;
		for (const entry of entries) {
			const result = toSitemapRoute(entry);
			if (result === null) {
				dropped++;
				continue;
			}
			fieldsDropped += result.fieldsDropped;
			if (seen.has(result.route.path)) continue;
			seen.add(result.route.path);
			routes.push(result.route);
		}
		if (dropped > 0) console.warn("ssr.sitemap.entries-dropped", { origin, dropped });
		if (fieldsDropped > 0) console.warn("ssr.sitemap.fields-dropped", { origin, dropped: fieldsDropped });
	}
	if (routes.length > SITEMAP_MAX_URLS) {
		console.warn("ssr.sitemap.truncated", { kept: SITEMAP_MAX_URLS, dropped: routes.length - SITEMAP_MAX_URLS });
	}
	return routes.slice(0, SITEMAP_MAX_URLS);
}

function escapeXml(s: string): string {
	return s.replace(/[&<>"']/g, (c) =>
		// eslint-disable-next-line security/detect-object-injection
		({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
	);
}

export async function sitemapHandler(req: Request, res: Response): Promise<void> {
	if (isSystemHost(req)) {
		const empty = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>\n`;
		res.type("application/xml").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(empty);
		return;
	}
	const base = `${req.protocol}://${req.hostname}`;
	const urls = (await collectSitemapRoutes(seoRoutes))
		.map((route) => {
			const loc = `${base}${route.path}`;
			const parts = [`    <loc>${escapeXml(loc)}</loc>`];
			if (route.lastmod) parts.push(`    <lastmod>${escapeXml(route.lastmod)}</lastmod>`);
			if (route.changefreq) parts.push(`    <changefreq>${escapeXml(route.changefreq)}</changefreq>`);
			if (route.priority !== undefined) parts.push(`    <priority>${route.priority.toFixed(1)}</priority>`);
			return `  <url>\n${parts.join("\n")}\n  </url>`;
		})
		.join("\n");
	const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
	res.type("application/xml").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(body);
}
