# Application observability and product analytics

This application uses Cloudflare Workers for the API and React (Create React App) for the browser application.

## Cloudflare Workers observability

The Wrangler configuration enables:

- Production logs at a 20% head sampling rate.
- Production traces at a 5% head sampling rate.
- Staging invocation logs at 100% for debugging.
- Staging traces at a 10% head sampling rate.

These are sampling rates, not guaranteed event counts. Cloudflare's Workers Observability dashboard retains the native logs and traces. Worker traces include supported binding and Durable Object operations. Keep Cloudflare infrastructure metrics in the Cloudflare dashboard because custom and infrastructure metrics are not exported through the Workers OTLP pipeline.

Do not add `@opentelemetry/sdk-node` to the Worker bundle. Cloudflare Workers provide native OpenTelemetry-compatible logs and traces through Wrangler configuration. Do not add the deprecated/separate `@opentelemetry/api-logs` package.

To export telemetry to a third-party OTLP destination later, first create and verify the destination in the Cloudflare dashboard, then add its exact configured name to `observability.logs.destinations` and/or `observability.traces.destinations`. Do not guess destination names or put OTLP credentials in source control.

## Durable Objects free-tier capacity

The MongoDB connection layer uses SQLite-backed Durable Objects. Cloudflare's Workers Free plan includes 13,000 GB-s of Durable Objects duration per day; when that daily allowance is exhausted, further Durable Object operations fail until the daily reset at 00:00 UTC. The observed error `Exceeded allowed duration in Durable Objects free tier.` is an account-plan quota failure, not a MongoDB authentication or Atlas availability failure.

The current staging design uses multiple MongoDB connection Durable Objects to distribute concurrent application traffic. Do not treat a successful Worker deployment as proof that MongoDB is reachable when this quota is exhausted. The staging readiness endpoint now reports `free_tier_duration_limit_exceeded` explicitly. For sustained staging validation and the planned concurrent-user target, use the Cloudflare Workers Paid plan and monitor Durable Objects duration usage and spending limits in the Cloudflare dashboard. Do not bypass the readiness probe or report the API as ready while Durable Object operations are being rejected.

## PostHog browser analytics

The frontend uses Create React App, so browser-exposed build variables must use the `REACT_APP_` prefix.

Required deployment build variables:

- `REACT_APP_POSTHOG_KEY`: PostHog project API key (public project key, never a personal API key).
- `REACT_APP_POSTHOG_HOST`: the ingestion host shown in the PostHog project settings, for example `https://us.i.posthog.com` or the matching regional host.

The browser SDK is pinned to `posthog-js` 1.454.2 in the root `package.json` and root `package-lock.json`. It is imported from `posthog-js/dist/module.no-external`, which prevents runtime loading of remote extension scripts. Do not install browser analytics dependencies in `workers/package.json`.

The Cloudflare Pages workflow supplies the public project key and US ingestion host as `REACT_APP_POSTHOG_KEY` and `REACT_APP_POSTHOG_HOST`. The public key is intentionally browser-visible. It is not a personal API key or secret.

The React app initializes PostHog only after explicit acceptance through the consent banner or Privacy Settings. A versioned local consent choice is stored in localStorage. Rejecting or revoking consent disables capture and resets the PostHog identity. The application uses explicit route-change pageviews and an event allowlist. Autocapture, automatic pageviews/pageleaves, session recording, surveys, performance capture, exception capture, and external extension loading are disabled.

Implemented event taxonomy:

- `page_view`, `profile_viewed`
- `signup_started`, `signup_completed`
- `onboarding_started`, `onboarding_step_completed`, `onboarding_completed`
- `discover_loaded`, `profile_passed`
- `like_sent`, `match_created`
- `conversation_started`, `message_sent`
- `voice_call_started`, `video_call_started`, `call_completed`
- `checkout_started`, `payment_succeeded`, `payment_failed`, `subscription_activated`

Events are emitted only after successful application actions where applicable. They contain no message bodies, profile identifiers, call IDs, room IDs, order IDs or payment amounts.

