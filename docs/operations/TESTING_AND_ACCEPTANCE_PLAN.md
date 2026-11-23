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
