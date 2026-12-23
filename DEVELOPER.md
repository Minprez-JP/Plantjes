# Developer guide

This guide describes how **Plantjes.** is put together and where to make changes.
Contribution requirements and the account-approval policy are in
[CONTRIBUTING.md](./CONTRIBUTING.md). Security testing tooling, alert triage and
the requirement traceability matrix are in
[SECURITY_TESTING.md](./SECURITY_TESTING.md).

## Project layout

- `src/main.tsx` mounts the React application, imports the global stylesheet, and renders `App` inside `ErrorBoundary` and `React.StrictMode`.
- `src/App.tsx` is the page composition: it calls `usePlantJournal`, `useCloudAuth` and `useCloudSync`, lays out the header, overview, collection, sidebar, footer and dialogs, and gates a signed-out cloud cold start behind `StartWindow`.
- `src/components/` holds one presentational component per UI concern:
  - `TopBar.tsx` — brand, local-storage badge with hover/focus import-export actions, primary add action.
  - `OverviewStrip.tsx` — the three care counters and the next-feeding summary.
  - `CollectionSection.tsx` — collection heading, filter/search controls, bulk-watering bar, and the loading, empty, no-results, and grid states.
  - `FilterTabs.tsx` — the environment filter group.
  - `FilterSelect.tsx` — the compact native selects for the location and care filters.
  - `PlantCard.tsx` — a single memoized plant card, including its local photo object URL and care action buttons.
  - `CareSidebar.tsx` — watering list, feeding list, and privacy note.
  - `EmptyState.tsx` — first-run prompt.
  - `PlantDialog.tsx` — the five-tab add/edit form, local field state, keyboard tab handling, validation feedback, and the single native image-chooser action.
  - `CareDialog.tsx` — the read-only pruning details dialog (with edit mode) opened from a plant card.
  - `ExportDialog.tsx` — backup file-name entry, validation, and download action.
  - `ImportDialog.tsx` — `.plantjes` file picker, parse feedback, replacement preview, and confirmation.
  - `SiteFooter.tsx` — page footer.
  - `SplashScreen.tsx` — Android cold-start overlay with the plant-pot mark, loading bar, and package version.
  - `StartWindow.tsx` — signed-out cold-start gate with **Sign in**, **Use local** and the password challenge.
  - `CloudSignInForm.tsx` — one account-name/password form reused by the desktop dialog, the mobile account screen and the start window.
  - `AccountDialog.tsx` — desktop account surface: shared sign-in form, sync status, manual sync, password reset and two-step logout.
  - `ErrorBoundary.tsx` — last-resort render-error fallback with a reload action.
- `src/hooks/` holds stateful React logic:
  - `usePlantJournal.ts` — owns the plant collection, loading, persistence, derived watering rows, feeding rows, and the plant/pruning/note/backup dialog state and actions. `clearJournalState` drops every in-memory row and dialog after a sign-out wipe.
  - `useCloudAuth.ts` — restores, refreshes, signs in and signs out the cloud session; exposes `restoring` for the splash and wipes the local journal on sign-out and password change.
  - `useCloudSync.ts` — serializes cloud sync runs and exposes status plus `syncNow`.
  - `useLogoutConfirm.ts` — the two-step, auto-reverting sign-out confirmation.
  - `useStoredPhotoBackfill.ts` — the one-time stored-photo recompression pass.
  - `useObjectUrl.ts` — creates and revokes a blob object URL.
- `src/lib/` holds framework-free domain logic:
  - `dates.ts` — watering and feeding countdowns plus date labels.
  - `localJournal.ts` — clears every local journal table in one transaction and reports whether a cloud snapshot exists on the device.
  - `imagePicker.ts` — the Capacitor adapter that opens the native gallery/camera chooser and returns a normal validated `File`.
  - `plants.ts` — winter hardiness, temperature/humidity/soil formatting, row derivation, combined filtering, location derivation, room selection, and due selection for watering and feeding.
  - `backup.ts` — the versioned `.plantjes` document format, export serialization, file-name rules, and defensive import parsing/validation.
  - `locations.ts` — location name normalization, validation, duplicate matching, and alphabetical sorting.
  - `plantForm.ts` — default form values plus `FormData` parsing and validation for the plant form and the care shortcut.
  - `plantRecord.ts` — pure record assembly, including the feeding save/timestamp rules.
  - `constants.ts` — shared text/height limits, option allowlists (including soil), and the fallback image.
  - `__tests__/` — Vitest coverage for date, row, form, location, record, backup, and plant-dialog tab behavior.
- `src/types.ts` holds app-level types (`Filter`, `CareFilter`, `PlantFilters`, `PlantFormValues`, `CareDetails`, `PlantRow`, `PlantFormSubmission`, `AddLocationResult`). `CareDetails` covers the optional soil and pruning fields; the care shortcut dialog saves pruning fields only.
- `src/db.ts` defines the `Plant` and `PlantLocation` data types and the Dexie IndexedDB database, including the reusable location table, storage of uploaded photo blobs, and optional soil and pruning details on plant records.
- `src/image.ts` downscales and re-encodes photos before storage, and checks whether an existing stored photo should be recompressed.
- `src/styles.css` contains the design tokens, page styling, responsive layout, and component styles, including the self-hosted `@font-face` declarations.
- `index.html` supplies the HTML entry point, page title, metadata, font preloads, referrer policy, and favicon.
- `vite.config.ts` configures Vite with the React plugin, injects the production security meta tag, and defines `__APP_VERSION__` from `package.json` for the splash.
- `vitest.config.ts` configures the Node-based unit test runner.
- `.github/workflows/ci.yml` installs from the lockfile, audits dependencies, runs the tests, and builds on push and pull request.

Keep components presentational and side-effect free, put React state in hooks, and keep pure calculations in `src/lib` so they stay easy to reason about and test.

## Runtime and data flow

