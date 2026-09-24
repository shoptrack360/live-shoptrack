# SECURITY.md — Live-ShopTrack Security Hardening

_Last updated: 2026-09-24_

---

## HTTP Security Headers (helmet.js)

All responses pass through `src/server/middleware/security.ts` which applies:

| Header | Value |
|---|---|
| `Content-Security-Policy` | `default-src 'self'`; scripts/styles/fonts/images scoped; Looker Studio iframes allowed via `frame-src`; `upgrade-insecure-requests` enforced |
| `X-Frame-Options` | `DENY` (belt-and-suspenders alongside CSP `frame-ancestors 'none'`) |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()` |
| `X-DNS-Prefetch-Control` | `off` |
| `X-Permitted-Cross-Domain-Policies` | `none` |

---

## CORS Policy

Origin whitelist enforced via `cors` middleware (`src/server/middleware/security.ts`):

- `https://*.live-shoptrack.com` — all subdomains
- `https://live-shoptrack.com` — apex domain
- `http://localhost:*` / `http://127.0.0.1:*` — local development only

All other origins receive a `403` preflight rejection. Credentials are allowed (`credentials: true`). Preflight responses are cached for 10 minutes (`maxAge: 600`).

---

## Input Sanitization (express-validator)

All `POST` and `PUT` endpoints that accept user input run through validation chains defined in `src/server/middleware/sanitize.ts`:

- **Auth endpoints** (`/api/portal/auth`, `/api/ncr/auth`, `/api/admin/admin-auth`, `/api/tenant-admin/auth`): username trimmed + stripped of control characters (max 80 chars); passcode trimmed (max 200 chars).
- **User management** (`/api/admin/users`): role validated against enum `['admin','qa','tech','receiving']`; passcode minimum 6 chars; all string fields stripped of HTML control characters.
- **Tenant management** (`/api/tenant-admin/tenants`): slug validated against `/^[a-z0-9-]{2,80}$/`; plan validated against enum; name max 120 chars.
- **Onboarding** (`/api/onboarding/register`): all fields above plus email validated with `isEmail()` + `normalizeEmail()`.

Validation failures return `400 VALIDATION_ERROR` with a structured `details` array — never a 500.

---

## Rate Limiting & Brute-Force Protection

Implemented in `src/server/middleware/rate-limit.ts` using `express-rate-limit` (pure JS, Alpine-safe):

- **Auth limiter**: 10 requests / 15 minutes per IP — applied to all auth endpoints.
- **API limiter**: 300 requests / minute per IP — applied to all `/api/*` routes.
- **Onboarding registration**: also gated behind the auth limiter to prevent tenant-creation abuse.

Account lockout: 5 consecutive failed auth attempts triggers a 15-minute lock. Tracked in `users.failed_attempts` + `users.locked_until`. Master key bypass is unaffected.

---

## Request ID Correlation

Every HTTP response carries `X-Request-ID` (UUID v4). If the incoming request already has an `X-Request-ID` header (e.g. from a load balancer or upstream proxy), that value is forwarded. This allows end-to-end log correlation across the load balancer, Express, and any downstream services.

---

## Authentication Architecture

- **Shop-floor users**: bcrypt cost factor 12 (`bcryptjs` — pure JS, Alpine-safe). Startup migration re-hashes any plain-text legacy passcodes.
- **Master key bypass**: `OWNER_USERNAME` / `OWNER_PASSCODE` secrets — plain-text compare, no bcrypt. Secrets must have no leading/trailing whitespace.
- **Super-admins**: completely separate `super_admins` table — no role escalation from shop-floor `users` is possible.
- **Module sessions**: per-module `sessionStorage` keys; portal username pre-filled read-only.

---

## Secrets Management

All secrets are backend-only — never exposed to the frontend bundle. Accessed via `getSecret()` from `#airo/secrets`.

| Secret | Purpose |
|---|---|
| `OWNER_USERNAME` | Master key bypass username |
| `OWNER_PASSCODE` | Master key bypass passcode |
| `DATASTREAM_BEARER_TOKEN` | BigQuery DataStream webhook auth |
| `DATASTREAM_WEBHOOK_SECRET` | DataStream HMAC verification |
| `GCP_SERVICE_ACCOUNT_JSON` | GCP service account for BigQuery REST API |
| `PLANNING_REPORT_EMAIL` | Recipient for daily planning reports |

---

## Audit Log

All authentication events and admin mutations are recorded in the `audit_log` table via `logAudit()` (fire-and-forget, never blocks a request). Fields: `username`, `action`, `entity_type`, `entity_id`, `old_value`, `new_value`, `ip_address`, `created_at`. Viewable in the Admin panel (paginated, 60s auto-refresh) and the Tenant Admin audit drawer.

---

## Known Limitations / Future Work

- Tenant middleware resolves tenant context but query-level `tenant_id` filtering is not yet enforced on all endpoints — full row-level isolation is planned post-Items 6–7.
- No WAF or DDoS protection at the application layer — rely on platform-level protections.
- No automated secret rotation — `DATASTREAM_BEARER_TOKEN` should be rotated periodically.
