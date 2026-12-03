# Plantjes.

**Plantjes.** is a local-first plant care app for keeping track of houseplants and garden plants. Your plants, photos, and care history stay on your device.

<p align="center">
  <img src="./docs/screenshots/mobile/collection.png" alt="Plantjes mobile collection screen" width="240" />
  <img src="./docs/screenshots/mobile/plant-detail.png" alt="Plantjes mobile plant detail screen" width="240" />
  <img src="./docs/screenshots/mobile/add-plant.png" alt="Plantjes mobile add plant screen" width="240" />
</p>

## Features

- **Plant profiles** — Keep names, photos, locations, light, temperature, humidity, soil, and care notes in one place.
- **Watering and feeding reminders** — See what needs attention today and log care with one tap.
- **Care details that matter** — Track pruning, soil composition, winter hardiness, and edible plant info when you need it.
- **Fast find and filter** — Search by plant, species, or location and filter by indoor/outdoor, location, or care needs.
- **Backup and restore** — Export your full journal as a `.plantjes` file and import it on the same or another device.
- **Works on web and Android** — Use the desktop web app or install the Android APK. The app is local-first by default; optional cloud sync can be enabled for browser and Android builds.

## Android app

Plantjes includes a Capacitor-based Android app in [`android/`](./android/). Android builds are produced from `main`, with debug APK pre-releases published on GitHub Releases. The ordinary `npm run mobile:build` remains local-only. The opt-in `npm run mobile:cloud-build` includes network access only to the configured Plantjes API; it requires `VITE_PLANTJES_API_BASE` and the API's `https://localhost` CORS origin. No telemetry or third-party runtime assets are used.

See [MOBILE_RELEASE.md](./MOBILE_RELEASE.md) for release status, build steps, verification evidence, and the mobile task register.

## Run locally

Use Node.js 26, the version CI runs, with npm.

```sh
npm ci
npm run dev
```

Cloud sync is optional. Copy `.env.example` to `.env.local` to configure the API endpoint and, for photos, the exact S3 upload and CloudFront delivery origins from the stack Outputs. The deployed pilot allows `http://localhost:5173` and `http://localhost` for web development plus `https://localhost` for the Capacitor Android WebView. Production browser origins must be explicitly added to the API CORS allowlist before release. For Android, use `npm run mobile:cloud-build`; the default `npm run mobile:build` strips the API and photo origins.

Create a production build:

```sh
npm run build
```

Run tests:

```sh
npm test
```

To preview a production build locally, run `npm run preview` after building.

## Data and privacy

Plantjes is local-first. By default, plant records, locations, notes, and uploaded photos are stored locally in IndexedDB (Dexie) and no telemetry is sent.

Optional cloud sync is available when configured in a browser build or the Android cloud build. If you sign in, supported plant fields and photos are sent to Plantjes cloud endpoints over HTTPS. Photos use short-lived presigned upload and signed download links, and each device keeps a local cached copy. Local mode remains available and continues to work offline.

`.plantjes` backups are unencrypted JSON files with embedded photo data. Store them somewhere you trust.

See [PRIVACY.md](./PRIVACY.md) for the privacy statement and [SECURITY.md](./SECURITY.md) for security controls.

## Security

Plantjes uses a same-origin Content Security Policy by default, validated/length-bounded inputs, raster-image upload limits, and local-first storage. Explicit cloud builds allow only the Plantjes API origin. See [SECURITY.md](./SECURITY.md) for the threat model, OWASP Top 10:2025 mapping, and vulnerability reporting.

## Contributing and support

Code contributions are considered from accounts vetted and approved by the maintainer. Read [CONTRIBUTING.md](./CONTRIBUTING.md) before starting work intended for inclusion. Bug reports and feature requests are welcome; response times are best-effort. Do not include credentials, real plant-journal data, or private photos in public issues or pull requests.

## Developer documentation

- [DEVELOPER.md](./DEVELOPER.md) — application structure, data flow, and extension guidance
- [MAINTAINING.md](./MAINTAINING.md) — repository settings and release steps
- [MOBILE_RELEASE.md](./MOBILE_RELEASE.md) — Android APK status, process, and evidence

## License and third-party assets

**Plantjes.** is released under the [MIT+Beer License](./LICENSE). Bundled fonts, photography, and runtime dependencies keep their own terms; see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