1. `main.tsx` mounts `App` into the `#root` element.
2. `App` calls `usePlantJournal`, which starts with an empty plant list and location list, a loading state, and a mount effect that reads all plant records and saved locations from `plantDatabase` (guarded against unmount).
3. The resulting lists are held in hook state. Once per load, photos larger than 256 KB are recompressed sequentially and written back so older records do not keep multi-megapixel originals. Watering rows, watering due rows, feeding due rows, the tracked-feeding count, and the next-feeding label are memoized in the hook and only recalculated when the plant list changes; the combined filter/search pass and the location option list are memoized in `CollectionSection`.
4. Create, edit, water, and delete actions write directly to the Dexie tables and then update the matching item in hook state, so the app does not re-read every plant and photo after each action. The initial load is the only table read. Adding a location writes one `locations` row and appends it to hook state. Bulk watering writes every selected plant inside one Dexie transaction, then updates hook state once; a failed transaction leaves all records unchanged and sets the shared action error.
5. Export builds the versioned document from the current hook state, serializes embedded photos, and triggers a browser download; import parses and validates the chosen file before `usePlantJournal.importJournal` clears and rewrites both Dexie tables in one transaction, then replaces hook state. A failed import rolls back and leaves the current collection in place.
6. `CollectionSection` owns the environment, location, care, and search filters because no other part of the page uses them; the visible rows also define the bulk-watering group. All other page state (plants, dialog, loading, errors) lives in `usePlantJournal`.

There is no API server or shared application state outside the browser database. Different browsers and devices do not sync records, and feeding metadata is stored alongside each plant record on the same device.

## Data model and persistence

`src/db.ts` exports:

- `PlantEnvironment`, restricted to `'Indoor' | 'Outdoor'`.
- `Plant`, the stored plant record shape.
- `PlantLocation`, a saved location with its display name and comparison key.
- `plantDatabase`, an instance of `PlantDatabase` extending Dexie.

The database name is `tend-plant-journal`, a pre-release identifier retained so existing journals keep loading; it is not the product name. Renaming it requires a migration that copies records from the old database. The `plants` table uses schema `++id, name, environment, location`; `id` is the auto-increment primary key, and `name`, `environment`, and `location` are indexed. The other plant fields are stored on each record but are not indexed. The optional soil, feeding, pruning, and care-schedule fields were added without a schema version bump for the same reason. The `locations` table uses schema `++id, &normalizedName`; the unique index is the final duplicate guard, and `name` holds the display spelling.

Plant fields are:

| Field | Purpose |
| --- | --- |
| `id` | IndexedDB-generated record ID; optional before insertion. |
| `name`, `species` | Plant's display name and species/variety. |
| `environment`, `location` | Indoor/outdoor classification and the display name of a saved location. `location` is stored as a plain string so plant records do not need a migration; an empty string means no location. |
| `light`, `minTemperature`, `maxTemperature`, `minHumidity`, `maxHumidity` | Recorded care preferences; temperatures are optional whole-number Celsius values from -100 to 100 and humidity is an optional whole-number percentage range. Neither is measured automatically. |
| `winterHardy` | Derived boolean: `true` when `minTemperature` is set and `<= -10`, otherwise `false`. It is stored with every plant but is only displayed on outdoor plant cards that have a minimum temperature; it is not an editable form field. |
| `draftSensitive` | Boolean set from the indoor-only "Not resistant to drafts" checkbox. It is always `false` for outdoor plants and is only displayed on indoor cards when `true`. |
| `waterEveryDays` | Legacy positive integer interval kept for compatibility; `wateringSchedule.defaultIntervalDays` is the schedule source of truth. |
| `lastWateredAt` | ISO timestamp of the most recent watering action. |
| `wateringSchedule` | Optional `CareSchedule`: a required-in-practice default interval plus up to `MAX_CARE_SCHEDULE_WINDOWS` annual override windows. |
| `fertilizerType` | Optional allowlisted fertilizer type. It is independent of feeding schedules, so it can be set before a schedule exists. |
| `fertilizeEveryDays` | Legacy optional positive integer interval kept for compatibility; feeding windows decide whether feeding is tracked. |
| `lastFertilizedAt` | ISO timestamp of the most recent fertilizing action; cleared when feeding is untracked. |
| `feedingSchedule` | Optional `CareSchedule` with no default interval. Each `MM-DD` window is inclusive and may wrap New Year; an empty window list means feeding is untracked. |
| `createdAt` | ISO timestamp set when the record is first created. |
| `notes` | User-entered free text managed by the note dialog; line breaks are preserved and the stored value is trimmed. Empty or whitespace-only notes count as missing. |
| `edibility`, `toxicity` | Edible yes/no selection and toxic-for-pets selection. |
| `soilDrainage`, `soilComposition`, `soilPh` | Optional soil details stored as allowlisted string unions. Unset values are omitted; none of these fields is indexed. |
| `pruningTime`, `pruningNotes` | Optional free text for when to prune and how to prune. Values are trimmed; a blank entry clears the field when the pruning dialog or form saves. |
| `expectedHeightCm`, `heightAfterPruningCm` | Optional positive whole-number heights in centimetres, capped at `MAX_PLANT_HEIGHT_CM`. Blank entries stay `undefined`. |
| `imageBlob` | Optional uploaded image stored as a `Blob` inside the same IndexedDB plant record. Older records without this property continue to work. |
| `imageOptimized` | Optional flag set after a photo has been compressed or checked, so the startup pass does not re-encode it on every load. |

When adding a plant, `createdAt`, `lastWateredAt`, and the feeding timestamp are initialized to the current time when the schedule is enabled. Editing uses `put` with the existing ID and preserves the existing watering and feeding timestamps for active schedules. Soil and pruning details are part of `PlantFormValues`, so the Soil and Care tabs write the same record as the other fields; the pre-filled controls mean an edit keeps existing values unless the user changes them. Notes are deliberately not part of `PlantFormValues`: `buildPlantRecord` carries `previous.notes` forward when the add/edit form saves, and the note dialog updates only `notes`. Watering updates only `lastWateredAt`; fertilizing updates only `lastFertilizedAt`. Saving the pruning shortcut dialog updates only the pruning fields. Deletion removes the record after browser confirmation.

`src/lib/careSchedule.ts` owns the recurring-care model, its compatibility migration, the shared interval resolver, and the schedule editor's form parser. `normalizeCareScheduleFields` keeps a valid stored schedule; otherwise it fills the watering default from `waterEveryDays` and converts a legacy `fertilizeEveryDays` into a whole-year `01-01` to `12-31` window. An explicitly empty feeding window list stays untracked even when a legacy interval remains. Invalid month/day values, non-positive or non-integer intervals, and extra windows are dropped. A missing or invalid `lastFertilizedAt` is healed to the load time only when a feeding window is active; watering timestamps missing from malformed records are healed the same way. `normalizePlantSchedules` is applied on Dexie load, after cloud reload, on import, and when `buildPlantRecord` saves. `usePlantJournal` writes migrated records back with `bulkPut` but keeps the in-memory copy if that write fails, so an old journal never becomes unreadable because of the migration. `resolveWateringInterval` and `resolveFeedingInterval` drive the due helpers. `parseScheduleForm` validates the editor at the form boundary and turns month ranges into `MM-01` start dates and last-day-of-month end dates (29 February for a recurring February end), and `applyCareSchedule` applies its result; the schedule windows are the source of truth, while `waterEveryDays`, `fertilizeEveryDays`, and `lastFertilizedAt` are mirrored for compatibility until later backup and cloud-sync issues carry the schedule fields directly. The add/edit form keeps its single-interval controls during migration, but when a plant already has custom windows a form save preserves those windows rather than replacing them with a whole-year window. `.plantjes` backups and cloud sync now carry both schedule fields; legacy interval fields remain as compatibility mirrors for older records.

