# Serverless migration plan

## Target architecture

- **Edge/API:** Cloudflare Workers. Preserve existing client contracts while migrating endpoints in small groups. The legacy `/api/status` route now reports non-sensitive Worker, MongoDB, and Firebase configuration status.
- **Coordination:** Durable Objects for shared, strongly consistent coordination such as rate-limit counters and idempotency coordination. They are not the chat transport in this plan.
- **Authentication:** Keep Firebase Authentication. Every protected Worker route must verify Firebase ID tokens server-side, including signature, issuer, audience/project ID, expiry, and relevant claims. Never trust a UID supplied in the request body.
- **Primary database:** Keep MongoDB initially. The confirmed staging database is `test` on Cluster0; set `MONGODB_DATABASE=test` explicitly rather than relying on the database embedded in the connection URI. Cloudflare documents using the native MongoDB Node.js driver in Workers and recommends a Durable Object holding the MongoClient for latency-sensitive persistent connections. Use the official Cloudflare guide: https://developers.cloudflare.com/workers/tutorials/connect-to-mongodb/ . Cloudflare Hyperdrive supports SQL databases, not MongoDB.
- **Secrets:** Configure `MONGODB_URI` with `wrangler secret put MONGODB_URI`; never commit connection strings or credentials. Set `FIREBASE_PROJECT_ID` as a non-secret Worker variable. Use a dedicated development/staging database for the first live probe.
- **Legacy server:** Keep it running as rollback target. Do not change production DNS until parity and cutover checks pass.

## Source inspection findings

The current root server.js is a long-lived Express/HTTP process. It loads all Mongoose models at startup, opens a Mongoose connection, starts in-process trial/subscription expiration jobs, serves static React assets, and initializes Socket.IO. It mounts auth, users, swipe, matches, chat, reports, notifications, support tickets, purchase, subscription, admin, and cron routes. The root package.json combines frontend and backend dependencies. The client initializes Firebase Auth and Realtime Database in src/firebase.js. These are migration boundaries, not code to copy wholesale into a Worker.

## Phases and acceptance gates

### Phase 0: baseline and dependency spike

1. Inventory route contracts, models, middleware order, scheduled jobs, payment/webhook flows, uploads/media, and client call sites.
2. Capture current backend/frontend test results from a clean checkout; identify skipped/TODO tests.
3. Run the Worker unit tests, then test the MongoDB Durable Object against a dedicated staging database. Verify TLS, authentication, connection limits, timeout behavior, and recovery after a transient failure. **Gate:** no database-dependent route migrates until a real staging ping passes.
4. Audit Firebase Realtime Database rules and current chat path/data shape. Confirm only matched conversation members can read/write and privileged operations remain server-controlled.

### Phase 1: Worker foundation

1. Deploy Worker in staging on a separate hostname; production origin stays unchanged.
2. Add request IDs, structured logs, bounded JSON bodies, CORS allowlist, security headers, route-level rate limiting, and consistent error responses.
3. Implement Firebase ID-token verification with Google's published signing keys and strict project/issuer/audience/expiry checks. Reject invalid or missing tokens by default. The initial `GET /api/auth/verify` route is now implemented and returns only the verified UID and email-verification boolean. `GET /api/users/me` now uses the verified UID for a read-only profile lookup.
4. Keep `/ready` dependency-aware: it verifies required configuration and performs a real MongoDB ping through the Durable Object. Firebase is currently configuration-checked only, not connectivity-checked; readiness must not be described as a full Firebase connectivity probe.

### Phase 2: migrate read-only endpoints

The legacy contract for `GET /api/users/me` is authenticated and returns the current MongoDB user after `sanitizeUser`, including computed age and `isPremium` from an active Subscription document. The model is `User` (MongoDB collection `users`), and Subscription records are stored in `subscriptions`. The existing sanitizer currently returns the full owner object, so the Worker must explicitly exclude password hashes and login IP metadata rather than reproduce that exposure.

The Worker now implements a first pass of `GET /api/users/me`: it verifies the Firebase ID token, queries only the matching UID from `test.users`, adds `age`, `id`, `isOnboardingComplete`, and `isPremium`, converts relative photo URLs to the configured CDN hostname, and excludes `password` and `lastLoginIp`. It does not yet reproduce the legacy find-or-create/link-by-email provisioning behavior or Redis cache behavior. Contract tests against representative fixture documents are still required.

