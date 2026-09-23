import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { fileURLToPath } from "node:url";
import { dirname, extname, join } from "node:path";
import { readFileSync } from "node:fs";
import { seedOwnerIfEmpty } from "./db/seed-owner.js";

// <api-imports>
import admin_access_get_0 from "./api/admin/access/GET";
import admin_access_post_1 from "./api/admin/access/POST";
import admin_admin_auth_post_2 from "./api/admin/admin-auth/POST";
import admin_aircraft_get_3 from "./api/admin/aircraft/GET";
import admin_aircraft_post_4 from "./api/admin/aircraft/POST";
import admin_aircraft_id_delete_5 from "./api/admin/aircraft/[id]/DELETE";
import admin_aircraft_id_put_6 from "./api/admin/aircraft/[id]/PUT";
import admin_planner_auth_post_7 from "./api/admin/planner-auth/POST";
import admin_planning_history_get_8 from "./api/admin/planning-history/GET";
import admin_planning_report_post_9 from "./api/admin/planning-report/POST";
import admin_records_archive_get_10 from "./api/admin/records-archive/GET";
import admin_report_post_11 from "./api/admin/report/POST";
import admin_tasks_get_12 from "./api/admin/tasks/GET";
import admin_tasks_post_13 from "./api/admin/tasks/POST";
import admin_tasks_id_delete_14 from "./api/admin/tasks/[id]/DELETE";
import admin_tasks_id_put_15 from "./api/admin/tasks/[id]/PUT";
import admin_users_get_16 from "./api/admin/users/GET";
import admin_users_post_17 from "./api/admin/users/POST";
import admin_users_id_delete_18 from "./api/admin/users/[id]/DELETE";
import admin_users_id_put_19 from "./api/admin/users/[id]/PUT";
import admin_work_orders_get_20 from "./api/admin/work-orders/GET";
import admin_work_orders_post_21 from "./api/admin/work-orders/POST";
import admin_work_orders_id_delete_22 from "./api/admin/work-orders/[id]/DELETE";
import admin_work_orders_id_put_23 from "./api/admin/work-orders/[id]/PUT";
import health_get_24 from "./api/health/GET";
import ncr_auth_post_25 from "./api/ncr/auth/POST";
import ncr_next_number_get_26 from "./api/ncr/next-number/GET";
import ncr_workflow_get_27 from "./api/ncr/workflow/GET";
import ncr_workflow_post_28 from "./api/ncr/workflow/POST";
import ncr_workflow_id_sign_put_29 from "./api/ncr/workflow/[id]/sign/PUT";
import ncr_workflow_id_supersede_post_30 from "./api/ncr/workflow/[id]/supersede/POST";
import portal_auth_post_31 from "./api/portal/auth/POST";
import reports_inventory_get_32 from "./api/reports/inventory/GET";
import reports_ncr_form_post_33 from "./api/reports/ncr-form/POST";
import reports_ncr_log_get_34 from "./api/reports/ncr-log/GET";
import reports_qa_ncr_get_35 from "./api/reports/qa-ncr/GET";
import reports_qa_task_approvals_get_36 from "./api/reports/qa-task-approvals/GET";
import reports_rec_ncr_get_37 from "./api/reports/rec-ncr/GET";
import reports_receiving_inspection_get_38 from "./api/reports/receiving-inspection/GET";
import reports_qa_activities_get from "./api/reports/qa-activities/GET";
import timesheet_get_39 from "./api/timesheet/GET";
import timesheet_active_get_40 from "./api/timesheet/active/GET";
import timesheet_clock_in_post_41 from "./api/timesheet/clock-in/POST";
import timesheet_clock_out_post_42 from "./api/timesheet/clock-out/POST";
import timesheet_pivot_get_43 from "./api/timesheet/pivot/GET";
import timesheet_pivot_wo_get from "./api/timesheet/pivot-wo/GET";
import timesheet_tech_log_get_44 from "./api/timesheet/tech-log/GET";
// </api-imports>
import { seoRoutes } from "../lib/seo-routes";
import {
	loadAdSenseRuntimeConfig,
	resolveAdSenseTextFile,
	type AdSenseRuntimeConfig,
} from "./adsense-manifest";
import { loadIndexNowKey } from "./indexnow-key";
import { isSystemHost } from "./seo-host";
import { llmsTxtHandler } from "./llms-txt";