The photo upload is read from the form as a `File`, downscaled to at most 1600 px on its longest side, and re-encoded (WebP where supported, otherwise JPEG) before being written with the plant record. Re-encoding is skipped when the source is already small or cannot be decoded, and the smaller of the original and optimized blob is kept. New uploads are marked with `imageOptimized`; the startup pass marks older photos after checking them once. IndexedDB structured-clones the blob, so it remains stored across page reloads. Since `imageBlob` and `imageOptimized` are not indexed fields, adding them does not require changing the current Dexie object-store schema version; pre-existing records simply have no blob until a photo is uploaded. Removing a stored photo clears `imageBlob` and resets `imageOptimized` on the updated record.

On native Android, the Picture tab shows one **Change image** button. It opens a single Android chooser that offers the gallery and the camera; `imagePicker.ts` calls the local `PlantjesImagePicker` plugin, which uses `ACTION_GET_CONTENT` with `ACTION_IMAGE_CAPTURE` as an initial chooser intent. The app declares **no** `CAMERA` or storage permission: the camera app owns the capture permission, writes into an app-private cache file through the existing FileProvider, and the plugin reads the bytes and deletes the file immediately. The helper checks the MIME allowlist and 15 MB cap before creating a `File`, then the existing form and `savePlant` path downscales and stores it exactly like a gallery upload. Cancel or rejection leaves the current photo untouched. On the web build the same button opens the hidden file input, so both platforms share one control and one save path.

On native Android, **Export backup** cannot use the web blob-anchor download because the WebView ignores it. `backup.ts` builds the same `.plantjes` JSON and calls the local `PlantjesBackup` plugin, which launches `ACTION_CREATE_DOCUMENT` and writes the UTF-8 bytes to the chosen URI through `ContentResolver.openOutputStream`. The plugin needs no storage permission and adds no dependency. Its result is `saved`, `cancelled` or `failed`; `saved` is returned only after the stream is written and closed. The web build keeps the browser download.

When rendering a card, the `useObjectUrl` hook creates a temporary object URL from `imageBlob` with `URL.createObjectURL`. Its effect cleanup revokes the URL when the component unmounts or its blob changes. The URL is only a display handle; it is not persisted. `PlantCard` displays the photo through an `<img loading="lazy" decoding="async">`, which lets the browser decode off-screen cards on demand instead of holding every full bitmap in memory. The uploaded blob is shown when present; otherwise, the app uses the decorative fallback image. `PlantCard` is memoized and receives stable callbacks, so typing in search or changing filters does not re-render unchanged cards. The edit form preserves an existing blob unless a replacement is selected or the remove-photo checkbox is checked.

Older version-1 records may contain an unused `imageUrl` property from the former URL-based photo field. The current app does not read or display that property, and it is dropped naturally when such a plant is saved again. Since it was not an IndexedDB index, no schema-version change is needed.

The database is currently at Dexie schema version 3. Version 3 adds the `locations` table and its unique `normalizedName` index; the `plants` object store is unchanged, and there is no data migration. Location names are trimmed, whitespace-collapsed, NFKC-normalized, and lowercased before they are compared, and `src/lib/locations.ts` owns those rules. Existing free-text plant locations are deliberately not seeded into the new list during this beta: a plant with a legacy value keeps it on its card, but editing that plant shows `No location` until a saved location is chosen. Reset the browser's plant journal or recreate records against the new location list if testing old beta data.

If indexed fields or the object-store key path need to change, increment the Dexie schema version in `src/db.ts` and provide an appropriate migration for existing users.

### Backup format

`src/lib/backup.ts` owns the portable `.plantjes` format. It is JSON with `format: "plantjes"`, an integer `version` (`2`; version `1` remains importable), `exportedAt`, a deduplicated location-name list, and a plant array. Plant records are exported without local database IDs, and version 2 includes `wateringSchedule` and `feedingSchedule`; photos are embedded as MIME-typed base64 data URLs so one file is a complete restore source. `imageOptimized` is preserved, and `imageBlob` is reconstructed on import. Version 1 files keep working: legacy `waterEveryDays`, `fertilizeEveryDays`, and `lastFertilizedAt` are read and normalized through the same schedule helper, so an old feeding interval becomes a whole-year `01-01` to `12-31` window. Import writes the backup's saved locations plus every room assigned to an imported plant, so the location picker is populated on a fresh browser.

Export names are trimmed, stripped of a typed extension, checked against unsafe/reserved file-name rules, length-capped, and always returned with `.plantjes`. The web build saves through a blob download; native Android opens the system Save-as picker and writes the same JSON, so a no-op cannot be reported as success. Import checks the extension and the 100 MB file cap in the dialog, then `parsePlantjes` rejects invalid JSON, wrong formats, newer or unsupported versions, missing plant lists, malformed records, invalid dates/intervals/ranges, invalid pruning heights, unsupported select values, unsafe image MIME types, and oversized embedded photos. Text limits, location normalization, and winter-hardiness derivation are reused from the same helpers as the forms. Schedule fields pass through `readCareScheduleField`: invalid windows are dropped, lists are capped at twelve, and a non-object field is ignored without rejecting the rest of the plant. Invalid locations or a location missing from the saved list are added to the imported location list.

Import is a replace operation, not a merge. The confirmation dialog shows plant, location, and photo counts plus the number of current records that will be lost. `usePlantJournal.importJournal` clears both tables and uses `bulkAdd` inside one read-write transaction; only after the commit does it replace hook state. The current filters remain in `CollectionSection`, which automatically resets a location filter that no longer exists.

## Watering and collection logic

The date helpers live in `src/lib/dates.ts`; recurring-interval resolution lives in `src/lib/careSchedule.ts`; row derivation, filtering, and range formatting live in `src/lib/plants.ts`.

