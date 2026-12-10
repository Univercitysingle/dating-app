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
