# Care schedule manual test plan

This plan covers the recurring watering and feeding schedules added in #146, #144, #143, #142, and #145, plus the 1.6 Care/Calendar navigation (#166–#169), opt-in local reminders (#134–#136), reminder tap routing (#135), device calendar handoff (#108), and schedule wiring (#150). Run it on the web build and on the Android build from the same commit. Record only the commit SHA, device model, Android version, result, and a screenshot path. Never record plant names, notes, photos, or backup contents.

Status values: `Pass`, `Fail`, or `Not run`. Android results come from the v1.6 emulator run recorded below; cases left `Not run` were checked only by automated tests or need a physical device. Automated gates at the final commit are listed below.

## Setup

1. Check out the commit under test and run `npm ci`.
2. Web: run `npm run build` and serve `dist/`, or use `npm run dev`. Use a fresh browser profile.
3. Android: run `npm run mobile:build`, open `android/` in Android Studio, and install the debug APK on a device. Use a device with no earlier Plantjes data.
4. Create two plants for the cases below. Use a name that is safe to delete.

## Cases

| # | Case | Steps | Expected | Web | Android |
| --- | ------ | ------- | ---------- | ----- | --------- |
| 1 | Cactus with a seasonal watering window | Open the calendar button on a card, choose **Watering**, set the default to 14 days, add a window from September to March with an interval of 28 days, and save. | Card shows `Every 14 days` outside the window and `Every 28 days` inside it, without date ranges. Summary reads `Water every 28 days from 1 September to 31 March`. | Not run | Not run |
| 2 | Plant fed only during flowering | Open the calendar button on a card, choose **Feeding**, add one window from April to June with an interval of 14 days, and save. | Feeding is tracked only inside April–June. Outside the window the card shows `Not scheduled` and hides the feed action. | Not run | Not run |
| 3 | Multiple non-overlapping windows | Add three windows that do not overlap, including one that wraps New Year (for example November to February). Save. | Each window saves. A card in each window shows that window's interval. | Not run | Not run |
| 4 | Overlapping windows rejected | Add two windows that share a month. Try to save. | Save is blocked. The second window's start month is focused and marked invalid. | Not run | Not run |
| 5 | Export → import round trip | Export a backup. Clear the journal (or use a second profile). Import the backup, then open the plant form. | All watering and feeding windows and default intervals match the original. The room picker lists the rooms used by the imported plants. | Not run | Not run |
| 6 | Version 1 backup import | Import a backup file created before this change (`"version": 1`) that has a legacy feeding interval. | Import succeeds. Feeding becomes a whole-year window with the legacy interval. The import does not fail. | Not run | Not run |
| 7 | Cloud sync between two devices | Sign in on device A and device B. Change a watering window on A and sync. Sync on B. | B shows the same windows. If both devices edit the same schedule, the later field revision wins. | Not run | Not run |
| 8 | Due counts inside and outside a window | On Android, open **Care** → **Water** and compare its due count with the card label on a date inside the window and on a date outside it. | The Care Water sub-tab, overview counts, and card label agree for the same date. | Not run | Not run |
| 9 | Feeding due inside and outside a window | On Android, open **Care** → **Feed** on a date inside and outside a feeding window. | A plant outside its feeding window is not listed as due for feeding. | Not run | Not run |
| 10 | Bulk watering uses the resolved interval | Use **Water due** on a filtered collection that includes a plant inside a short window. | Only plants that are due under their active interval are watered. | Not run | Not run |
| 11 | Reminder count matches the Care Water sub-tab | Enable **Daily watering reminder**, grant notifications, have plants due today inside and outside a seasonal watering window (including an overdue plant), then wait for the 12:00 local reminder or set the device clock just before noon. | The notification body count matches the Care tab's **Water** sub-tab due count for that day under the active interval and includes only the count, with no plant names or personal data; no notification appears when no plant is due under its active schedule. | n/a | Pass |
| 12 | Calendar event date | On Android, use **Add to calendar** on a due watering and on a due feeding from **Care**, including a plant inside and outside a seasonal window. | Each draft is an all-day event on the resolved due date matching the shared calendar projection; a plant outside a feeding window uses the next window start. | n/a | Pass |
| 13 | Notification tap routing | With a watering reminder visible and Plantjes in the background (on any tab), tap the notification. | Plantjes comes to the foreground on the **Care** tab with the **Water** sub-tab selected; the existing back gesture returns to the previous screen. | n/a | Pass |
| 14 | Web build behavior | Compare the web app's download, import, and account flows with the previous release. | Behavior matches the previous release apart from the schedule UI, the Care schedule panel, and the backup version. | Not run | n/a |
| 15 | Android lifecycle | Create a schedule, force-stop the app, and reopen it. Repeat after a device restart. | Schedules survive the restart. | n/a | Not run |
| 16 | Layout at 360 dp | Open the schedule dialog, the month-range picker, and **Calendar** at 360 dp, with the keyboard open in both orientations. | Controls, month cells, and care actions stay reachable and readable without horizontal scroll. | n/a | Not run |
| 17 | Calendar week overview | On Android, open **Calendar** and compare **Tasks this week** with the **Care** tab due lists for today. | Blue watering and terracotta feeding lines are both shown, including when one count is zero; today's counts match the Care Water and Feed sub-tabs. | Not run | Pass |
| 18 | Month totals-only grid | Navigate to previous and next months and back to **Today** in **Calendar**. | Each day shows only total watering and feeding amounts with blue and terracotta cues; no location rows appear in the grid; today and the selected day are marked accessibly. | Not run | Pass |
| 19 | Calendar day detail and care actions | Tap a day with tasks in **Calendar**, then mark a plant as **Watered** or **Fed**. | The sheet groups the full plant list by location with per-location watering and feeding counts and the usual care actions; completing a task updates the week overview and month totals immediately. | Not run | Not run |
| 20 | Calendar navigation and back | Open **Calendar**, tap a day, press the Android back button twice, then reopen **Calendar** and force-stop/restart the app. | Back closes the day sheet first, then returns to **Collection**; `#/calendar` restores the Calendar screen; the screen survives a restart. | n/a | Not run |
| 21 | Desktop Care schedule parity | On the web dashboard, compare the **Care schedule** panel with the **Watering list** and **Feeding list** sidebar panels and with Android **Calendar** for the same date. | **Tasks this week**, day cells, and the grouped day detail show the same resolved due dates and counts as the sidebar lists and the mobile Calendar tab; **Watered** / **Fed** actions update the panel immediately. | Not run | n/a |
| 22 | Daily watering reminder is off by default | Install the APK, open **Account**, and check **Daily watering reminder** without touching the switch. | The switch reads **Off** and no notification permission prompt appears; the card explains one local reminder per day driven by each plant's watering schedule, including overdue plants, with no account, internet, or third-party service. | n/a | Pass |
| 23 | Reminder permission is requested on explicit opt-in | Tap the **Daily watering reminder** switch on Android 13+; allow the permission. Then tap it again to turn it off. | The system permission prompt appears only after the tap; allowing it turns the switch **On** and turning it off returns it to **Off**; reopening the app or restarting the device keeps the chosen state. | n/a | Pass |
| 24 | Denied reminder permission stays off | On a fresh Android 13+ install, tap **Daily watering reminder** and deny the permission, then tap the switch again. | The switch stays **Off** with a non-blocking message explaining how to allow notifications in Android Settings > Apps > Plantjes > Notifications; a permanently denied permission does not trigger repeated system prompts. | n/a | Not run |
| 25 | One local reminder at 12:00 | Turn the reminder on with one plant due today, force-stop Plantjes, and set the device clock to just before 12:00 local time. | Exactly one notification appears around 12:00 local time with title `Don't forget to water your plants` and body `1 plant is a little thirsty today.` (or the plural form for more due plants); no second reminder fires the same day. | n/a | Pass |
| 26 | No reminder when nothing is due | Mark every due plant as watered in the **Care** → **Water** list, keep the reminder on, and wait past 12:00 local time. | No watering notification appears while the due count is zero. | n/a | Pass |
| 27 | Reminder reschedules and cancels | With the reminder on, add a plant due today, water it from Care, and then turn the reminder off; wait past 12:00 on a later day. | The notification count updates after the add and watering actions; turning the reminder off cancels the scheduled alarm and no further reminder appears; the feature works offline and in a local-only build. | n/a | Pass |
| 28 | Cold-start reminder tap respects startup gating | Force-stop Plantjes with the reminder on, tap the reminder notification to cold-start it, and repeat while signed out so the start window appears. | Cold start lands on **Care** → **Water**; when the start window appears, it stays up until sign-in or **Use local**, and only then opens **Care** → **Water**. | n/a | Pass |
| 29 | Calendar draft handoff and no duplicates | On Android, tap **Add to calendar** twice on the same due row, save the first draft and discard the second, then repeat on a device with no calendar app installed or cancel the chooser. | Each tap opens a new draft without Plantjes creating or updating events itself; with no calendar app or a cancelled chooser, a non-blocking message appears and the Care row still works. No calendar permission prompt appears. | n/a | Not run |
| 30 | Web calendar action absence | On the desktop web app, open the Watering and Feeding lists and compare with Android **Care**. | No **Add to calendar** action appears on web and desktop behaviour is unchanged. | Not run | n/a |

