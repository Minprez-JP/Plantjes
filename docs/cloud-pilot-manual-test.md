# Cloud pilot manual test plan

**Status:** Ready for the browser and Android cloud pilot after the client/API changes are merged and deployed. Includes plant fields and plant photos.\
**Backend:** `https://ekyjjjof79.execute-api.eu-north-1.amazonaws.com`  
**Test account:** Use the existing Cognito test user and its privately held credentials. Never copy credentials, tokens, or real journal data into this file, screenshots, logs, or issues.

## What this test covers

The pilot syncs supported plant fields and plant photos between browser/Android local Dexie databases and the AWS API. Photo uploads use a short-lived presigned S3 PUT; downloads use a short-lived signed CloudFront GET and are cached back into the local photo Blob. The pilot does not include account activation, password changes, or a full backup file. Use the already-provisioned test account.

## Preconditions

- The client change containing cloud auth and sync is merged and installed from `main`.
- Configure `VITE_PLANTJES_API_BASE` to the backend URL (for example via ignored `.env.local`).
- Configure `VITE_PLANTJES_PHOTOS_UPLOAD_ORIGIN` and `VITE_PLANTJES_PHOTOS_CDN_ORIGIN` from the deployed stack Outputs. Photo upload and download stay disabled if either is empty.
- For a local web test, run `npm run dev` from `http://localhost:5173`.
- For Android cloud sync, build with `npm run mobile:cloud-build`. Capacitor's Android WebView origin is `https://localhost`; it must be in API CORS. The deployed pilot CORS allowlist must also include `http://localhost:5173` and `http://localhost` for web development.
- For a hosted web test, add the exact HTTPS site origin to API CORS and redeploy before building/releasing the client.
- Use two clean browser profiles on different sessions, both signing in to the same test account. Do not clear or overwrite any personal browser database.
- Keep DevTools open to the Network and Console panels. Do not record `Authorization` headers, request bodies, passwords, or token values.

## A. Browser login

1. Open the configured web app in browser profile A.
2. Open **Account**. Confirm the cloud login form is available and the local backup controls remain available.
3. Try an intentionally incorrect password. Confirm login fails with a generic error and no token is persisted.
4. Sign in with the existing test user. Confirm the account name is shown and the session is retained only for the current browser tab/session.
5. In DevTools Network, confirm calls go only to the configured Plantjes API over HTTPS. Confirm there are no calls to third-party origins.
6. Refresh the page. Confirm the session refreshes or remains signed in, and the request does not fail with an expired-token error.

**Pass:** correct login succeeds; incorrect login fails generically; no credential/token is exposed in UI, console, or test evidence.

> Passed: correct login succeeds, and the same account works across two devices.

## B. First-device push

1. In profile A, add a uniquely named plant, for example `Cloud Pilot <date>-A`.
2. Include ordinary supported fields: species, location text, watering interval, notes, and one care detail.
3. Add a plant photo. Confirm the photo preview appears and the local save succeeds.
> Passed through this point.
4. Wait for the account sync status to report completion. If it reports an error, record only the error code/status, not the request body or token.
> Use the account window's **Sync cloud DB** action and wait for the status line to report the last sync time.
5. Edit the plant's note and save. Wait for sync completion again.
6. Reload profile A and confirm the plant, photo, and edit remain present locally.

**Pass:** the plant, photo, and edited supported fields upload without a rejected change or unresolved conflict.

## C. New-browser pull and round-trip edit

1. Open the app in clean browser profile B.
2. Sign in to the same test user.
3. Wait for the initial pull to finish. Confirm the plant created in profile A appears with the same supported values and its photo.
4. In profile B, change the note and wait for sync completion.
5. Return to profile A and trigger a sync (reload if needed). Confirm the profile-B note appears in profile A.
6. Add a second plant with a different photo in profile B; verify it and its photo appear in profile A after sync.

**Pass:** a fresh browser receives cloud records and photos; an edit made in either browser reaches the other; no duplicate plant is created by reload/retry.

## D. Offline queue and recovery

1. In profile A, disable network access using browser DevTools.
2. Add or edit a plant. Confirm the local save succeeds and cloud sync reports an error without losing the local change.
3. Restore network access.
4. Reload the app or make another edit to trigger another sync attempt.
5. Confirm the queued change reaches AWS and then appears in profile B.

**Pass:** local-first behavior is preserved while offline; retry after reconnection delivers the pending change once.

## E. Logout and re-login