`resolveWateringInterval` and `resolveFeedingInterval` choose the interval from the local calendar date being evaluated. Window ends are inclusive; equal start and end dates mean the whole year; a smaller end date wraps over New Year. Watering always has a result because an active override wins and otherwise the stored default, legacy interval, or seven-day fallback applies. Feeding returns `null` outside every window and for an explicitly empty schedule. `nextFeedingWindowDate` returns the earliest date at or after a candidate that is covered by a valid feeding schedule, so feeding due dates skip closed seasons instead of landing outside every window. Overlapping stored windows are malformed and fail closed: watering uses its default and feeding is untracked. Invalid windows and intervals are ignored, so malformed data cannot throw or make a plant permanently unschedulable.

- `daysUntilWatered(plant)` calculates `resolvedIntervalDays - floor((now - lastWateredAt) / 24 hours)` from the schedule covering `now`.
- `daysUntilFertilized(plant)` calculates the countdown from the feeding interval; it returns `0` when an interval exists but `lastFertilizedAt` is missing, so such records are due immediately instead of being permanently scheduled but never due. When the next interval lands outside every feeding window, the countdown targets the next feeding window start; outside a valid window it counts down to the next window, and invalid or empty schedules return `null`.
- `nextWateredAt(plant)` returns the next watering date from the resolved interval; a missing or invalid timestamp is treated as due now.
- `nextFertilizedAt(plant)` returns the next feed date, skipping to the start of the next feeding window when the interval lands outside every window; a missing timestamp is treated as due now, and an invalid or empty schedule returns `null`.
- A result of zero or less means the plant is due. Due plants are sorted by most overdue first.
- `formatDue` and `formatLastWatered` turn watering day counts into short labels. Feeding uses the overview date formatter instead of a separate due-label helper.
- `toPlantRows` precomputes both `daysLeft` and `fertilizerDaysLeft` per plant. `selectDueRows` and `selectFertilizerDueRows` derive due plants from all plants, independent of the current collection search/filter. `countTrackedFeeding` counts plants with a feeding schedule. `formatNextWatering` returns `Due now`, the earliest upcoming watering date, or `No plants yet`; `formatNextFeeding` returns `Due now`, the earliest upcoming date, or `Not scheduled`. The overview shows both labels from the same resolvers. The watering list and feeding list each display at most five entries and report any additional count.
- `filterPlantRows` combines four filters with AND: environment, location, care state, and search. Location matching reuses `normalizeLocationName`, so case and surrounding whitespace do not split a group. The care filter uses `isWateringDue` (`daysLeft <= 0`) or `isFeedingDue` (tracked feeding with `fertilizerDaysLeft <= 0`). Search is case-insensitive and checks only name, species, and location. Visible plants are sorted by soonest watering date.
- `listPlantLocations` derives the location-filter options from the plants themselves, omits empty locations, deduplicates case-insensitively, and sorts alphabetically. A location that disappears from the collection resets the filter to `Any location`.
- Bulk watering uses the visible rows as its group. `Water due` selects visible rows with `isWateringDue`; `Water all shown` selects every visible row after confirmation. `waterPlants` writes the whole batch in one Dexie transaction with a shared `lastWateredAt`, then updates hook state once and returns whether the batch committed.
- Mobile room watering uses `listPlantLocations` for the room picker and `selectRoomRows` for every plant in the chosen room, due or not. The sheet keeps a local set of excluded plant IDs, and **Water plants (N)** sends only the remaining plants through the same `waterPlants` transaction. Excluding everyone disables confirmation and shows an empty-state message.
- `formatTemperatureRange` displays the normalized values as `minimum–maximum°C`, using a typographic minus sign for negative values (for example, `−10–30°C`).
- Winter hardiness uses the shared `WINTER_HARDY_THRESHOLD` constant (`-10`): values at the threshold are hardy. Saving recomputes the stored boolean from the minimum temperature; an unset minimum makes it `false`, and the badge is hidden until a minimum is provided.
- `PlantCard` displays the winter-hardiness badge only when `environment` is `Outdoor`; the value remains stored for indoor plants but is not shown. The draft-sensitivity badge is the indoor counterpart: it appears only for indoor plants whose `draftSensitive` value is `true`.
- `formatSoilSummary` joins the set soil values in the fixed order **composition · pH · drainage** and returns `null` when none are set, so the summary line is omitted entirely. Pruning details are not formatted onto the card; the scissors action opens `CareDialog` instead.

The interval is measured in elapsed 24-hour periods, not calendar days; feeding dates projected onto the start of a feeding window are counted by local calendar date. Due status is computed when React renders or refreshes data. There is no timer or browser notification. Android adds an opt-in **Daily watering reminder** preference stored in device-local SharedPreferences through `PlantjesReminderPlugin` (`android/.../PlantjesReminderPlugin.java`) and `src/lib/reminderSettings.ts`; the setting is off by default, `POST_NOTIFICATIONS` is requested only after an explicit toggle, a denied permission leaves it off with the Android Settings path, and no notification content or preference leaves the device. The Account card explains that reminders follow each plant's watering schedule, including overdue plants. `wateringReminderSchedule` maps the next 30 local days to watering counts from the shared `careCalendar` projection, and `syncReminderSchedule` resends that map on app open, plant rows changes (including watering actions and cloud reloads) and settings changes; native `PlantjesReminderReceiver` stores only `YYYY-MM-DD` keys and counts, posts at most one local notification at 12:00 local time through `AlarmManager` and `NotificationCompat` when the day's count is above zero, and reschedules the next day's inexact alarm. No FCM, Play services, push token, exact-alarm permission, or third-party service is used, and notification copy contains only the plant count. Tapping the notification sets `EXTRA_OPEN_CARE_WATER` on `MainActivity`; `PlantjesReminderPlugin.consumeReminderTap` hands that one-shot flag to `App.tsx` on cold start and on `plantjes:reminder-open` from `onNewIntent`, and `MobileShell.tsx` routes to `#/care/water` only after the start window and session restore complete. The optional device calendar handoff uses `nextCareDayKey` from `careCalendar.ts` through `src/lib/deviceCalendar.ts` and `PlantjesCalendarPlugin.java`: `ACTION_INSERT` opens a new all-day draft in the user's calendar app with UTC midnight start and exclusive next-day end so time-zone changes never move the due day, and no `READ_CALENDAR`/`WRITE_CALENDAR` permission or Plantjes-side event tracking is added.