## Automated checks at the final commit

Run these from the repository root and record the results in the PR:

- `npm test`
- `npm run build`
- `npm run security:check`
- `npm run lint:security`
- `npm run lint:md`
- `npm run verify:ci-gates`
- `npm run verify:install`
- `npm run verify:mobile-shell`
- `npm run verify:no-egress`
- `npm run mobile:build` (for the Android build)
- `git diff --check`

## Platform impact

Every PR touching `src/**`, Dexie data, backup format, cloud sync, CSP, or permissions states its mobile impact in the commit message. Schedule storage and projection are shared between web and Android; platform-specific behaviour is limited to the mobile footer/sub-tabs, Android local reminders, Android calendar drafts, and the Android backup Save-as picker.

| Change | Platform impact |
| --- | --- |
| #142–#146 (recurring care schedules) | Shared `CareSchedule` fields in Dexie, `.plantjes` version 2, and the existing `/v1/sync` payload; no new permission, CSP origin, third-party request, or telemetry. Web uses `ScheduleDialog`; Android uses the same editor inside a bottom sheet. |
| #166 (Care tab) | Mobile footer and `#/care/water` / `#/care/feed` sub-tabs; legacy `#/water` and `#/feed` map forward; desktop Watering and Feeding sidebar lists unchanged. No permission or network change. |
| #169 (shared projection) | `src/lib/careCalendar.ts` is shared by mobile Calendar, desktop Care schedule panel, reminders, and calendar handoff; no platform-specific state or network request. |
| #167 (Calendar tab) | Mobile Calendar footer tab and grouped day detail; desktop unchanged apart from the shared projection. No permission or network change. |
| #168 (desktop Care schedule) | Desktop sidebar panel using the shared projection and `RoomWaterDialog`; no Android navigation or permission change. |
| #134, #136, #135 (local reminders) | Android-only `POST_NOTIFICATIONS` requested after explicit opt-in, device-local SharedPreferences and `AlarmManager` noon alarm, notification tap routing to Care → Water after startup gating. No FCM, exact-alarm permission, third-party request, or plant data in notification copy; web unchanged. |
| #108, #150 (device calendar handoff and wiring) | Android-only `PlantjesCalendarPlugin` uses `ACTION_INSERT` with an all-day UTC-midnight draft; no `READ_CALENDAR`/`WRITE_CALENDAR` permission, event tracking, or third-party SDK. Web has no calendar action. |
| #147 (manual test plan and evidence) | Documentation only; no application, permission, CSP, or network change. |