1. Log out of profile A while online.
2. Confirm local plant records remain available and the account UI shows signed out.
3. Sign back in and wait for sync.
4. Confirm records are reconciled without duplicates and no stale session is used.

**Pass:** local journal remains intact; sign-out clears the local cloud session; subsequent sign-in can sync again.

## F. API/CORS smoke checks

For a local web build, verify these expected behaviors:

1. `GET /health` returns `200`.
2. A preflight request from `http://localhost:5173` is accepted and returns that exact `Access-Control-Allow-Origin` value.
3. An Android WebView preflight from `https://localhost` is accepted and returns that exact origin.
4. A preflight request from an unlisted origin is not granted an allow-origin header.
5. With a valid signed-in test session, `/v1/sync/changes` accepts a one-plant update and `GET /v1/sync` returns it to another signed-in client.
6. A malformed or too-large payload is rejected; do not generate large-volume or brute-force traffic against the live pilot.

Never paste token-bearing curl commands or full request/response bodies into the report.

## H. Android cloud sync

1. Build the opt-in Android client with `npm run mobile:cloud-build` using the configured API base, then install the debug APK.
2. In Android Account, sign in with the existing test account. Confirm the login request succeeds and the Account UI shows sync status.
3. Add a uniquely named plant with a camera photo in Android and wait for sync completion.
4. Sign in to the same test account in browser profile B. Confirm the Android-created plant, its supported fields, and its photo appear.
5. Edit a supported field in browser B. Trigger sync on Android (reload if needed) and confirm the edit appears there.
6. In Android airplane mode, add/edit a plant and confirm it remains locally saved. Restore network and trigger another sync; confirm the queued update reaches the browser.
7. Force-stop and reopen Android. Confirm local plants and photos remain, session recovery behaves safely, and no duplicate is created after another sync.
8. Check the device's network log: calls may go only to the configured HTTPS Plantjes API, S3 upload host, and CloudFront photo host. There must be no third-party requests.

**Pass:** supported plant fields and photos move both ways between Android and browser, local data survives offline/restart, and network traffic is restricted to the configured cloud origins.

## I. Photo upload, delivery, and removal

1. In profile A, replace the existing plant photo with a different image. Wait for sync completion.
2. Trigger a sync in profile B and confirm the new photo replaces the old cached image.
3. In profile B, remove the plant photo and wait for sync completion.
4. Trigger a sync in profile A. Confirm the photo disappears there too. The plant record must remain.
5. Add a photo on a plant that has not yet synced to the cloud. Confirm the upload happens only after the plant record is accepted; the photo must not fail with a missing-plant error.
6. Try an unsupported or oversized image through the normal picker. Confirm the app rejects it locally and keeps the previous saved photo.
7. In DevTools Network, confirm the upload PUT goes only to the configured S3 upload host and the photo GET goes only to the configured CloudFront host. Neither URL should appear in local storage or IndexedDB; only the returned object key is retained.
8. Allow a presigned upload URL to expire, then retry a failed upload. Confirm the app requests a fresh presign and still publishes the photo.

**Pass:** one photo per plant round-trips between profiles, removal propagates, type/size limits are enforced before upload, and the app contacts only the configured upload and delivery origins.

Cloud object lifecycle is not account-deletion complete. A photo referenced by a plant is kept for the lifetime of the account and is never expired for inactivity; an upload that is never referenced is removed after 7 days. Removing a photo clears its plant reference and local cache, but the previously referenced object remains until account deletion ships. Report the last point as a known pilot gap, not as photo-sync failure.

## J. Android stay signed in (#124)

1. Build and install the cloud APK, then sign in.
2. Back out of the app, swipe it away from recents, and reopen it. Confirm it opens signed in and syncs without asking for credentials.
3. Force-stop the app from Android settings, reopen it, and confirm the same.
4. Reboot the device or emulator, reopen the app, and confirm the same.
5. Background and foreground the app. Confirm the session is retained.
6. Enable airplane mode, force-stop, and reopen. Confirm the app stays signed in and reports an offline refresh instead of signing out.
7. Change the password on another device, then reopen the app online. Confirm it returns to the login form with a clear notice.
8. Log out, force-stop, and reopen. Confirm the app stays signed out.
9. Confirm `plantjes_session.xml` is excluded from Android backup and device transfer (inspect the extraction rules or a backup/transfer export).

**Pass:** a cold start stays signed in; revocation and logout clear the stored session; the session store is excluded from backup and transfer; and no token appears in WebView `localStorage`.

**Note:** Android persists the cloud session in an encrypted, Keystore-backed store. The web build still keeps it in memory plus `sessionStorage`.