`src/lib/careCalendar.ts` is the shared projection for the mobile Calendar tab and the desktop Care schedule panel. `projectCareCalendar` maps each plant's next watering and feeding task onto a local calendar day key (`YYYY-MM-DD`) and returns per-day `wateringCount` and `feedingCount`; `selectCareDayDetail` returns the same day's plants grouped by normalized location (`plant.location || plant.environment`) with per-location counts, and `nextCareDayKey` exposes one plant's resolved next day for the device calendar handoff. Ranges are enumerated by local calendar date so DST and month/year boundaries do not add or drop days, and each elapsed-24-hour due instant is attributed to its local calendar day. Overdue tasks are attributed to today rather than retroactively to past days, invalid timestamps are skipped, and untracked feeding plants never appear in feeding totals.

## UI components and forms

`App` composes the page and passes hook state down; it holds only the account-dialog flag, the local-mode choice and the start-window warning. `usePlantJournal` owns the loaded plants, dialog visibility, the plant being edited, loading, and database/save error text. `CollectionSection` owns the environment, location, care, and search filters, the derived location options, the bulk-care bar, and its success notice because they only affect that section. `MobileShell` owns the selected screen, the Care tab's Water/Feed sub-tabs, hash navigation (`#/care/water`, `#/care/feed`, `#/calendar`, with legacy `#/water` and `#/feed` mapped forward), and the room-watering sheet's step, room, and exclusions; the sheet closes on success, shows a `role="status"` confirmation on the Care Water sub-tab and Calendar screen, and stays open on a failed batch so the shared error banner is visible. The mobile footer has Collection, Care, Calendar, and Account, and the Care nav badge shows the combined watering and feeding due count. Desktop keeps the Watering list and Feeding list in `CareSidebar` and adds the same `CareScheduleCalendar` panel below them, so web and Android read one projection from `src/lib/careCalendar.ts`; the only navigation difference is the mobile footer and Care sub-tabs versus the desktop sidebar.