Authenticated identifiers are SHA-256 hashed in the browser before calling `identify`, with no person properties attached. Dynamic profile, chat and support-ticket identifiers are normalized out of route pageviews; admin routes are excluded. A strict event/property allowlist rejects arbitrary event names and properties. A `before_send` hook removes URL, referrer and GeoIP properties when present. Do not send email addresses, phone numbers, names, profile text, photos, message contents, authentication/session tokens, precise location, payment details, or sensitive dating preferences. Keep GeoIP disabled in the PostHog project settings as a second layer. Do not enable session replay, autocapture, heatmaps, surveys or person-property enrichment.

## Content Security Policy

The Pages `_headers` policy allows only `https://us.i.posthog.com` and `https://us-assets.i.posthog.com` in `connect-src`. No PostHog host is added to `script-src`: the app bundles the `module.no-external` SDK and does not enable external extensions. The asset host is required by recent SDK versions for JSON project configuration. If the project region changes, update the API and matching regional assets host together. Verify the policy in staging before production.

## Validation checklist

1. Confirm Worker logs and traces appear in Cloudflare staging.
2. Confirm the production Worker has logs and traces enabled after deployment.
3. Verify the Cloudflare Pages workflow passes the public project key and US host to the build.
4. Confirm the deployed Pages build contains the configured public project key and US host.
5. Test accept, reject and revoke flows, including returning to Privacy Settings.
6. Verify no prohibited personal or sensitive data is present in captured events and no raw identifiers appear in route properties.
7. Verify the Content Security Policy permits only the required PostHog API and asset endpoints.
8. Run frontend tests and a staging build, then verify events in PostHog. Analytics remain disabled for users who have not consented.

## Firebase Realtime Database credentials

Firebase Authentication and Realtime Database are separate dependencies in this Worker. Firebase ID-token verification uses the Firebase project ID and Google's public signing keys. Chat mirroring to Realtime Database additionally requires a valid Firebase service-account credential and a valid database URL.

The staging deployment workflow validates the configured service-account sources before writing the Worker secret. The 2026-11-25 staging deployment workflow [45642868018](https://github.com/Univercitysingle/dating-app/actions/runs/45642868018) returned MongoDB `ok` and Firebase Authentication `configuration_present`, but Firebase RTDB was `not_configured`. The deployment was allowed to pass at that time because RTDB was treated as optional. That was too permissive for this product because chat mirroring and membership cleanup depend on RTDB. The Worker readiness endpoint and staging deployment gate have now been changed to fail closed unless RTDB is configured. The latest deployment workflow must therefore remain blocked until a valid service-account credential is installed and an authenticated chat-write/read test is completed.

To correct it:

1. In Firebase Console, open Project settings, Service accounts, and generate a new private key for the existing Firebase project.
2. Recommended: store the complete downloaded service-account JSON as the repository Actions secret `FIREBASE_SERVICE_ACCOUNT_JSON` (raw JSON text, including all fields). The workflow also supports `FIREBASE_CREDENTIALS_BASE64` (single-line Base64 of that same JSON) and the `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` pair, but use one verified source to avoid stale conflicting values. Do not paste the key into source files, workflow logs, issues, or chat.
3. Ensure the JSON `project_id` exactly matches `FIREBASE_PROJECT_ID`. The `private_key` must be the complete PEM RSA private key, including its BEGIN/END lines. When setting the split private-key secret, preserve newline characters or use the escaped newline representation expected by the workflow's parser.
4. Set `FIREBASE_DATABASE_URL` to the exact HTTPS Realtime Database instance URL from Firebase Console. Do not guess the database region or hostname.
5. Rerun the staging Worker deployment and confirm the credential-validation step succeeds. Then send a staging chat message and verify it is mirrored to Realtime Database. A `not_configured` readiness value is permitted for deployments that intentionally do not use RTDB, but it does not prove chat mirroring works.

Never print service-account JSON, private keys, access tokens, or the database URL with embedded credentials in CI logs. Rotate the key in Firebase Console if it has ever been exposed.


The latest staging validation identified both configured fallback credential sources as `invalid_json_or_rsa_private_key`. This commonly indicates that the Base64 secret is not Base64 of the complete JSON document, or the split private-key secret is incomplete, truncated, or incorrectly escaped. Use a newly downloaded Firebase service-account JSON and the recommended raw `FIREBASE_SERVICE_ACCOUNT_JSON` secret. The deployment readiness gate now fails closed while RTDB remains `not_configured`.
