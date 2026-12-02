# Neon English deployment gates

The public repository contains app/API source, schema, tests, and the existing logo. It must never contain course archives, R2 credentials, D1 exports, account passwords, cookies, or browser profiles.

## 1. Content release

Use the private content pipeline to validate all four source archives, compare every generated pack to its source record, scan sensitive fields, and verify source/media hashes. Upload immutable R2 objects through a bucket-scoped rclone key held outside Git. The uploader reads every uploaded object back and checks SHA-256 before recording its checkpoint. Seed D1 in resumable chunks within the configured daily write budget. Verify all D1 rows and R2 checkpoints before changing `content_catalog_state` to the new published release.

The app reads only the release referenced by `content_catalog_state`. Older releases and their media are retained until a separate, verified retention decision. A release change never deletes study events.

## 2. Database and account

Apply Drizzle migrations to D1 only after the content catalog schema exists. Provision exactly one account from environment variables; no signup endpoint exists. The provisioner rejects a second account. Never place the password or hash in source control or logs.

The login KDF is PBKDF2-HMAC-SHA256 with 600,000 iterations. Measure its actual CPU use in the Worker runtime before exposing production login. Workers Free currently has a 10 ms per-request CPU limit; if the KDF exceeds it, pause deployment and choose a paid Worker plan or an alternative authentication service without weakening the stored password hash.

## 3. Worker and PWA

The Worker serves API and Vite assets at one origin. R2 is private; packs and media require an authenticated session. Check login/logout, CSRF Origin rejection, release/catalog, audio Range, idempotent study events, wrong-answer review, and resumed progress. Check the PWA on a real iPhone and desktop before promoting a production URL. CI verifies source but does not deploy automatically.

## Local QA

`npm run db:migrate:local` applies only the new account/progress schema to a local D1. Local catalog/pack fixtures can then be added for integration testing; local R2 objects and `.wrangler` state are ignored by Git. The private pipeline and its course archives are intentionally not required to build the public app.

With a local test account and a published local fixture, set `NEON_TEST_EMAIL` and `NEON_TEST_PASSWORD` in the shell and run `npm run test:api:local`. The smoke test refuses non-local origins, checks auth, CSRF rejection, catalog/media mapping, byte-range playback, event idempotency and progress, then logs out. Do not use a real account password for the local fixture.