- `PlantCard` presents a plant and dispatches callbacks for edit, delete, watering, fertilizing, schedule editing, and notes. It reads both countdowns from the `PlantRow` instead of recalculating them, and uses the row's evaluation time to resolve the current watering and feeding intervals for display. The watering fact shows only the resolved interval; the feeding row appears when feeding is tracked today or has configured windows, showing `Not scheduled` and hiding the feed action outside those windows. A `Fertilize` button is shown on the left of the footer when feeding resolves, using the gold accent plus the coral due style when due. The footer keeps the care actions on one row with the compact, icon-led last-watered date centered between them, even when feeding is enabled. Pruning details are available through the scissors action rather than repeated in the card text. Card actions also include one calendar button labelled `Edit care schedules for {name}`; it opens `ScheduleDialog` with Watering and Feeding tabs for the same plant.
- `EmptyState` offers the first-add action when the database has no records.
- `PlantDialog` supplies the add/edit form. Both create and edit use the same five tabs: **Main** (name, species, growing setting, origin, location, watering, fertilizer type, toxicity, edibility), **Environment** (light, draft sensitivity, temperature, humidity), **Soil** (composition, pH, drainage), **Care** (when to prune, expected mature height, height after pruning, pruning notes), and **Picture** (photo preview, one **Change image** button, and removal). The **Growing in** select stays on Main because indoor/outdoor is treated as core plant information; the Environment tab still reacts to it by showing draft sensitivity only for indoor plants. Every panel stays mounted and is hidden with the `hidden` attribute, so uncontrolled controls keep their values when the user switches tabs. The tablist uses roving `tabIndex`, Left/Right/Home/End keys, `aria-selected`, `aria-controls`, and labelled `tabpanel`s. The form uses `noValidate` so required controls on a hidden panel cannot trigger the browser's unfocusable-control error; `parsePlantForm` in `src/lib/plantForm.ts` returns the failing tab and field name, and the dialog switches to that panel before focusing and scrolling to the control. The same error is announced with `role="alert"`, identifies the tab, and marks the tab and control as invalid. `PlantDialog` uses native form controls and `FormData`; the name and watering interval are required. Feeding intervals are no longer edited here: `ScheduleDialog` owns the feeding windows and due calculation. The fertilizer type is always available and may be `Not set` even when no feeding schedule exists. Saving the plant preserves the saved feeding schedule and timestamp. Temperature and humidity bounds are optional and use whole numbers; negative temperatures are allowed. Validation rejects a minimum above the maximum and humidity outside 0–100, then maps the form to `PlantFormValues`; persistence errors come from `usePlantJournal` via the `error` prop. On cards, one-sided ranges render as `≤ max` or `≥ min`, and an unset range is omitted. Winter hardiness is deliberately derived rather than edited. The "Growing in" select on Main is controlled so the "Not resistant to drafts" checkbox on Environment can appear only while `environment` is `Indoor`; switching a plant to `Outdoor` saves `draftSensitive` as `false`. Room or spot is a controlled select backed by the `locations` table, with `No location` as the optional empty value. **Add location** opens an inline row instead of a nested dialog: Enter adds, Escape cancels, focus moves to the input and back to the select, and a duplicate name reuses the existing entry. `usePlantJournal.addLocation` validates and persists the name before updating hook state; `parsePlantForm` receives the saved list and rejects any location outside it, so tampered form data cannot store an arbitrary room name.
- `NoteDialog` owns note reading and editing. With no saved note it shows an empty state and an **Add note** action; with a saved note it shows the text with line breaks preserved (`white-space: pre-wrap`) and **Edit note**, **Clear note**, and **Close** actions. Edit mode validates through `parseNote` in `src/lib/notes.ts`, normalizes line endings, trims outer whitespace, and enforces the 2,000-character limit. `saveNote` writes only the `notes` field; a storage failure keeps the dialog open with an inline error. The dialog shares `useDialogFocus`, which focuses the marked control, closes on Escape, and restores focus to the card button.
- `CareDialog` is the pruning shortcut dialog opened from the plant card. It shows saved pruning details in a read-only view (like `NoteDialog`) with **Edit**, **Clear**, and **Close** actions; edit mode validates through pruning-only `parseCareForm` in `src/lib/plantForm.ts` (200-character pruning time, 2,000-character pruning notes, positive whole-number heights). Soil information is intentionally omitted because it is already shown on the card and edited via the Soil tab/form. Saving calls `saveCare`, which writes only the pruning fields; clearing writes empty/undefined pruning fields without touching soil. The dialog uses `useDialogFocus` for Escape handling and focus restoration.
- `CareScheduleCalendar` in `src/components/CareScheduleCalendar.tsx` renders the shared **Care schedule** view used by the mobile Calendar tab (`MobileShell.tsx`) and the desktop sidebar (`CareSidebar.tsx`): a **Tasks this week** overview with blue watering and terracotta feeding lines (both always visible), a month grid of totals-only day cells, and a day detail sheet listing plants grouped by normalized location with per-location counts and the existing `Watered` / `Fed` actions. Month navigation uses local calendar dates and marks today with `aria-current="date"` and the selected day with `aria-pressed`; room watering is offered from today's sheet and closes the day sheet before opening so Android back always closes one dialog at a time. `RoomWaterDialog` in `src/components/RoomWaterDialog.tsx` is shared with the mobile Care Water sub-tab.
- `ScheduleDialog` is the recurring-care editor opened from a plant card with **Watering** and **Feeding** tabs. The Watering tab shows the required default interval and optional override windows; the Feeding tab shows only windows and states that no windows means feeding is untracked. Each window uses `MonthRangePicker`, a year-free month-range popover with one 12-month grid plus a day interval; there are no individual day inputs. Picking a start month and then an end month closes the popover and stores the first day of the start month and the last day of the end month, so May to September becomes `05-01` to `09-30` and February to February becomes `02-01` to `02-29`. The grid highlights selected endpoints, months inside the range, and wrapped ranges such as September to March, with the wrap marked explicitly instead of relying on color alone. Windows can be added, edited in place, and removed up to `MAX_CARE_SCHEDULE_WINDOWS`, and the live summary uses the same plain-language formatter as `Water every 28 days from 1 September to 31 March` or `Feeding is not tracked`. `MonthRangePicker` uses the app's theme tokens on web and inside the Android bottom-sheet dialog; Android has no standalone month-only system picker, so this shared control keeps behavior identical across platforms. Submitting goes through `parseScheduleForm`, which rejects missing or invalid months, decimal or out-of-range intervals, and overlapping annual windows with wraparound awareness. Failures are announced with `role="alert"`, mark the exact control with `aria-invalid`, and focus it. `useDialogFocus` handles Escape and focus restoration, and Escape inside an open month picker closes only the picker first. A save error from `saveSchedule` keeps the dialog open with an inline error.
- `TopBar` keeps the **Saved on this device** badge as the backup entry point. Import and Export live beside it, are visually revealed on hover or keyboard focus, and become always visible on touch devices (`@media (hover: none)`) and small screens. Both are real buttons with accessible names, so keyboard and screen-reader users do not need hover.
- `ExportDialog` prefills a date-based file name, validates it with `normalizeBackupName`, and calls `usePlantJournal.exportJournal`. A failed or cancelled save keeps the dialog open; only a completed write closes it.
- `ImportDialog` accepts only `.plantjes`, checks the file size and extension, and parses before offering confirmation. It shows the selected file name, plant/location/photo counts, and an explicit replacement warning. Nothing is written until **Replace collection** is pressed; parse and storage errors both render inline. A successful import closes the dialog and refreshes the collection, locations, and derived overview/sidebar data.
- On cards, the note action sits at the bottom-left of the photo and opens `NoteDialog`. It is always visible so notes are discoverable without hover. An empty or whitespace-only note uses a neutral grey-on-white treatment; a saved note uses the filled green treatment plus a small dot, so the state is not conveyed by color alone. Accessible names are `Add note for {name}` and `View note for {name}`.
- The care action sits at the bottom-right of the photo, uses the pruning-scissors icon, and opens `CareDialog`. It is shown only when *when to prune* has been filled, so the dialog presents a stated/read-only view of saved pruning details. It is hidden until card hover or keyboard focus and is always visible on touch devices (`@media (hover: none)` and the small-screen rules). The accessible name is `View pruning details for {name}`.
- `EMPTY_PLANT_FORM` in `src/lib/plantForm.ts` sets defaults for new records. If adding a field, update the `Plant` type, `PlantFormValues` (`src/types.ts`), `EMPTY_PLANT_FORM`, `parsePlantForm`, the correct tab in `PlantDialog`, dialog prefill (`toFormValues`), and card display as applicable. Fields that the add/edit dialog can change belong in `PlantFormValues`; `buildPlantRecord` in `src/lib/plantRecord.ts` maps those values onto the persisted record and preserves metadata that is not in the form. Fertilizer metadata is intentionally optional: it does not add a separate due boolean, and its due date is derived from the resolved feeding window and `lastFertilizedAt` instead of a stored boolean flag. The feeding timestamp rules live in `resolveFeedingFields`: a blank interval clears the schedule, a new schedule starts now, an active schedule keeps its timestamp, and a tracked record with no timestamp is healed to now. When a plant already has custom feeding windows, the add/edit form keeps those windows and only mirrors them into `fertilizeEveryDays`; removing all windows clears feeding tracking and its type and timestamp.

For behavior changes, keep the add and edit paths aligned: editing should retain record metadata that is not part of the form, and newly created records need valid timestamps and a watering interval.

## Styling and design tokens

`src/styles.css` is organized as a token-driven system, in this order: design tokens, base/reset, shared type patterns, shell and header, buttons, page frame, overview, layout, plant grid and cards, care sidebar, footer, empty and status states, dialog and form, motion, responsive rules.

Use the custom properties on `:root` instead of hard-coded values:

- `--font-sans` (`DM Sans`) for UI and body copy; `--font-display` (`Fraunces`) for headings.
- `--weight-regular`, `--weight-medium`, `--weight-semibold`, `--weight-bold` for every `font-weight`.
- `--text-2xs` through `--text-7xl` for every `font-size`; `--leading-*` and `--tracking-caps` for line height and uppercase tracking.
- `--canvas`, `--surface`, `--ink*`, `--text-muted`, `--text-subtle`, `--line*`, and the accent groups (`--green*`, `--coral*`, `--blue*`, `--gold*`) for color.
- `--space-1` … `--space-8`, `--radius-*`, `--shadow-*`, and `--transition` for spacing, radii, shadows, and animation timing.

Typography is intentionally limited to five roles: Fraunces 500 display headings, Fraunces 400 italic editorial accents (species, origin, quote lines), DM Sans 700 uppercase labels, DM Sans 600 for emphasis and controls, and DM Sans 400 for body copy. Add new sizes or colors as tokens rather than one-off values, and keep new rules inside the matching section so the file stays scannable.

## Errors, assets, and security

### Error handling

Failures are handled at the layer that can recover, so no user action ends in an
unhandled rejection or a blank page:

- **Initial load** — `usePlantJournal` catches IndexedDB access errors and shows
  `LOAD_ERROR` in the collection. The effect is cancellation-guarded so a
  StrictMode remount cannot write stale data.
- **Save** — failures are shown inside the dialog and the form stays open, which
  matters when browser storage is full. Editing state is preserved.
- **Add location** — validation errors render beside the input; a storage failure
  keeps the inline row open and leaves the rest of the plant form untouched. A
  concurrent duplicate is recovered through the unique index and reuses the row.
- **Water and delete** — both are wrapped in `try`/`catch`; failures set
  `actionError`, which `App` merges into the collection banner. A later success
  clears it. Bulk watering uses one transaction: a failure rolls back the batch,
  changes no hook state, and sets the same banner with a no-changes message.
- **Export** — document building, serialization, and platform save dispatch are
  wrapped together. The web build downloads through a blob anchor; Android
  writes through the `PlantjesBackup` Save-as plugin. `cancelled` leaves the
  dialog open without an error, and a failed write keeps it open with
  `exportError`; only `saved` closes it.
- **Import** — the dialog reports extension, size, JSON, format, version, record,
  and image validation errors before any write. The database replacement is one
  transaction; a storage failure rolls back, keeps the dialog open, and states
  that the existing plants were not changed.
- **Stored-photo pass** — `useStoredPhotoBackfill` catches per record, so one bad
  photo cannot abort the pass or surface as an unhandled rejection.
- **Blob display** — `useObjectUrl` falls back to the decorative image if
  `URL.createObjectURL` throws.
- **Render errors** — `ErrorBoundary` in `src/main.tsx` logs the error and
  component stack only, then offers a reload. Never include plant data in logs.

### Cloud session storage

`src/lib/cloudAuth.ts` owns the session and `src/lib/sessionStore.ts` decides
where it lives. The web build keeps tokens in memory plus tab-scoped
`sessionStorage` only, so closing the tab signs the user out; `localStorage` is
never written and any token left there by the earlier MVP is removed on load.

Android persists the same session JSON so a true cold start stays signed in. The
store is `EncryptedSharedPreferences` backed by an Android Keystore AES-256-GCM
key (`android/app/src/main/java/nl/plantjes/app/SecureSessionPlugin.java`),
exposed to the WebView through the hand-written `SecureSession` Capacitor plugin.
`plantjes_session.xml` is excluded from Android backup and device transfer in
`android/app/src/main/res/xml/backup_rules.xml` and
`data_extraction_rules.xml`, and the release build keeps the plugin through a
ProGuard rule. `getValidCloudSession()` hydrates the store before the first read,
then refreshes an expired session through `POST /v1/auth/refresh`; a revoked
token clears the store and returns the user to the login form. Logout and a
successful password change clear it too, and a future in-app account deletion
must call `clearCloudSession()` as part of its sign-out step.

### Cloud sync field contract

`src/lib/cloudSync.ts` includes `wateringSchedule` and `feedingSchedule` in `SYNC_FIELDS`, and `src/hooks/useCloudSync.ts` includes them in `SIGNATURE_FIELDS`. A schedule edit therefore creates a normal field-level outbox change and triggers the same sync run as any other plant edit.

Schedule payloads sent to `/v1/sync/changes` follow the rules owned by `src/lib/careSchedule.ts`:

- `windows` is an array of at most twelve objects with `startDate` and `endDate` as zero-padded `MM-DD` strings and a positive whole-number `intervalDays` from 1 to 365. `MM-DD` is validated against a leap year, so `02-29` is valid and impossible dates are not.
- Ranges are annual and inclusive. A smaller end date wraps over New Year; equal dates mean the whole year. Overlapping annual windows are invalid and must be rejected as one invalid field.
- `wateringSchedule.defaultIntervalDays` is optional but, when present, must be a positive whole number from 1 to 365. `feedingSchedule` has no default interval: an explicitly empty `windows` array disables feeding.
- Records without schedule fields are old cloud records. The client reads their legacy intervals and normalizes them through `normalizePlantSchedules`, so they stay readable without a backend migration.
- A malformed field is rejected on its own with the existing `INVALID_FIELD` response. Other fields in the same change are still applied, and receptions never advance a rejected field's revision.
- Every field, including both schedules, keeps its own field revision. Conflicting schedule edits use the same per-field revision comparison as the rest of the sync payload.

The AWS `/v1/sync` backend lives outside this repository and must apply the same validation to incoming `fields` before accepting a change. The client makes no new request, adds no permission or CSP origin, and continues to call only the configured Plantjes API.

### Shared device and start window

`src/lib/localJournal.ts` is the privacy boundary for a shared browser or phone.
`clearLocalJournal()` clears `plants` (including photo blobs), `locations`,
`syncState` and `outbox` inside one `rw` transaction. It never calls
`plantDatabase.delete()`, because another open tab can block that and leave
callers with a closed connection. `useCloudAuth` runs the wipe after every
logout and successful password change, then calls `onLocalDataCleared` so
`usePlantJournal.clearJournalState` drops the in-memory rows and any open
plant, care, note, import or export dialog.

`App` shows `StartWindow` instead of the shell whenever cloud is configured, the
persisted session has finished restoring, and no session is usable. The window
offers **Sign in** (the shared `CloudSignInForm`, including the existing
password challenge) or **Use local**. Nothing personal is mounted behind it, so
neither sighted users nor screen readers see the previous account. A session
restored from `sessionStorage` or the encrypted Android store skips the window;
builds without an API base have no cloud configuration and never show it. The
Android build always has one, so it shows the window like the browser build. The
splash on Android waits for `!loading && !cloud.restoring`, so the window cannot
flash before a restored session arrives. A valid local journal is kept across
restarts and only removed by logout or password change; an offline expired
session labels the local action **Continue offline**, and `syncState` adds a
warning when the local copy came from an earlier cloud sign-in.

The two-step logout uses `useLogoutConfirm`. The armed confirm reverts on
cancel, unmount (closing the dialog or leaving the account screen), a page
reload, `visibilitychange` to hidden, or about six seconds of inactivity, and
focus moves to the destructive button while it is armed.

### Android cold start