## K. Android cold start and photo chooser (#128, #129)

1. Force-stop and reopen the cloud APK. Confirm the native splash hands off to the cream overlay with the plant-pot mark, an animated loading bar, and `version 1.5.2`, then reveals the journal without a long pause.
2. Turn on **Remove animations** in Android accessibility settings, force-stop, and reopen. Confirm the overlay does not animate and disappears cleanly.
3. Edit a plant, open **Picture**, and confirm there is one **Change image** button with the camera icon and no separate **Take photo**, rationale, or **Continue** step.
4. Tap **Change image** and confirm one Android chooser offers both the gallery and the camera. Choose a gallery photo, confirm the preview, and save.
5. Repeat with the camera entry. Confirm the photo is accepted without a permission prompt, and Android app info lists no Camera permission for Plantjes.
6. Cancel the chooser and confirm the current photo is unchanged. Try an unsupported format and a file over 15 MB; confirm the message is announced and the form still saves.

**Pass:** the cold start shows the branded splash and version, reduced motion is respected, and one styled button opens the combined gallery/camera chooser without any camera or storage permission.

## L. Shared device: sign-out wipe and start window (#130)

1. On a cloud build, sign in and add a uniquely named plant with a photo.
2. In the Account dialog or mobile Account screen, tap **Log out** once. Confirm it asks again with **Log out and delete data** and a warning, and that the first tap does not sign out.
3. Tap **Cancel**. Confirm the session and journal remain. Repeat, then wait about six seconds without acting; confirm the confirm state reverts on its own. Repeat once more and switch tabs or apps; confirm it also reverts.
4. Confirm **Log out and delete data**. Confirm the app returns to the start window, the plant is gone, and no photo or note is visible or announced.
5. Force-stop and reopen. Confirm the start window still appears. Choose **Use local** and confirm the journal is empty.
6. Add a local plant, force-stop and reopen, and choose **Use local** again. Confirm the local plant is kept across restarts.
7. Sign in with the cloud account from step 1. Confirm the cloud journal loads with the original plant and photo, and sync completes.
8. Export a `.plantjes` backup, then reset the password from the Account surface. Confirm the password change signs out and wipes the local journal like sign-out.
9. On the web, sign in, close the tab without logging out, and open the app again. Confirm the start window appears, warns that the device holds a journal from a previous cloud sign-in, and that **Use local** opens that copy.
10. Confirm the start window exposes only **Sign in** and **Use local** to a screen reader, and that the app renders no plant names, photos or counts before a choice.
11. On Android, inspect the backup and device-transfer rules or a transfer export. Confirm `app_webview/` and `plantjes_session.xml` are excluded.

**Pass:** sign-out and password change delete the local journal and sync history; the two-step confirm always reverts; every signed-out cold start gates the journal behind **Sign in** / **Use local**; the local journal survives restarts; and the WebView data and session are excluded from Android backup.

## M. Android backup export and restore (#138)

1. On the cloud APK, add a plant with a photo, then open **Account** → **Local backup** → **Export backup**.
2. Keep or edit the name and tap **Export**. Confirm Android's system Save-as picker opens with the requested `plantjes-backup-YYYY-MM-DD.plantjes` name.
3. Choose a folder such as **Downloads** and confirm the picker closes. Confirm the dialog reports success only after that.
4. Use the device file manager or `adb shell ls -la /sdcard/Download` to confirm the `.plantjes` file exists and is non-empty.
5. Import that file in a clean install or browser profile. Confirm plants, locations, photos, notes and care fields match the source journal.
6. Repeat **Export backup** and tap **Cancel** in the Save-as picker. Confirm the export dialog stays open, no success message appears, and no file is created.
7. Sign in to a cloud account on a device that still holds local-only plants, then cancel the safety-backup picker. Confirm the local journal is not replaced and the Account status explains that the backup was not saved.
8. Confirm the APK still declares no storage permission and Android app info lists only the expected permissions.
9. Repeat the same export on desktop and confirm the normal browser download still works.

**Pass:** Android opens the Save-as picker, writes the file to the chosen folder, restores it without data loss, and never reports success on cancel or failure. Desktop export is unchanged.

## Results to record

- App commit/build identifier and browser/Android version.
- Test profile labels A/B (not usernames).
- Pass/fail per section and timestamp.
- Error code/status and request ID only, if available.
- Whether any duplicate, missing, or conflicting plant fields appeared.

Do not record credentials, tokens, real plant data, photos, or raw authenticated request/response bodies.