Move status/profile/read-only endpoints one group at a time. Preserve response schemas and pagination. Add contract tests comparing legacy and Worker responses on fixture data.

### Phase 3: write paths and business invariants

Migrate profile updates, swipes/matches, reports, notifications, subscriptions/purchases, and admin/cron operations separately. Enforce authorization and idempotency server-side. Keep payment webhooks on tested routes with signature verification. Move cron work to Cloudflare Cron Triggers only after jobs are idempotent and safe to retry; never run scheduled work per request.

### Phase 4: chat and realtime

Keep Firebase Realtime Database listeners for realtime updates. The Worker API validates identity and membership for chat writes or credential/rule bootstrap. Define RTDB Security Rules and test cross-user access, unmatched users, blocked users, deleted matches, and stale memberships. Retire Socket.IO only after the client no longer depends on it.

### Phase 5: cutover and rollback

1. Run regression, security, load, and data-integrity tests in staging.
2. Compare read results where safe; avoid duplicate writes.
3. Canary traffic and monitor errors, latency, Mongo connection pressure, Firebase rule denials, and payment failures.
4. Keep legacy server and rollback config available through an observation window.
5. Remove old routes/dependencies/server only after verified parity and rollback expiry.

## Current branch status (2026-10-21)

### Implemented on migrate-to-serverless

