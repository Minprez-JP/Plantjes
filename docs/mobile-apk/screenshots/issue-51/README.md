# Issue #51 — in-app camera capture evidence

Captured from a locally built `v1.2.3` debug APK on an Android emulator. The gallery/file input was left unchanged, and every permission check below was read from Android's installed-package state with `adb shell dumpsys package nl.plantjes.app`.

## Device and build

| Item | Value |
| --- | --- |
| AVD | `Pixel_10` (Android 17 Google Play x86_64 image) |
| Android version (`ro.build.version.release`) | `17` |
| Device model (`ro.product.model`) | `sdk_gphone64_x86_64` |
| Application id | `nl.plantjes.app` |
| APK version | `versionCode=123`, `versionName=1.2.3` |
| Install command | `adb install -r app-debug.apk` |
| Camera permission declared | `android.permission.CAMERA` |

## Permission timeline

| Step | Observed state |
| --- | --- |
| Fresh install and app home screen | `android.permission.CAMERA: granted=false` |
| Picture tab showing **Take photo** and the unchanged gallery input | Still `granted=false`; no OS prompt was shown |
| After tapping **Take photo** | In-app rationale only; still `granted=false` |
| After tapping **Continue** | OS prompt: “Allow Plantjes to take pictures and record video?” |
| After tapping **Don't allow** | `granted=false`, flags include `USER_SET`; app showed “Camera access is off. You can still choose a photo from the gallery.” and stayed in the form |
| After explicitly granting `CAMERA` for the capture check | `granted=true`, flags include `USER_SET` |

## Screenshots

| File | What it shows |
| --- | --- |
| [`01-home.png`](./01-home.png) | App launched on the collection screen before any permission request |
| [`02-picture-tab.png`](./02-picture-tab.png) | Picture tab with **Take photo**, its local-only explanation, and the unchanged gallery file input |
| [`03-rationale.png`](./03-rationale.png) | In-app rationale with **Continue** / **Not now**; OS permission still not requested |
| [`04-permission-prompt.png`](./04-permission-prompt.png) | Android runtime camera permission prompt, shown only after **Continue** |
| [`05-denied.png`](./05-denied.png) | Denial is non-blocking: gallery remains available and the form still works |
| [`06-camera-app.png`](./06-camera-app.png) | Camera app opened after an explicit granted capture |
| [`07-captured-preview.png`](./07-captured-preview.png) | Captured image appears as a local blob-URL preview with “New photo, saved when you save the plant.” |
| [`08-after-cancel.png`](./08-after-cancel.png) | Cancelling a second capture leaves the existing photo preview unchanged |

## Cache cleanup

The app-private cache was inspected after a successful capture and after cancelling a second capture:

```text
$ adb shell run-as nl.plantjes.app ls -la /data/data/nl.plantjes.app/cache
...
drwx--S--- 3 u0_a235 u0_a235_cache 4096 ... Crash Reports
drwx--S--- 6 u0_a235 u0_a235_cache 4096 ... WebView
```

No `PIC_*.jpg` / `PIC_*.png` camera files remained. The captured bytes had already been read into the form as a `File`, confirmed by the blob-URL preview; no external-storage permission or upload endpoint is used.

## Known device limitation

The emulator camera preview is synthetic. A shutter press plus **Done** sometimes leaves the stock camera app on its review screen; force-stopping that external camera app was used to exercise cancellation. In that case Plantjes returned to the form, kept the existing photo, and left no cache files behind.