No new CSP origin, third-party runtime request, or telemetry is introduced. Backups move to version 2, and cloud sync adds two schedule fields to the existing `/v1/sync` payload. Both are documented in `DEVELOPER.md` and `PRIVACY.md`, and the accepted risks are recorded in `docs/mobile-apk/risk-log.md`.

## Evidence record

| Item | Value |
| ------ | ------- |
| Commit SHA | `6e570a0` |
| Android device model | Pixel 10 emulator (`sdk_gphone64_x86_64`) |
| Android version | 17 (API 37) |
| Result | Android cases 11–13, 17–18, 22–23, and 25–28 `Pass`; other cases `Not run` on device. Device checks used one overdue plant on a default schedule; the noon alarm was inspected with `dumpsys alarm` and the receiver broadcast to verify the exact notification copy because the rootless emulator clock cannot be advanced to 12:00. Calendar draft handoff opened Google Calendar after the epoch-millis fix; denied-permission, duplicate-draft, and seasonal-window device cases remain `Not run` and are covered by automated tests. |
| Screenshot paths | `artifacts/evidence/v1.6.0/01-start.png`, `artifacts/evidence/v1.6.0/02-calendar.png`, `artifacts/evidence/v1.6.0/03-care-water.png`, `artifacts/evidence/v1.6.0/04-reminder.png` |