The launch theme in `android/app/src/main/res/values/styles.xml` uses
`Theme.SplashScreen` with a cream background and the green plant-pot mark, so
Android draws a native splash before the WebView paints. `MainActivity` calls
`SplashScreen.installSplashScreen(this)` before `super.onCreate` and switches to
`AppTheme.NoActionBar` through `postSplashScreenTheme`. On native mobile only,
`App` then mounts `SplashScreen`, which repeats the mark, animates a short
loading bar, and shows `version` from `__APP_VERSION__` (injected in
`vite.config.ts`). It stays until the local database has loaded and at least
1.3 s has passed, then fades out; `prefers-reduced-motion` removes the bar
animation and the fade. The splash is `aria-hidden` because it is decorative and
lasts under two seconds; the journal itself announces its own status.

### Self-hosted assets

The app makes no third-party runtime requests. Optional cloud builds call only
the explicitly configured Plantjes API. The Android build is always
`mobile-cloud`, which embeds that API origin. Fonts are latin subsets in
`public/fonts` declared with `@font-face` in `src/styles.css`; decorative photos
are in `public/images`. Their licences are committed alongside them
(`public/fonts/OFL-*.txt`), and the full asset inventory is in
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md). Do not reintroduce Google
Fonts, Unsplash URLs, or other remote assets.

### Content Security Policy

`vite.config.ts` defines `securityMeta()`, an `apply: 'build'` plugin that injects
a CSP meta tag into production `index.html`. It runs only for builds, so Vite's
dev server and HMR are unaffected. `connect-src` is `'self'` by default; an
explicit browser build or the Android `mobile-cloud` build adds only the
configured Plantjes API origin. Builds without an API base stay same-origin, and
`mobile-cloud` fails if the API base is unset.

- `default-src`, `script-src`, `style-src`, `font-src`, `base-uri`, and
  `form-action` are limited to `'self'`.
- `img-src` additionally allows `data:` and `blob:` for local photo rendering.
- `object-src 'none'` and `upgrade-insecure-requests` are set.
- `frame-ancestors` is deliberately absent: browsers ignore it in a meta tag, so
  it must be sent as a response header by the host.
- `build.sourcemap` is `false` so production source is not published.

`index.html` also sets `<meta name="referrer" content="no-referrer">` and
preloads the two primary font files. Recommended host headers — including
`frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy`,
`Permissions-Policy`, and HSTS — are listed in [SECURITY.md](./SECURITY.md).

### Input limits and uploads

Limits live in `src/lib/constants.ts` and are enforced both by `maxLength`/`min`/
`max` attributes and by `parsePlantForm`:

- Text caps: name 80, species 120, location 80, origin 80, notes 2,000,
  pruning time 200, pruning notes 2,000.
- Photos: 15 MB maximum and a raster MIME allowlist (JPEG, PNG, WebP, AVIF, BMP,
  GIF). SVG is excluded. Accepted images are downscaled and re-encoded before
  storage.
- Watering and feeding window intervals are validated as whole numbers from
  1–365 days; an empty feeding window list disables feeding. Humidity is limited
  to 0–100; temperature and humidity ranges must not be inverted.
- Pruning heights are optional whole numbers from 1 to `MAX_PLANT_HEIGHT_CM` cm;
  blank values stay unset and decimals or zero are rejected.
- Select values (environment, light, edibility, toxicity, and the soil fields)
  are normalized against the allowlists in `constants.ts`, so tampered form data
  cannot persist arbitrary strings. Soil values are optional; an unset select
  maps to `undefined` rather than an empty string.
- Location is validated twice: `src/lib/locations.ts` enforces trim, whitespace
  collapsing, control-character rejection, and the 80-character cap when a
  location is created, while `parsePlantForm` only accepts a value already in
  the saved list and stores its canonical spelling. The unique `normalizedName`
  index prevents duplicate rows if two writes race.
- Backups: `.plantjes` only, at most 100 MB per file, 5,000 plants, 2,000
  locations, and 15 MB per embedded photo. Export names are at most 80
  characters before the extension and reject path separators, control
  characters, and reserved operating-system names.

When adding a field, add its limit to `TEXT_LIMITS`/`constants.ts`, validate it
in `parsePlantForm`, and mirror it as a form attribute.

### Dependencies and CI

`package-lock.json` is committed and CI uses `npm ci` so reviewed versions are
what get audited, tested, and built. `.github/workflows/ci.yml` runs
`npm audit --audit-level=high`, `npm test`, and `npm run build` on every push and
pull request with `contents: read` permissions. Keep runtime dependencies
minimal and do not add remote scripts, fonts, or CDNs.

### Pipeline overview and markdown lint

Each CI run ends with a `Pipeline overview` job. It downloads the reports from the
other jobs and builds one self-contained `index.html`
(`scripts/ci/pipeline-overview.mjs`). The page shows job results, test results per
file, dependency audit and security lint counts, ZAP alert counts, and the markdown
lint output. A short summary is added to the run's job summary.

To get the page, open the workflow run and download the
`pipeline-overview-<branch>-<sha>` artifact. It is kept for 90 days. Reports are
not committed to the repository.

`npm run lint:md` runs `markdownlint-cli2` with `.markdownlint.jsonc`. The CI job
`Markdown lint` reports warnings but never blocks the pipeline. This is project
policy: markdown warnings should not stop a merge. Fix warnings when you touch a
file, and do not add `lint:md` to `security:check`.

## Versioning

`package.json` `version` is the single source of truth for the app version. The splash screen reads it through `vite.config.ts` (`__APP_VERSION__`), and `android/app/build.gradle` reads it for `versionName`. Android `versionCode` is derived as `major * 10000 + minor * 100 + build`, so it grows with every release as long as minor and build stay below 100. Change the version only in `package.json` and update `package-lock.json` with `npm version <x.y.z> --no-git-tag-version`, then commit both files with the release PR.

## Development commands

For a clean checkout, use Node.js 26 and install from the committed lockfile with
`npm ci` before running the checks.

- `npm ci` installs the exact dependency graph from `package-lock.json`, matching
  CI.
- `npm run dev` starts the Vite development server. The production CSP is not
  injected in dev, so HMR works normally.
- `npm run build` runs the TypeScript project build (`tsc -b`) and creates the
  production bundle with Vite, including the CSP meta tag.
- `npm test` runs the Vitest suite once. The tests cover the framework-free
  date, row, form, location, record, and backup helpers under
  `src/lib/__tests__`.
- `npm run preview` serves the production bundle locally. Use it to verify the
  built CSP.
- `npm run lint:md` lints the Markdown files. Warnings are reported but do not
  fail the build. See [Pipeline overview and markdown lint](#pipeline-overview-and-markdown-lint).
- CI runs `npm ci`, `npm audit --audit-level=high`, `npm test`, and
  `npm run build` on push and pull request. See `.github/workflows/ci.yml`.