export interface SsrRenderResult {
	html: string;
	head: string;
	status: number;
	redirect?: string;
}

export function registerAdSenseTextRoutes(app: Express, config: AdSenseRuntimeConfig): void {
	app.get("/ads.txt", (_req, res) => {
		const content = resolveAdSenseTextFile(config, "adsTxt");
		if (content === null) {
			res
				.status(404)
				.type("text/plain")
				.set("Cache-Control", "no-cache")
				.send("Not found\n");
			return;
		}
		res.type("text/plain").set("Cache-Control", "no-cache").send(content);
	});

	app.get("/app-ads.txt", (_req, res) => {
		const content = resolveAdSenseTextFile(config, "appAdsTxt");
		if (content === null) {
			res
				.status(404)
				.type("text/plain")
				.set("Cache-Control", "no-cache")
				.send("Not found\n");
			return;
		}
		res.type("text/plain").set("Cache-Control", "no-cache").send(content);
	});
}

export function renderSsrDocument(
	template: string,
	result: Pick<SsrRenderResult, "head" | "html">,
	adSenseConfig: Pick<AdSenseRuntimeConfig, "scriptHtml">,
): string {
	const head = [result.head, adSenseConfig.scriptHtml].filter(Boolean).join("\n");
	return template
		.replace("<!--app-head-->", () => head)
		.replace("<!--app-html-->", () => result.html);
}

