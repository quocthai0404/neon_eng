# Neon English

Neon English is now a web PWA with a Cloudflare Worker API. The SwiftUI app remains in `ios/` as a parked prototype and is not the active product path. The private learning archive and import pipeline are kept outside this public source checkout.

## Web and API

- React, TypeScript, and Vite: `web/`
- Hono Worker API and Drizzle schema: `worker/`, `migrations/`
- D1 catalog and progress; private R2 packs, images, and audio
- Same-origin cookie login for one provisioned account; no public signup
- Online-first PWA: app shell installs on iPhone, lesson content stays in cloud

Run `npm ci`, `npm test`, `npm run check:web`, `npm run check:worker`, and `npm run build` to verify locally. To preview with local D1/R2 bindings, run `npm run dev:worker` and open `http://127.0.0.1:8787`. The app needs a provisioned account and a published content release before lessons appear.

See [deployment notes](docs/deployment.md) before applying migrations or deploying. CI checks builds but intentionally does not publish: the full content release and authentication CPU gate must pass first.

## iOS app

- App source and XcodeGen specification: [`ios/`](ios/)
- Bundle identifier: `com.neonenglish.app`
- Minimum iOS version: 17.0
- UI reference map: [`ios/STITCH-REFERENCE.md`](ios/STITCH-REFERENCE.md)

## CI artifacts

The iOS workflow runs only when iOS source or its workflow changes, plus manual runs. It uploads an unsigned IPA for build review. An unsigned IPA cannot be installed directly on an iPhone; see [`ios/README.md`](ios/README.md#github-actions-and-device-signing) for device signing.
