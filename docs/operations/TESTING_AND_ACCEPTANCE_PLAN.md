# Testing and Acceptance Plan
Last reviewed: 2026-11-07.

Layers: static/lint/build; unit; Worker/DO/Mongo integration; Firebase rules/emulator; API contract; security (auth, IDOR, roles, injection, rate limits, replay); multi-account E2E; progressive load; manual device/accessibility.

Critical journeys: registration, profile/privacy, reciprocal discovery, mutual match, chat, block/unmatch, report/admin, photo upload/delete, subscription settlement, verification review, video lifecycle and account deletion.

For each run record branch, SHA, environment, timestamp, test case, result, workflow URL, request ID and defect. Never record credentials, tokens or raw verification media.

Release gate: critical tests pass, no unresolved critical/high security issue, rollback documented, staging deploy/smoke passes and external integrations complete or safely disabled. Green build alone is not acceptance.


## Current release gate status (2026-11-11)

GitHub Actions quota is exhausted. The latest call-quality source revision is `bf5c435553c6f18cc5a80e5b14df68e1c69249ca`, but deployment and browser/two-device acceptance are not confirmed. Outstanding evidence includes responsive mobile/desktop call UI, camera/microphone permissions, call lifecycle, reconnect, weak-network adaptation, TURN relay candidate selection, audio continuity, actual bytes sent/received, Firebase RTDB deployed-rule tests, WebXPay sandbox settlement and media upload/read/delete. Do not mark these passed based on source inspection or mocked unit tests. Once CI capacity is restored, record exact SHA, workflow URLs, environment, test accounts and results.


## Operational evidence gaps and controls (2026-11-11)

For each control or procedure, identify the owner, prerequisites, exact command or dashboard path where safe, expected result, failure handling, evidence location, last verified commit, and review cadence. Never document a procedure as proven until it has been exercised in the intended environment. Keep production and staging instructions distinct.

Required evidence areas to maintain: route-level API authorization and error-contract tests; MongoDB schema/index/TTL and migration/rollback checks; Firebase RTDB rule tests and push notification lifecycle; MongoDB backup/restore and Firebase recovery exercises with approved RPO/RTO; payment callback replay/idempotency/reconciliation/refund and stale-checkout tests; moderation and support-ticket message permissions with immutable audit history; account export/deletion and backup retention; browser/device/PWA/offline and notification-permission matrix; keyboard, screen-reader, contrast and form accessibility; localization, timezone and RTL checks. Capacity targets, service objectives and recovery objectives remain proposed until measured and approved.


## Google Sign-In popup regression check (2026-11-23)

A Chrome warning was observed at `Login.js:149`: `Cross-Origin-Opener-Policy policy would block the window.closed call.` Google login had worked earlier the same day. The warning is recorded for follow-up, but the current COOP policy is intentionally unchanged because no reproducible authentication failure or header-level cause has been established.

For the next browser regression pass, record:
- Staging Pages deployment commit and actual response security headers.
- Google popup sign-in outcome, including whether Firebase returns an authenticated user.
- Google redirect sign-in outcome as a separate test.
- Authentication state restoration after reload.
- The result of the subsequent `/api/users/me` request, including HTTP status and request/correlation ID where available.

If Firebase sign-in succeeds but `/api/users/me` returns 503, track that as a separate Worker/API defect. Do not mark the popup warning fixed by suppressing it. Do not change COOP unless a repeatable test demonstrates that the current header prevents the required popup flow and staging regression checks confirm the proposed policy is safe.


## Staging deployment and route-guard evidence (2026-11-25)

