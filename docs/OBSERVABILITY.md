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

## PostHog browser analytics

The frontend uses Create React App, so browser-exposed build variables must use the `REACT_APP_` prefix.

Required deployment build variables:

- `REACT_APP_POSTHOG_KEY`: PostHog project API key (public project key, never a personal API key).
- `REACT_APP_POSTHOG_HOST`: the ingestion host shown in the PostHog project settings, for example `https://us.i.posthog.com` or the matching regional host.

Install the browser SDK in the repository root with:

```bash
npm install posthog-js
```

Commit the resulting root `package.json` and `package-lock.json` together. Do not install browser analytics dependencies in `workers/package.json`.

Initialize PostHog once at the React application entry point only when both variables are present. Disable automatic capture initially; explicitly capture approved product events after consent and privacy review. Use route-change pageviews rather than relying on automatic click/input capture.

Recommended initial event taxonomy:

- `signup_started`, `signup_completed`
- `onboarding_started`, `onboarding_completed`
- `discover_loaded`, `profile_viewed`
- `like_sent`, `match_created`
- `conversation_started`, `message_sent`
- `voice_call_started`, `video_call_started`, `call_completed`
- `checkout_started`, `payment_succeeded`, `payment_failed`
- `subscription_activated`, `subscription_cancelled`

Use a stable internal pseudonymous user identifier for authenticated analytics. Do not send email addresses, phone numbers, names, profile text, photos, message contents, authentication/session tokens, precise location, payment details, or sensitive dating preferences. Do not enable session replay, autocapture, heatmaps, or person-property enrichment until consent, masking, retention, and privacy settings have been reviewed.

## Content Security Policy

Before enabling the PostHog browser SDK, update the deployed Content Security Policy for the exact PostHog region/host. PostHog's SDK may load assets from PostHog subdomains and send ingestion requests to its configured host. Keep the allowlist as narrow as the selected PostHog deployment permits. Verify the policy in staging before production.

## Validation checklist

1. Confirm Worker logs and traces appear in Cloudflare staging.
2. Confirm the production Worker has logs and traces enabled after deployment.
3. Add PostHog project key and regional host as Cloudflare Pages build environment variables.
4. Install `posthog-js` in the root package and commit the regenerated lockfile.
5. Implement explicit consent-aware initialization and a small allowlisted event helper.
6. Verify no prohibited personal or sensitive data is present in captured events.
7. Verify the Content Security Policy permits only the required PostHog endpoints.
8. Run frontend tests and a staging build, then verify events in PostHog before enabling production capture.
