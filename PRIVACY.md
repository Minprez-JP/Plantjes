# Privacy statement

**Plantjes** is a local-first plant journal. This statement describes how data is handled in the current app.

## Local mode (default)

- Plant records, locations, notes, care history, and photos are stored locally in your browser/app storage (IndexedDB/Dexie).
- Plantjes does not send telemetry, analytics, or advertising data.
- Clearing site/app data removes local data unless you exported a `.plantjes` backup.

## Optional cloud sync

Cloud sync is optional and active only when a browser or opt-in Android build is configured with a Plantjes API and you sign in. Standard Android builds remain local-only.

When cloud sync is used, Plantjes sends data needed to provide the service to Plantjes-controlled cloud endpoints over HTTPS, including:

- Account identifiers: account name, internal account ID, Cognito subject/token claims required for authentication.
- Authentication data: sign-in requests, refresh/logout requests, and issued tokens. The web app keeps the cloud session in memory plus tab-scoped session storage, never in `localStorage`, so closing the tab signs you out. The Android app stores the session in an encrypted, app-private store backed by the Android Keystore so you stay signed in across restarts; that store is excluded from Android backup and device transfer and is cleared on sign-out, password change or token revocation.
- Journal sync data: supported plant fields, including watering and feeding schedules (default intervals and seasonal month windows), notes, and photo object keys included in sync payloads, plus sync metadata (IDs, revisions, timestamps, conflict data). Locations are currently stored as plant text; separate location/care-event records and photo Blobs themselves are not part of the JSON sync payload.
- Photos: when you are signed in and photo sync is configured, the app uploads the plant photo to Plantjes-controlled S3 storage using a short-lived presigned URL. Other signed-in devices download it through a short-lived signed CloudFront URL and cache the image locally.
- Operational metadata: request timestamps, error status, and audit events needed for security and reliability.

Plantjes cloud currently does **not** require email or phone number. It does **not** intentionally collect advertising identifiers or behavioral analytics.

## Notifications

- The Android app offers an opt-in **Daily watering reminder**. It is off by default and the notification permission is requested only when you turn it on.
- The reminder preference is stored locally on the device and is not included in backups or cloud sync.
- Reminders follow each plant's active watering schedule, including overdue plants, and are generated on the device without an account, internet connection, or third-party service. Notification text contains only the number of plants that need water, never plant names, notes, or photos.
- Tapping a reminder opens the **Care** tab's **Water** sub-tab on the device, after the normal start window and session restore; it sends no data.
- You can view or change notification permission at any time in Android Settings > Apps > Plantjes > Notifications.

## Device calendar handoff

- On Android, the optional **Add to calendar** action on a Care row opens a new all-day event draft in the calendar app you choose, using `ACTION_INSERT`.
- The draft contains the plant name, care type and resolved due date only; Plantjes does not share notes, locations or photos with the calendar app.
- Plantjes does not request calendar permissions, read your calendar or store event IDs. The calendar app decides whether to save or discard the draft, and its own privacy policy governs the saved event.

## Backups

- `.plantjes` backup files are unencrypted JSON files and may include embedded photo data.
- Anyone with a backup file can read its contents. Store backups securely.

## Retention and deletion

- Local data remains on your device until you delete it or clear app/browser storage.
- Cloud data retention/deletion controls are being implemented as part of the cloud migration. Until account deletion is fully available in-app, contact the maintainer for account/data deletion requests. Signing out clears the stored cloud session and local sync outbox/snapshot metadata.
- Removing a plant photo clears its cloud key and the cached copy on syncing devices. Uploaded photo objects may remain in cloud storage until account/data deletion is available; abandoned pending uploads expire after 7 days.

## Security

- Data in transit to Plantjes cloud endpoints uses HTTPS.
- Cloud data is stored in AWS services configured by the Plantjes project (Cognito, DynamoDB, S3) with encryption at rest provided by AWS-managed service encryption in the current pilot.
- No system can guarantee perfect security; report concerns via `SECURITY.md`.

## Changes

This privacy statement will be updated as cloud sync features evolve (account export/delete UI, photo object retention, deletion details).