- Branch: `migrate-to-serverless`
- Source SHA: `93162d150c92acfa4eb2a832979e87bc545e47ba`
- Worker deployment workflow: [45642868018](https://github.com/Univercitysingle/dating-app/actions/runs/45642868018), completed successfully.
- Worker unit tests: passed in the deployment workflow.
- Staging liveness: passed.
- Staging readiness: endpoint returned HTTP 200 with MongoDB `ok` and Firebase Authentication `configuration_present`; Firebase RTDB returned `not_configured` and emitted a warning. Firebase RTDB chat mirroring and membership cleanup remain unaccepted and blocked.
- Anonymous route-guard checks: passed for authentication, support tickets, support message edit/delete, migrated chat, legacy HTTP route inventory (no 404/501 fall-through), status/admin reports, USD subscription and optional-pass checkout, and admin purchase/refund routes.
- CodeQL workflow [45642867310](https://github.com/Univercitysingle/dating-app/actions/runs/45642867310): completed successfully.
- Staging OWASP ZAP passive baseline [45642868008](https://github.com/Univercitysingle/dating-app/actions/runs/45642868008): passed with 67 PASS, zero new/in-progress WARN or FAIL, and one reviewed IGNORE. Coverage is limited to the unauthenticated API Worker baseline and is not an authenticated API scan, active scan, or VAPT.

These results are not authenticated browser E2E, real-user Firebase RTDB write acceptance, WebXPay sandbox settlement, media upload/read/delete, two-device call acceptance, active VAPT, accessibility testing, or load/capacity certification. Continue to keep those release gates open. Do not infer production readiness from a successful Worker deployment or anonymous-route checks.

## Firebase RTDB fail-closed deployment gate (2026-11-25)

The Worker readiness contract now requires a valid Firebase RTDB service account in addition to MongoDB and Firebase Authentication. A staging deployment of source SHA `2e9ebb12c9656cbcc0f04750e6042cca7a26c002` ran Worker tests successfully and deployed the Worker, but correctly failed readiness: MongoDB `ok`, Firebase Authentication `configuration_present`, Firebase RTDB `not_configured`. Workflow logs safely identify both supplied credential candidates as `invalid_json_or_rsa_private_key`. This means the GitHub Actions secret values are not valid service-account JSON/PEM for the configured project. The staging environment is intentionally not marked ready until this is corrected. Recommended fix: set the Actions secret `FIREBASE_SERVICE_ACCOUNT_JSON` to the complete raw JSON file downloaded from Firebase Console for project `it-services-1841`, then rerun staging deployment. Do not commit or paste the private key into chat. After readiness passes, verify authenticated message create/edit/delete and room membership add/revoke against deployed RTDB rules.


## Frontend UI regression remediation (2026-11-25)

Branch: `migrate-to-serverless`. The following source-level fixes were committed:

- Profile photo gallery navigation now uses real buttons for previous/next controls and direct photo selection indicators, with accessible names and disabled states for a single-photo gallery. Tests were updated and expanded for keyboard-operable controls.
- Profile photo gallery and editor now normalize legacy string photo URLs as well as the newer object format. A regression test covers editing and saving a legacy string URL.
- Admin sidebar width now uses static utility classes rather than a runtime inline `style` attribute, avoiding this known CSP incompatibility in the sidebar.

Relevant commits: `089a58a434e7d785eace8c7d56c423217856cddf`, `fddd257208e8244fc5dfd6762ab26b6070ea8cf8`, `ec652ce6ae9cd538f60fbc86ee80f91eb695e083`, `c50fb8a96a7f4aabdbc7dcf1ed3a5be0366e4b3c`, `21b760c295673b1537c355ac7702d36b354816de`, `ff5c083cffc0104843e3624c29e2072afc7edc85`.

Frontend Pages workflow `45665541941` was triggered for source SHA `21b760c295673b1537c355ac7702d36b354816de` and includes frontend Jest regression tests, production build, staging deployment and deployed endpoint checks. Its result must be checked before calling these changes CI-verified. No authenticated browser/device acceptance has been performed by this source change alone. Previously reported registration upload HTTP 400, desires endpoint HTTP 403, Google popup COOP warning, PWA install UX, request volume and full mobile/desktop journeys remain open until independently reproduced and verified in staging.


Additional UI remediation on 2026-11-25:

- Admin sidebar sizing was moved from an inline style attribute to static Tailwind width classes. Added `AdminLayout.test.js` to verify expanded/collapsed widths and absence of inline styles.
- Support-ticket edit eligibility refresh was reduced from once per second to once per 15 seconds. The edit window remains 60 seconds, while avoidable whole-page rerenders are reduced.
- Photo gallery now supports legacy string URL entries in addition to photo objects; the photo editor normalizes those entries before delete/reorder/save.

The Pages workflow was retriggered for the later frontend commits. The latest recorded run at the time of this update is still queued/in progress; see [workflow runs](https://github.com/Univercitysingle/dating-app/actions/workflows/deploy-cloudflare-pages.yml?query=branch%3Amigrate-to-serverless). These source changes are not considered CI-verified until that run passes.


Frontend regression correction and rerun (2026-11-25):

- The first frontend run exposed fixture-scope errors in the new PhotoGallery and PhotoEditor tests. Those test fixtures were corrected.
- Removed the unsupported React `fetchPriority` DOM prop from the swipe-card image. Eager loading remains enabled for the first/high-priority card image.
- On the rerun for source SHA `a7652e510c476071d7abb0b93a5bc6f97890e319`, backend regression tests passed, frontend regression tests passed, and public SEO validation passed. The Pages workflow had progressed to the frontend production build when this note was recorded. Deployment and post-deployment checks are not yet confirmed.
- The previous failed test run is retained as evidence of the defects found and corrected; do not count it as a passing run.