- Cloudflare Worker foundation, liveness/readiness endpoints, Firebase ID-token verification, rate limiting via Durable Objects, and MongoDB Durable Object access.
- Current-user provisioning/profile reads and updates, public-profile privacy filtering, discovery/matches/swipes, likes, notifications, block/unblock, and photo ordering.
- User reports and database-backed admin report listing/detail/moderation.
- User support ticket create/list/detail/message operations and admin support ticket list/detail/reply/status operations.
- Purchase/subscription status reads with ObjectId validation and owner checks.
- Admin read APIs for user listing/detail, dashboard statistics, transaction listing, analytics summary/CSV export, payment logs, login history, and audit logs.
- Admin user creation/update/deletion/plan-update routes with database-backed role checks and superadmin restrictions.
- Staging Worker deployment is pinned to `migrate-to-serverless`; `.github/workflows/deploy-worker-staging.yml` is the canonical Worker deployment path. The legacy non-sensitive `GET /api/auth/test` diagnostic route is preserved with method checks and tests. After review fixes, staging run [39613960534](https://github.com/Univercitysingle/dating-app/actions/runs/39613960534) completed successfully, including Worker tests, staging deployment, liveness/readiness with MongoDB connectivity, anonymous-auth checks, and the route inventory smoke gate. Frontend build run [39613844004](https://github.com/Univercitysingle/dating-app/actions/runs/39613844004) also passed after the superadmin custom-token exchange change. Fixes include exchanging the Firebase custom token for an ID token in the login UI, and placing the `role` custom claim at the token root. A separate Worker test run [39613961544](https://github.com/Univercitysingle/dating-app/actions/runs/39613961544) failed against commit `18d73ae` because its test still expected the old nested claim shape. The expectation was corrected in `2a13a4e`, and issuer/audience assertions were added in `bc6e4d0`. The final standalone Worker test run [39614467062](https://github.com/Univercitysingle/dating-app/actions/runs/39614467062) passed, and the latest staging deployment [39614467420](https://github.com/Univercitysingle/dating-app/actions/runs/39614467420) also passed all Worker tests and smoke gates. Worker implementation code is deployed to the isolated staging Worker; provider end-to-end checks and the frontend Pages deployment remain outstanding.

### Still not complete / requires integration work

- **Media uploads:** Profile-photo upload/deletion uses private object storage with the existing CDN URL contract and constrained proxy. Bank-slip submission and review have been discontinued and removed from the staging API and admin UI. Pages deployment has not been triggered because its workflow is manual. Live storage upload/retrieval/deletion and CDN routing still need a live integration test.
- **Payments:** Worker routes create server-priced pending store purchases/subscriptions, encrypt `<objectId>|<price>` for the WebXPay staging redirect, validate the published callback signature by public-decrypting the signature and comparing it to the base64-decoded `payment` bytes, and settle approved/declined callbacks idempotently inside a MongoDB transaction. Tests cover valid/invalid signatures, purchase/subscription settlement, and duplicate/declined callbacks; latest code has passed Worker tests and staging deployment. Live settlement still requires `FRONTEND_URL` in GitHub Actions secrets (the latest staging workflow log showed it unset), the WebXPay dashboard callback URL set to the staging Worker `/api/webxpay/response`, and an actual sandbox transaction. `WEBXPAY_PUBLIC_KEY` and `WEBXPAY_SECRET_KEY` are present in the latest staging workflow environment, but that does not substitute for a sandbox payment. The callback has no amount field, so the signed order ID must map only to a server-created record with server-set pricing.
- **Scheduled expiration jobs:** Cloudflare Cron Triggers run the Worker expiration handler hourly in staging. The handler marks expired active subscriptions inactive and expires premium trials, while checking for another active paid subscription before downgrading a user. The job is bounded to 500 records per category per invocation. Legacy manual `/api/cron/trials` and `/api/cron/subscriptions` routes are migrated with a required `x-cron-secret` header (minimum 32 characters) and distinct scopes; requests fail closed when `CRON_SECRET` is absent. Production scheduling remains disabled until production cutover is explicitly approved.
- **Chat:** migrated `/api/chat/history/:roomId`, `/api/chat/conversations`, and `/api/chat/send` on the Worker. MongoDB access checks membership, blocks messaging when either participant blocked the other, validates room IDs, caps message size and pagination, and sends messages to the existing `chats/{roomId}/{messageId}` RTDB path using the caller's Firebase ID token so deployed rules remain authoritative. The latest staging workflow log showed `FIREBASE_DATABASE_URL` unset. Configure it as a GitHub Actions secret and verify the deployed RTDB rules permit only the intended room participants; the live RTDB write has not been exercised with a real user token.
- **Admin payment moderation:** store-item purchases remain a separate flow; the discontinued bank-slip subscription workflow is not supported.
- **Remaining admin endpoints:** password-based superadmin login uses a bcrypt password hash and an RS256 Firebase custom token; the frontend now exchanges that custom token through Firebase Auth and stores the resulting ID token for protected Worker requests. The Worker provisions the reserved `superadmin_uid` record before returning the custom token. The latest staging workflow log showed `FIREBASE_SERVICE_ACCOUNT_JSON`, `SUPER_ADMIN_EMAIL`, and `SUPER_ADMIN_PASSWORD_HASH` unset. Configure these secrets before using password login; until then the endpoint intentionally fails closed with HTTP 503. An automated staging route-family smoke gate now exercises the legacy Express HTTP endpoints and fails if a known path falls through to HTTP 404/501. This verifies routing only, not response-schema parity, business invariants, or provider integration. Socket.IO-only typing/online-presence behavior still needs a replacement plan and frontend migration.
- **Frontend/Pages:** the same-origin `functions/api/[[path]].js` proxy and staging Pages workflow are present; the discontinued bank-slip review UI has been removed. Frontend build validation passed, but the manual Cloudflare Pages deployment failed configuration validation because `CLOUDFLARE_PAGES_PROJECT_NAME` is missing; `STAGING_API_ORIGIN`, `REACT_APP_FIREBASE_PROJECT_ID`, `REACT_APP_FIREBASE_DATABASE_URL`, and `REACT_APP_FIREBASE_STORAGE_BUCKET` were also unset in that run. Configure these GitHub Actions secrets and manually run `Deploy dating-app frontend to Cloudflare Pages` to publish only the `migrate-to-serverless` preview branch. The latest Worker deployment also reports `FRONTEND_URL`, `FIREBASE_DATABASE_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD_HASH`, and `CRON_SECRET` as unset. Consequently, WebXPay checkout, realtime chat writes, password-based superadmin login, and the manual cron endpoints remain intentionally unavailable until their configuration is supplied. Afterward test sign-in, profile, chat, uploads, payments, and admin workflows with real staging accounts.
- **Production cutover:** not authorized or performed. Keep the legacy server available as rollback until full staging parity, security checks, and data-integrity tests pass.

### Deployment and safety notes

- Staging uses the explicitly configured MongoDB database test; do not repoint it at production data.
- The Pages and Worker staging workflows explicitly check out `migrate-to-serverless` and reject dispatches from other branches. Worker deployments remain staging-only.
- /ready verifies required configuration and a MongoDB ping. It only checks that FIREBASE_PROJECT_ID is configured; it is not a Firebase service-connectivity test.
- Worker unit tests with mocked database bindings do not prove provider integration, storage, or payment correctness.
- The staging workflow deploys only the isolated staging Worker. No production DNS or routing changes should be made by this migration workflow.
- All changes remain on migrate-to-serverless. Do not merge to main or create additional branches as part of this work.


## Documentation refresh (2026-11-07)

The product and engineering documentation set is now organised under docs/product, docs/architecture, docs/features, docs/operations, docs/governance and docs/security. The root README links to the maintained catalogue. Use docs/architecture/SYSTEM_ARCHITECTURE.md for the current target architecture and this file for historical migration sequencing. Historical phase notes and dates below are retained as migration history, not necessarily current deployment state. Verify current Worker routes, bindings and workflows before acting on older instructions.


## Current migration status correction (2026-11-11)

This section supersedes any older statement above that implies current deployment or provider validation. The active source branch is `migrate-to-serverless`; production cutover is not approved. GitHub Actions quota is exhausted, so the latest application source cannot currently be treated as deployed or validated from a new workflow run. The call-quality implementation is present in source revision `bf5c435553c6f18cc5a80e5b14df68e1c69249ca`; browser, two-device, restrictive-network, TURN relay and data-usage acceptance remain outstanding. The documentation refresh commit is not an application deployment. Keep the legacy service as rollback until all migration gates pass. Do not change `main`, CDN Worker, or production routing as part of this work.

Current infrastructure constraints: Cloudflare Pages and Workers only; MongoDB Atlas is the primary application database; Firebase Authentication and the existing Firebase Realtime Database chat integration are retained; existing CDN Worker remains unchanged. Redis is a preferred future secondary cache, not a confirmed deployed dependency. Do not describe 1,000 concurrent users as certified until a repeatable load test demonstrates it.

Before resuming deployment, restore Actions quota or use an explicitly approved deployment path, inspect the exact workflow and commit SHA, run build and Worker tests, deploy staging, and complete provider and multi-account smoke tests. Treat each earlier dated status section as historical evidence only.


## Documentation completeness and evidence controls (2026-11-11)

This document must distinguish source implementation, automated test coverage, staging deployment, live-provider validation, and production acceptance. For every requirement, record an owner, status, evidence link or test identifier, last verified commit, dependencies, rollback impact, and next action. Never mark an item complete solely because it appears in source or a unit test. Reconcile this document against the live route registrations, Worker configuration, database schema/indexes, frontend call sites, and deployment workflow before release.

Open cross-document gaps to close and track: (1) full API route/method/authentication/authorization/request/response/error contract; (2) MongoDB collection schemas, indexes, uniqueness, TTL and migration/rollback rules; (3) Firebase RTDB path/rule matrix and push notification subscription/delivery/retry lifecycle; (4) MongoDB backup/restore and Firebase recovery drills with approved RPO/RTO; (5) payment callback replay, reconciliation, refunds, stale-pending recovery and duplicate settlement evidence; (6) moderation case lifecycle, user/admin message edit/delete permissions and immutable audit events; (7) account export/deletion propagation and backup retention; (8) supported browser/device, PWA/offline and notification-permission matrix; (9) keyboard, screen-reader, contrast and form-accessibility checks; (10) localization, timezone and RTL readiness. These are tracked requirements, not claims that the features are implemented.


## Security remediation continuation (2026-11-18)

The Dark Fantasy regional-access inconsistency was corrected on `migrate-to-serverless`: communities and the main feature handler now use the same fail-closed regional gate as catalogue and Video Rooms ICE configuration. Wildcard-only country configuration is rejected. Regression tests were expanded across these route families. Source commits: `9f60b8f002fd88f06e3dd86c1b8cac8b89c7a6cd` and `345bffaf4d1556637addc2ad1b69eb56d70fe4e`. Tests have not been run and the change is not confirmed deployed. Next security work: apply appropriate call endpoint rate controls while preserving normal polling, then test abuse scenarios and the core two-account call journey.


## Verified staging checkpoint (2026-11-22)

This section supersedes earlier statements that GitHub Actions quota was exhausted or that the latest Worker source had not been deployed. It records only evidence from commit `e3d998e73ff8b7f5c20660471bc5b9774380ece3` on `migrate-to-serverless`.

### Verified on this commit

- Worker unit tests passed in deployment workflow run [45012261715](https://github.com/Univercitysingle/dating-app/actions/runs/45012261715).
- Isolated staging Worker deployment completed successfully. The workflow verified `/health`, `/ready`, MongoDB connectivity, and anonymous rejection for authentication, support-ticket, migrated chat, admin report, purchase, and refund route families.
- `/ready` returned `{"status":"ready","dependencies":{"mongodb":"ok","firebase":"configuration_present"}}`. This proves a live MongoDB ping and Firebase configuration presence only, not Firebase service connectivity or an authenticated RTDB write.
- CodeQL completed successfully in run [45012261753](https://github.com/Univercitysingle/dating-app/actions/runs/45012261753).
- OWASP ZAP passive baseline completed successfully in run [45012261722](https://github.com/Univercitysingle/dating-app/actions/runs/45012261722): 67 PASS, zero new/in-progress WARN or FAIL alerts, and one reviewed IGNORE for non-storable content. Coverage was limited to four discovered URLs (API root, `/`, `/robots.txt`, and `/sitemap.xml`). This is not an authenticated API scan, active scan, VAPT, or proof that all API routes are secure.
- The deployment workflow supplied staging MongoDB, WebXPay public/secret keys, frontend URL, and Firebase database URL. The same run showed `FIREBASE_SERVICE_ACCOUNT_JSON`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD_HASH`, and `CRON_SECRET` unset. Therefore password-based superadmin login and manual cron endpoints remain unavailable by design until their secrets are configured.

### Remaining release gates

1. Run authenticated, multi-account API contract tests against staging. The existing route-family smoke gate checks that known legacy paths do not fall through to 404/501; it does not establish full response-schema or business-rule parity.
2. Complete real Firebase Auth and RTDB integration tests using separate user accounts, including chat membership, block/unmatch, deleted-account cleanup, and push notification delivery.
3. Complete a WebXPay sandbox checkout and callback/replay/reconciliation test. Configured keys and a reachable callback route are not evidence of a completed payment.
4. Configure and verify the superadmin and cron secrets, then test least-privilege admin actions and scheduled expiration behavior.
5. Deploy the Pages preview from this branch after confirming the required Pages project and build environment configuration. Verify the same-origin API proxy and all frontend environment values against the staging Worker.
6. Expand security testing beyond the four-URL passive baseline: authenticated route coverage, authorization matrix, abuse/rate-limit tests, file-upload validation, payment callback replay, and manual VAPT. Do not alter the existing CDN Worker.
7. Finish chat and support-ticket message edit/delete authorization, immutable admin audit events, backup/restore drills, account export/deletion retention checks, PWA/device accessibility, and load testing. The 1,000-concurrent-user target is not certified.
8. Keep production cutover blocked until all above gates have evidence, a rollback plan, and explicit approval.

The current branch head is `e3d998e73ff8b7f5c20660471bc5b9774380ece3`. No production deployment, DNS change, merge to `main`, or CDN Worker modification was performed.


## Firebase RTDB readiness visibility (2026-11-22)

The Worker `/ready` response now separates Firebase Authentication project configuration from Firebase RTDB server-side mirroring configuration. The RTDB status is reported as `configured` only when the service-account JSON parses, its project matches `FIREBASE_PROJECT_ID`, its private key is a valid RSA PEM, and the database URL is HTTPS on an accepted Firebase RTDB hostname. Invalid or missing configuration is reported as `not_configured` without exposing credentials. The readiness endpoint still distinguishes configuration from a live RTDB connectivity test; it does not claim that deployed RTDB rules, IAM, or end-to-end chat access have passed.

The staging deployment workflow now validates the readiness response and emits a warning when RTDB service-account configuration is absent or invalid. Worker unit tests cover matching project identity, malformed keys, untrusted hosts, and readiness response fields. A passing configuration check is not a substitute for deployed-rule emulator and two-account staging acceptance.
