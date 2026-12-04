# Free beta launch mode
Last reviewed: 2026-12-04

## Objective
Collect real-user experience feedback while keeping all paid checkout flows disabled.

## Payment controls
- Cloudflare Worker `PAYMENTS_ENABLED` must remain `false`.
- Cloudflare Pages build variable `REACT_APP_PAYMENTS_ENABLED` must remain `false`.
- The Worker independently rejects new store-item and subscription checkout requests with HTTP 503.
- Payment callback and status routes remain enabled so an already-created transaction can still be reconciled.
- The Store page exposes only the Free membership and clearly states that paid tiers, passes and extras are paused.
- Dark Fantasy purchases remain unavailable.

## User experience available in beta
Users can register, complete profiles, discover people, like and match, use messaging, manage profiles, and submit support or safety reports, subject to normal account, age and moderation controls.

## Before inviting users
1. Confirm the exact Pages and Worker revisions deployed to the staging domains.
2. Run frontend, backend and Worker test suites plus production build and SEO validation.
3. Verify readiness, registration, profile completion, discovery, matching, chat, reporting, blocking and account deletion using real test accounts.
4. Verify checkout endpoints return HTTP 503 and do not create purchase or subscription records.
5. Confirm Firebase rules, rate limits, abuse controls, age restrictions, privacy settings and support escalation.
6. Validate mobile and desktop browsers. Validate voice/video on two real devices before advertising calling as available.
7. Monitor Worker errors, Pages errors, API latency, signup funnel and consent-aware analytics.

## Release boundaries
- Work only on `migrate-to-serverless`.
- Do not merge to `main` or modify the existing CDN Worker as part of this beta preparation.
- Do not claim production readiness until the current branch head is deployed and the acceptance checks above have evidence.
- Enable payments only after separate explicit approval and successful USD settlement, callback, idempotency, refund and reconciliation validation.
