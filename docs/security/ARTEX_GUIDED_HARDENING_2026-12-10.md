# ARTEX-Guided DateMe Security Hardening

**Date:** 2026-12-10  
**Branch:** `migrate-to-serverless`  
**Reference:** [ARTEX](https://github.com/BaaRai/ARTEX), especially its security policy and trust-boundary guidance.

## Implemented in this revision

### Firebase ID-token parser resource bounds

The Worker now rejects Firebase ID tokens before decoding or contacting Google's signing-key endpoint when any of these conditions apply:

- The token exceeds 8,192 characters.
- The JWT does not contain exactly three non-empty segments.
- A segment contains characters outside the unpadded Base64URL alphabet.
- The header exceeds 1,024 characters, claims exceed 6,144 characters, or signature exceeds 2,048 characters.
- The decoded header or claims are not JSON objects.
- The algorithm is not RS256, the key ID is absent, or the key ID exceeds 256 characters.
- The configured Firebase project ID is absent or exceeds 256 characters.

These checks bound attacker-controlled parsing work and avoid unnecessary JWKS requests for malformed or oversized credentials. Existing signature, issuer, audience, expiry, issue-time, authentication-time, subject, and user-ID consistency checks remain in place.

## Regression tests added

The Firebase authentication tests now cover:
- Oversized token rejected before key lookup.
- Invalid Base64URL characters rejected before key lookup.
- Oversized JWT header rejected before key lookup.

The existing valid-token, signature, issuer/audience, expiry, key-service, and claim-consistency tests remain in the suite.

## ARTEX principles applied

- **Trust boundaries:** treat the incoming bearer token as untrusted input until all parsing and cryptographic checks pass.
- **Finite resource budgets:** bound token and segment sizes before expensive decoding, key retrieval, or signature verification.
- **Fail closed:** malformed or out-of-bound tokens are rejected as unauthorized.
- **Evidence-linked remediation:** pair each new control with a regression test and record execution/deployment evidence separately.

## Validation and limitations

- Source and regression tests are committed on `migrate-to-serverless`.
- Automated test execution and staging deployment must be confirmed from the exact commit's workflow results before this change is considered validated or deployed.
- No ARTEX instance or scan was run as part of this code change.
- This change does not constitute a full security assessment or ARTEX compliance claim.
- The wider runbook remains the authorised scope for any future ARTEX assessment: staging frontend and staging API only. Production, the existing CDN Worker, Firebase/Google endpoints, WebXPay, TURN, and unrelated third-party infrastructure remain excluded.

## Next security work

1. Run the complete Worker test suite and dependency audit.
2. Validate the exact Worker build against the configured Cloudflare compatibility date and Node.js compatibility.
3. Review Durable Object internal-call trust boundaries and current account-state authorization with two synthetic accounts and role-specific identities.
4. Review URL/fetch sinks, upload handling, payment callback replay protection, rate-limit coverage, and sensitive response caching.
5. Execute authenticated, low-noise ARTEX checks only against the approved staging scope after the staging commit SHA is confirmed.


## CI evidence update

- **Exact tested source SHA:** `23299b868d776318bdbd0f0164fd5bae1419bdf9`.
- **Worker test result:** The Worker staging workflow [run 48526799694](https://github.com/Univercitysingle/dating-app/actions/runs/48526799694) completed its dependency installation/audit and Worker test step successfully. The suite reported 513 tests, 513 passed, 0 failed.
- **Test maintenance:** The first run exposed a stale assertion in the pre-existing central account-guard test. The production guard correctly requested the current database role, but the mock expected the earlier projection. The assertion was updated to include the role field and the complete suite then passed.
- **Deployment state at this update:** The same workflow had proceeded to the isolated staging Worker deployment step. Do not treat the change as deployed until the workflow and post-deployment checks finish successfully.


## Additional Firebase hardening and deployment gate

- **Credential resolution:** The Realtime Database service now resolves credentials from a validated service-account JSON value, a base64-encoded service-account JSON value, or the existing client-email/private-key pair. It checks the expected Firebase project ID and requires a valid RSA private key. Base64 input is size-bounded.
- **Readiness diagnostics:** The Worker distinguishes a missing/invalid service account from an invalid Realtime Database URL. Diagnostics expose only a fixed status category, never credential material.
- **Pre-deployment validation:** The Worker staging workflow now validates the service-account source and trusted Firebase database root URL before deployment. Invalid or absent credentials stop the deployment before the Worker is changed.
- **Regression evidence:** Worker workflow [run 48527958384](https://github.com/Univercitysingle/dating-app/actions/runs/48527958384) passed all 516 Worker tests (516 passed, 0 failed) on source SHA `9f76e5ef7f22466e9700f378bb248147fdb406d4`. CodeQL [run 48527958440](https://github.com/Univercitysingle/dating-app/actions/runs/48527958440) completed successfully on the same SHA.
- **Staging configuration blocker:** The staging readiness check still reports `service_account_missing_or_invalid`. The pre-deployment workflow's safe diagnostics identify `FIREBASE_CREDENTIALS_BASE64` as `invalid_base64_or_size` and `FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY` as `invalid_json_or_rsa_private_key`. The available base64 value is not valid standard base64 within the configured size bound, and the split credentials do not form a valid service-account object with an RSA private key. No secret values were read or copied into the repository.
- **Operator action required:** Replace the affected GitHub Actions secret with the complete Firebase service-account JSON for the configured Firebase project, or a base64 encoding of that complete JSON. The JSON must include matching `project_id`, `client_email`, and an RSA `private_key`. Do not paste the private key into issues, commits, or chat.
- **Deployment status:** The source bundle was deployed to staging by the earlier workflow before the readiness gate failed. The pre-deployment validation gate is committed and was exercised by Worker workflow [run 48528292748](https://github.com/Univercitysingle/dating-app/actions/runs/48528292748). It failed closed before the deployment step, so this run did not change the staging Worker. Do not mark staging acceptance complete.


## Passive staging scan result

- **OWASP ZAP passive baseline:** [Run 48527958418](https://github.com/Univercitysingle/dating-app/actions/runs/48527958418) completed successfully against the deployed staging API Worker source SHA `9f76e5ef7f22466e9700f378bb248147fdb406d4`.
- **Result:** 67 PASS, 1 documented IGNORE category (Non-Storable Content), 0 new WARN, and 0 new FAIL. The report is retained in artifact `zap-worker-after-deploy`.
- **Scope limitation:** This was a passive baseline scan of the staging API Worker. It is not an authenticated ARTEX assessment, an active exploitation test, or an independent VAPT.
- **Latest workflow gate:** [Run 48528292748](https://github.com/Univercitysingle/dating-app/actions/runs/48528292748) ran the new Firebase pre-deployment validation and stopped before the deploy step because the available GitHub credential secrets failed validation. The currently deployed staging bundle remains the earlier `9f76e5e` source revision until valid Firebase credentials are supplied and the staging deployment completes.