function normalizeCommerceApiBaseUrlEnv() {
	if (process.env.GODADDY_API_BASE_URL) return;
	const hostOnly = process.env.VITE_GODADDY_API_HOST;
	if (!hostOnly) return;
	const normalizedHost = hostOnly.replace(/^https?:\/\//, "").trim();
	if (!normalizedHost) return;
	process.env.GODADDY_API_BASE_URL = `https://${normalizedHost}`;
}

normalizeCommerceApiBaseUrlEnv();

const app = express();

// Honour x-forwarded-* from the load balancer so req.protocol/req.hostname
// reflect the public-facing values. Express-maintained parsing respects the
// existing trust-proxy config; direct header reads would let a client spoof
// the sitemap origin in robots.txt.
app.set("trust proxy", true);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// <api-registrations>
app.get("/api/admin/access", admin_access_get_0);
app.post("/api/admin/access", admin_access_post_1);
app.post("/api/admin/admin-auth", admin_admin_auth_post_2);
app.get("/api/admin/aircraft", admin_aircraft_get_3);
app.post("/api/admin/aircraft", admin_aircraft_post_4);
app.delete("/api/admin/aircraft/:id", admin_aircraft_id_delete_5);
app.put("/api/admin/aircraft/:id", admin_aircraft_id_put_6);
app.post("/api/admin/planner-auth", admin_planner_auth_post_7);
app.get("/api/admin/planning-history", admin_planning_history_get_8);
app.post("/api/admin/planning-report", admin_planning_report_post_9);
app.get("/api/admin/records-archive", admin_records_archive_get_10);
app.post("/api/admin/report", admin_report_post_11);
app.get("/api/admin/tasks", admin_tasks_get_12);
app.post("/api/admin/tasks", admin_tasks_post_13);
app.delete("/api/admin/tasks/:id", admin_tasks_id_delete_14);
app.put("/api/admin/tasks/:id", admin_tasks_id_put_15);
app.get("/api/admin/users", admin_users_get_16);
app.post("/api/admin/users", admin_users_post_17);
app.delete("/api/admin/users/:id", admin_users_id_delete_18);
app.put("/api/admin/users/:id", admin_users_id_put_19);
app.get("/api/admin/work-orders", admin_work_orders_get_20);
app.post("/api/admin/work-orders", admin_work_orders_post_21);
app.delete("/api/admin/work-orders/:id", admin_work_orders_id_delete_22);
app.put("/api/admin/work-orders/:id", admin_work_orders_id_put_23);
app.get("/api/health", health_get_24);
app.post("/api/ncr/auth", ncr_auth_post_25);
app.get("/api/ncr/next-number", ncr_next_number_get_26);
app.get("/api/ncr/workflow", ncr_workflow_get_27);
app.post("/api/ncr/workflow", ncr_workflow_post_28);
app.put("/api/ncr/workflow/:id/sign", ncr_workflow_id_sign_put_29);
app.post("/api/ncr/workflow/:id/supersede", ncr_workflow_id_supersede_post_30);
app.post("/api/portal/auth", portal_auth_post_31);
app.get("/api/reports/inventory", reports_inventory_get_32);
app.post("/api/reports/ncr-form", reports_ncr_form_post_33);
app.get("/api/reports/ncr-log", reports_ncr_log_get_34);
app.get("/api/reports/qa-ncr", reports_qa_ncr_get_35);
app.get("/api/reports/qa-task-approvals", reports_qa_task_approvals_get_36);
app.get("/api/reports/rec-ncr", reports_rec_ncr_get_37);
app.get("/api/reports/receiving-inspection", reports_receiving_inspection_get_38);
app.get("/api/reports/qa-activities", reports_qa_activities_get);
app.get("/api/timesheet", timesheet_get_39);
app.get("/api/timesheet/active", timesheet_active_get_40);
app.post("/api/timesheet/clock-in", timesheet_clock_in_post_41);
app.post("/api/timesheet/clock-out", timesheet_clock_out_post_42);
app.get("/api/timesheet/pivot", timesheet_pivot_get_43);
app.get("/api/timesheet/pivot-wo", timesheet_pivot_wo_get);
app.get("/api/timesheet/tech-log", timesheet_tech_log_get_44);
// </api-registrations>

// Seed a default admin account if the users table is empty (fresh deployment)
seedOwnerIfEmpty();

// Error middleware must be registered AFTER the routes it protects; Express
// only passes errors to middleware defined later in the stack.
app.use("/api", (err: unknown, req: Request, res: Response, _next: NextFunction) => {
	// Always respond JSON on /api so clients parsing response.json() don't
	// receive Express's default HTML error page for non-Error throws.
	console.error("ssr.api.error", {
		url: req.url,
		error: err instanceof Error ? err.stack : String(err),
	});
	res.status(500).json({ error: "Internal server error" });
});

function baseUrl(req: Request): string {
	return `${req.protocol}://${req.hostname}`;
}

function escapeXml(s: string): string {
	return s.replace(/[&<>"']/g, (c) =>
		({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
	);
}

app.get("/robots.txt", (req, res) => {
	if (isSystemHost(req)) {
		res
			.type("text/plain")
			.set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host")
			.send("User-agent: *\nDisallow: /\n");
		return;
	}
	const base = baseUrl(req);
	const body = [
		"User-agent: *",
		"Allow: /",
		"",
		`Sitemap: ${base}/sitemap.xml`,
		"",
	].join("\n");
	res.type("text/plain").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(body);
});

app.get("/sitemap.xml", (req, res) => {
	if (isSystemHost(req)) {
		const empty = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>\n`;
		res.type("application/xml").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(empty);
		return;
	}
	const base = baseUrl(req);
	const urls = seoRoutes
		.filter((r) => typeof r.path === "string" && r.path.startsWith("/"))
		.map((r) => {
			const loc = `${base}${r.path}`;
			const parts = [`    <loc>${escapeXml(loc)}</loc>`];
			if (r.lastmod) parts.push(`    <lastmod>${escapeXml(r.lastmod)}</lastmod>`);
			if (r.changefreq) parts.push(`    <changefreq>${r.changefreq}</changefreq>`);
			if (r.priority !== undefined)
				parts.push(`    <priority>${r.priority.toFixed(1)}</priority>`);
			return `  <url>\n${parts.join("\n")}\n  </url>`;
		})
		.join("\n");
	const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
	res.type("application/xml").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(body);
});

app.get("/llms.txt", llmsTxtHandler);

if (import.meta.env.PROD) {
	const __dirname = dirname(fileURLToPath(import.meta.url));
	const clientDir = join(__dirname, "client");
	const adSenseRuntimeConfig = loadAdSenseRuntimeConfig(__dirname);
	const indexNowKey = loadIndexNowKey(__dirname);

	registerAdSenseTextRoutes(app, adSenseRuntimeConfig);

	if (indexNowKey !== null) {
		app.get(`/${indexNowKey}.txt`, (_req, res) => {
			res.type("text/plain").set("Cache-Control", "public, max-age=86400").send(indexNowKey);
		});
	}

	app.use(
		express.static(clientDir, {
			index: false,
			setHeaders(res, filePath) {
				res.set(
					"Cache-Control",
					filePath.includes("/assets/")
						? "public, max-age=31536000, immutable"
						: "no-cache",
				);
			},
		}),
	);

	app.use((_req, res, next) => {
		res.set("Cache-Control", "no-cache");
		next();
	});

	let template: string;
	try {
		template = readFileSync(join(clientDir, "index.html"), "utf-8");
	} catch (err) {
		console.error("ssr.template.load-failed", {
			path: join(clientDir, "index.html"),
			error: err instanceof Error ? err.message : String(err),
		});
		process.exit(1);
	}
	if (!template.includes("<!--app-head-->") || !template.includes("<!--app-html-->")) {
		// Fail fast at boot, same as a template load failure above: without
		// markers, every .replace() call on the render path is a no-op and we
		// would serve a shell with no <head> content and no rendered body on
		// every request. Preferring process.exit over a degraded mode ensures
		// an operator notices and fixes the build rather than serving broken
		// SEO-invisible pages indefinitely.
		console.error("ssr.template.markers-missing", {
			hasHead: template.includes("<!--app-head-->"),
			hasHtml: template.includes("<!--app-html-->"),
		});
		process.exit(1);
	}
	const fallbackShell = template
		.replace("<!--app-head-->", "")
		.replace("<!--app-html-->", "");

	// Resolve the SSR module once into a stable render function. A failed
	// load is unrecoverable at runtime - exiting lets the container
	// scheduler restart with a clean slate rather than leaving the server
	// to serve silent 503s indefinitely against a single startup log.
	let renderFn: ((url: string, siteOrigin?: string) => Promise<SsrRenderResult>) | null = null;
	const SSR_MODULE_LOAD_TIMEOUT_MS = 30_000;
	const loadTimeout = setTimeout(() => {
		if (renderFn !== null) return;
		console.error("ssr.module.load-timeout", {
			timeoutMs: SSR_MODULE_LOAD_TIMEOUT_MS,
		});
		process.exit(1);
	}, SSR_MODULE_LOAD_TIMEOUT_MS);
	loadTimeout.unref();
	import("../entry-server").then(
		(mod) => {
			clearTimeout(loadTimeout);
			renderFn = mod.render;
		},
		(err) => {
			clearTimeout(loadTimeout);
			console.error("ssr.module.load-failed", {
				error: err instanceof Error ? err.stack : String(err),
			});
			process.exit(1);
		},
	);

	app.get(/.*/, async (req, res, next) => {
		if (req.method !== "GET") return next();
		if (req.path.startsWith("/api")) return next();
		if (extname(req.path)) return next();
		const sendFallback = () =>
			res
				.status(503)
				.set("Content-Type", "text/html; charset=utf-8")
				.set("Cache-Control", "no-store")
				.send(fallbackShell);
		if (renderFn === null) {
			// Module not yet resolved; fall back without logging to avoid startup
			// noise before the first render is even possible. A terminal load
			// failure (import reject or 30s timeout) process.exit(1)s from the
			// loader above, so this branch is only the brief warmup window.
			return sendFallback();
		}
		try {
			const result = await renderFn(
				req.url,
				`${req.protocol}://${req.hostname}`,
			);
			if (result.redirect) {
				// Redirect thrown from a loader/action surfaces as a Response.
				// Forward it so the browser actually navigates to the new URL
				// instead of seeing an empty shell with a stale status.
				res.redirect(result.status, result.redirect);
				return;
			}
			if (!result.html) {
				// A non-redirect Response was thrown from a loader (e.g.
				// `throw new Response(null, { status: 404 })`). renderToString
				// produced no markup, so we have a real status but no body.
				// Log so the case is observable in ops dashboards, and mark
				// no-store so CDNs don't cache an empty page as a valid hit.
				// User-visible 404 / error pages should come from a route
				// errorElement, not from this fallback path.
				console.error("ssr.render.error-response", {
					url: req.url,
					status: result.status,
				});
				res
					.status(result.status)
					.set("Content-Type", "text/html; charset=utf-8")
					.set("Cache-Control", "no-store")
					.send(fallbackShell);
				return;
			}
			// Per-host SEO injection. System URLs get a noindex meta so
			// crawlers drop them from the index over time; customer-attached
			// hosts get a self-canonical link so search engines treat them
			// as authoritative for the rendered content.
			const seoHead = isSystemHost(req)
				? `<meta name="robots" content="noindex,nofollow">`
				: `<link rel="canonical" href="${escapeXml(`${req.protocol}://${req.hostname}${req.path}`)}">`;
			// Function replacements disable String.replace's $-special sequences
			// ($&, $', $`, $$) so user-authored titles / JSON-LD like
			// "Save $& today" insert literally instead of being interpolated.
			const out = renderSsrDocument(
				template,
				{ ...result, head: seoHead + result.head },
				adSenseRuntimeConfig,
			);
			res
				.status(result.status)
				.set("Content-Type", "text/html; charset=utf-8")
				.set("Cache-Control", "no-cache")
				.send(out);
		} catch (err) {
			// 503 surfaces the failure in CDN/monitoring without caching a broken
			// page as success. console.error (not warn) puts it at the right log
			// level for the observability pipeline to alert on.
			console.error("ssr.render.failed", {
				url: req.url,
				// Log the full stack — React's renderToString annotates it with
				// the failing component's call tree, which the message alone
				// discards.
				error: err instanceof Error ? err.stack : String(err),
			});
			sendFallback();
		}
	});

	const shutdown = async (signal: string) => {
		console.log(`Got ${signal}, shutting down gracefully...`);
		// Scope the ERR_MODULE_NOT_FOUND suppression to the import() only.
		// A closeConnection() failure that happens to carry the same code
		// (unlikely but possible for wrapped errors) must not be silently
		// swallowed - it indicates a real db-close failure worth logging.
		let mod: { closeConnection?: () => Promise<void> | void } | null = null;
		try {
			const dbClient = "./db/client" + ".js";
			// Source-literal optional module path; no request, environment, or user input reaches import().
			// eslint-disable-next-line no-unsanitized/method
			mod = await import(/* @vite-ignore */ dbClient);
		} catch (error: unknown) {
			const code = (error as { code?: string } | null)?.code;
			if (code !== "ERR_MODULE_NOT_FOUND") {
				console.error("ssr.shutdown.db-import-failed", {
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		if (mod && typeof mod.closeConnection === "function") {
			try {
				await mod.closeConnection();
				console.log("Database connections closed");
			} catch (error: unknown) {
				console.error("ssr.shutdown.db-close-failed", {
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		process.exit(0);
	};

	(["SIGTERM", "SIGINT"] as const).forEach((signal) => {
		process.once(signal, () => {
			void shutdown(signal);
		});
	});

	const rawPort = process.env.PORT || "3000";
	const port = parseInt(rawPort, 10);
	if (!Number.isInteger(port) || port <= 0 || port > 65535) {
		// parseInt("abc") returns NaN; passing that to app.listen throws
		// synchronously before the server.on("error") handler below can catch
		// it. Fail fast with an actionable log rather than a cryptic crash.
		console.error("ssr.server.invalid-port", { rawPort });
		process.exit(1);
	}
	const host = process.env.HOST || "0.0.0.0";
	const server = app.listen(port, host, () => {
		console.log(`Server listening on http://${host}:${port}`);
	});
	server.on("error", (err: NodeJS.ErrnoException) => {
		console.error("ssr.server.listen-failed", {
			port,
			host,
			code: err.code,
			error: err.message,
		});
		process.exit(1);
	});
}

export default app;
