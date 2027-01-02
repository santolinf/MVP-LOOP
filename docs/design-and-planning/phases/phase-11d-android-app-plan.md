# Phase 11D — Contractor App on Android (execution plan)

> Part of [Phase 11](phase-11-deferred-contractor-app.md). Follows [11A](phase-11a-contractor-app-plan.md) and
> [11B](phase-11b-contractor-app-plan.md); stack per [ADR 0015](../adr/0015-contractor-app-stack.md).
> Named 11D because 11B decision D18 already reserves "11C" for attestation.
> Status: **Ready to implement**, 2 Jan 2027. Written against `mobile` at `fcf29f0` (1 Jan 2027).
> Save this file as `docs/design-and-planning/phases/phase-11d-android-app-plan.md`.

## 0. Instructions for the implementing agent

Read these before starting, in this order:

1. `CLAUDE.md`.
2. ADR 0015.
3. The 11B plan (sections 4 and 5).
4. This file.
5. `apps/mobile/README.md`.

Rules for this phase:

- **Branches.** App work goes on branches off `mobile` and merges back into `mobile`. Server and web work goes on
  branches off `develop`; merge `develop` into `mobile` afterwards, as done throughout 11B. Name branches
  `feat/11d-wpN-<slug>`.
- **One PR per work package. Stop for review after each.** The PR description lists the files changed, the
  verification commands run with their results, and anything left for a human (the `[HUMAN]` items).
- **Decisions in section 3 are settled.** Don't reopen them. If something in the code contradicts this plan, stop and
  report it instead of working around it.
- **No new runtime dependencies** beyond those named in a WP. Anything else needs flagging and approval first (CLAUDE.md).
- **Do not upgrade the Expo SDK** (D30). Stay on the versions in `apps/mobile/package.json`; add Expo packages only
  with `pnpm expo install` so versions match SDK 58.
- **Never commit** `google-services.json`, keystores, service-account keys or any secret. Don't create Play Console,
  Firebase or GitHub secrets yourself: those are `[HUMAN]` tasks (section 4). Where code needs them, read them from env,
  make the feature switch off cleanly when they are absent, and document the variable.
- **iOS must not regress.** Every app change is checked against iOS behaviour. Every server change leaves APNs-only
  deployments working exactly as before.
- **Device testing is `[HUMAN]`.** Run what you can (lint, typecheck, unit and integration tests, `expo prebuild`, a
  Gradle build if the Android SDK is installed). List the on-device checks in the PR for a person to run.
- **Verification before every PR:**
  - From the repo root: `pnpm lint && pnpm typecheck && pnpm test`.
  - For app changes, also in `apps/mobile`: `npx expo prebuild --platform android --clean --no-install`. Do not commit
    the generated `android/` folder; it is already ignored.
  - For server changes, also the API integration tests, which need Docker (see `docs/local-development/README.md`).

## 1. Goal

Ship the existing LOOP contractor app to Android phones through Google Play, with the same features, security and
privacy as the iOS app. Android is a second build of the same `apps/mobile` codebase, not a second app.

## 2. Current state (facts the plan relies on)

| Area | Where | State |
| --- | --- | --- |
| Platform checks in the app | `app/_layout.tsx` (version gate), `src/components/date-field.tsx`, `src/push.ts`, `src/referrals.ts` | Only these four; the rest is shared code |
| Android in contracts and DB | `packages/contracts/src/device.ts` (`AppPlatformSchema`), `public-config.ts` (`AppVersionsSchema`), seed `app.versions.android` | Done |
| Android native config | `apps/mobile/app.config.ts` `android: { package: "com.join_loop.loop" }` | Package only |
| Push sending | `apps/api/src/modules/messaging/`: `apns.ts`, `channels.ts`, `channel.ts`; `reminders.service.ts` `pushDevices()` filters `platform: "IOS"` | iOS only |
| Push in the app | `src/push.ts` `pushPermission()` returns `"denied"` when not iOS; `src/components/push-alerts.tsx` asks, registers and handles taps | iOS only |
| Tap target | `src/push-target.ts` reads `trigger.payload.target` (APNs) or `content.data.target` | Already reads the FCM shape |
| Keyless Google token pattern | `apps/api/src/modules/extraction/llm/vertex-gemini.provider.ts` (metadata server, cached token) | Reuse for FCM |
| APNs config validation | `apps/api/src/config/index.ts` `superRefine`: the APNs keys are required as a group | Mirror for FCM |
| Push setup docs | `.env.example`, `docs/cloud-environment/gcp-dev-environment.md` step 7 | APNs only |
| Universal links | 11B WP6 | Not started |
| Web download | `apps/web/app/features/join/welcome-page.tsx`: one QR for `IOS_URL ?? ANDROID_URL`; TestFlight-only wording; `my-loop-page.tsx` has the Android button | iOS-first |
| iOS-only copy | `app/(app)/settings.tsx` lines ~79 and ~126: "iPhone settings" | Needs neutral copy |
| Store builds | No `eas.json` in the repo | Android gets its own workflow (D26) |

## 3. Decisions (settled)

| # | Decision | Why |
| --- | --- | --- |
| D20 | One codebase (`apps/mobile`) for iOS and Android | ADR 0015; the code is already almost all platform-neutral (section 2) |
| D21 | Android push is sent **directly to FCM HTTP v1 from the API**, using Node's built-in `crypto` and `fetch`. No Firebase Admin SDK, no Expo push service | Same reasoning as 11B D14 for APNs: no relay, no new server dependency |
| D22 | FCM access token comes from the **GCE metadata server** when no key is configured (as Vertex does), or from a **service-account key in env** (`FCM_CLIENT_EMAIL` + `FCM_PRIVATE_KEY`) | Keyless on GCP; provider-agnostic elsewhere (rule 14) |
| D23 | One Firebase project per environment (dev, production) | FCM tokens belong to a project, so test sends can never reach production phones |
| D24 | `google-services.json` is never committed. `app.config.ts` reads its path from `GOOGLE_SERVICES_JSON`; without it the app builds with Android push switched off | It holds a Google API key (the CI gitleaks scan is likely to flag it) and differs per environment |
| D25 | Publish from a Play developer account in the **company's** name (organisation type) | Company as developer on the listing, matching the App Store; new personal accounts need a 12-tester, 14-day closed test first |
| D26 | Play App Signing plus an upload key. Release AAB built by a manual `workflow_dispatch` GitHub Actions workflow. Dev builds run locally with `expo run:android` | Android builds need no Mac; the signing key never leaves Google; a leaked upload key can be reset |
| D27 | React Native's default `minSdk` for SDK 58; target API 36 | Play requires API 36 for new apps; a lower minimum adds test burden for little reach |
| D28 | Portrait, phone-first. Tablets can install but the layout isn't tuned for them | Matches iOS `supportsTablet: false` |
| D29 | One marketing `version` for both platforms. `android.versionCode` is a committed integer, raised for every Play upload (like `ios.buildNumber`) | One version for support and `app.versions`; Play rejects a reused versionCode |
| D30 | No Expo SDK upgrade in this phase | Keeps Android bugs and SDK regressions apart |
| D31 | Play Integrity is deferred with App Attest (11C, D18); `auth.attestation` stays off | Same treatment on both platforms |
| D32 | Privacy notice and DPIA record name Google (FCM) as a push processor before external testers | FCM, like APNs, sees the device token and message. Payloads stay PII-free |

## 4. Human prerequisites (`[HUMAN]`, not for the agent)

Start these now; they don't block WP1–WP3.

| # | Task | Needed by | Notes |
| --- | --- | --- | --- |
| H1 | **Play developer account.** Check the account type under Play Console → Account details. If it's personal and created after 13 Nov 2023, either switch or create an organisation account with the company's D-U-N-S number (from the Apple enrolment), or plan a 14-day closed test with 12 testers before production. Pick a free developer name (the company's legal name is a safe choice) | WP6 | Verification can take days |
| H2 | **Firebase projects** `loop-dev` and `loop-prod` (D23), each with an Android app `com.join_loop.loop`. Download each `google-services.json` and restrict its API key to the package name and signing certificates | WP4 | Keep the files out of git |
| H3 | **FCM sender identity.** Give the API's service account the "Firebase Cloud Messaging API Admin" role on each Firebase project (GCP VM, keyless), or create a key for a non-GCP host. Confirm the VM's access scope includes `cloud-platform` (Vertex already needs it) | WP3 on a server | |
| H4 | **Upload key and GitHub secrets.** Generate the upload keystore and store it safely. Add the secrets listed in WP6 to GitHub Environments `android-dev` and `android-production` | WP6 | |
| H5 | **Public HTTPS domain** (11B D13) for App Links | WP5 | The dev VM HTTPS (PR #108) is enough for testing |
| H6 | **Test devices:** one Pixel (stock Android 16) and one Samsung (One UI), plus an emulator | WP1, WP2, WP4 | |
| H7 | **Artwork:** adaptive icon foreground and background, monochrome icon, white notification silhouette (96×96 PNG, transparent), Play feature graphic and screenshots | WP1 placeholders, WP6 final | |
| H8 | **Privacy notice and DPIA wording** for D32; Play Data safety answers (the agent drafts them in WP6) | WP7 | |

## 5. Work packages

Sizes are rough estimates for one developer: S ≈ 1–2 days, M ≈ 3–5 days.

### WP0 — Docs (S) · branch off `develop`

1. Add this file at `docs/design-and-planning/phases/phase-11d-android-app-plan.md` and link it from
   `phase-11-deferred-contractor-app.md` and the phases README.
2. Add an "Addendum: Android (2 Jan 2027)" section to ADR 0015 summarising D20–D24 and D26, with a link here.
3. In the master plan's open questions, record D21 (FCM direct) against the push-provider question, and D32.

**Done when:** the links resolve and nothing but docs changed.

### WP1 — Android development build (S) · branch off `mobile`

1. `apps/mobile/app.config.ts`, `android` block:
   - `versionCode: 1`, with the comment "Raise for every upload to Google Play" (mirrors `ios.buildNumber`).
   - `adaptiveIcon: { foregroundImage, monochromeImage, backgroundColor }`, using the app's dark background colour from
     `src/theme.ts`. Create placeholder PNGs in `assets/` from `icon.png` and add a `TODO(design)` comment (H7).
   - `googleServicesFile: process.env.GOOGLE_SERVICES_JSON`, set only when the variable is present.
   - `extra: { androidPush: Boolean(process.env.GOOGLE_SERVICES_JSON) }`, read in the app with `expo-constants` (already
     a dependency).
   - `blockedPermissions`: after `expo prebuild`, inspect `android/app/src/main/AndroidManifest.xml` and block
     everything LOOP doesn't use. Expect to keep only INTERNET, POST_NOTIFICATIONS and what FCM/expo-notifications
     need (for example `c2dm.permission.RECEIVE`, WAKE_LOCK, VIBRATE, RECEIVE_BOOT_COMPLETED). Block storage,
     `USE_BIOMETRIC`/`USE_FINGERPRINT` (`requireAuthentication` isn't used) and `SYSTEM_ALERT_WINDOW` in release.
     List the final merged permissions in the PR.
2. `plugins`: change `"expo-notifications"` to `["expo-notifications", { icon: "./assets/notification-icon.png",
   color: <lime from theme> }]`, with a placeholder white silhouette PNG.
3. `apps/mobile/.gitignore`: add `google-services*.json` and `*.keystore` / `*.jks`.
4. `apps/mobile/app/_layout.tsx`: render React Native's built-in `<StatusBar barStyle="light-content" />`, so there's
   no new dependency. The UI is dark and Android 16 is always edge-to-edge.
5. `apps/mobile/package.json`: add `"android": "expo run:android"`.
6. `apps/mobile/README.md`: add an "Android" section:
   - Works on Windows, macOS or Linux, with Android Studio, an emulator and the JDK that React Native 0.88 requires.
   - `pnpm android` for the first run, `pnpm start` afterwards.
   - `adb reverse tcp:3000 tcp:3000` so `http://localhost:3000` in `.env` keeps working. Otherwise the emulator needs
     `http://10.0.2.2:3000`.
   - Release builds point at HTTPS only.
   - Android push needs `GOOGLE_SERVICES_JSON` (H2).
   - Rename "Requirements" to "iOS requirements".
7. Confirm that `expo-secure-store`'s default `configureAndroidBackup` (true) produces backup rules excluding the
   secure-store preferences. Say so in the README's Privacy section ("On Android the token store is excluded from
   backups").

**Verify:** `npx expo prebuild --platform android --clean --no-install` succeeds and the manifest matches the PR list.
If the Android SDK is available, also `cd android && ./gradlew assembleDebug`.
**`[HUMAN]` on device:** the five 11A acceptance checks in `apps/mobile/README.md` pass on the emulator and the Pixel.

### WP2 — Platform parity in the app (M) · branch off `mobile`

1. **Copy.** In `settings.tsx`, the "iPhone settings" strings become
   `Platform.select({ ios: "iPhone settings", android: "phone settings" })`, or neutral wording throughout. Fix the
   iOS-specific comments in `push.ts` and `push-target.ts`.
2. **Keyboard.** `KeyboardAvoidingView behavior="padding"` appears in `src/components/page.tsx`, `kit.tsx`,
   `app/(auth)/sign-in.tsx` and `verify.tsx`. Use `behavior={Platform.OS === "ios" ? "padding" : undefined}`, with a
   comment on why. If the device check shows fields hidden behind the keyboard, stop and propose
   `react-native-keyboard-controller` (a new dependency, needs approval).
3. **Alerts.** Check all 7 `Alert.alert` calls (5 files). Android shows at most three buttons, and `style:
   "destructive"` has no colour there, so the destructive button's label must say what it does ("Delete", not "OK").
4. **Back button.** Stack screens, the `Sheet`/`Modal` in `kit.tsx` (has `onRequestClose`), the date dialog and the
   sign-in → verify flow. The hardware or gesture back must never skip a confirmation or leave a half-finished change
   looking saved.
5. **CV upload** (`app/(app)/cv.tsx`, `fetch(uri).blob()` then PUT). There's no code change unless the device check
   fails. If it fails, report it; don't add a file-system package without approval.
6. **Write `docs/design-and-planning/phases/android-regression-checklist.md`** from Appendix A. It becomes the script
   for every Android build.

**Verify:** lint, typecheck and tests. Existing unit tests still pass, and there are new tests for any extracted
platform helpers.
**`[HUMAN]` on device:** Appendix A on the Pixel and the Samsung, with gesture and three-button navigation, at 100% and
200% font size, and with TalkBack on for the sign-in and availability flows.

### WP3 — FCM push sending (M) · branch off `develop`

1. **`apps/api/src/modules/messaging/fcm.ts`**: `FcmChannelAdapter implements ChannelAdapter`, shaped like
   `apns.ts`.
   - Request: `POST https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, 10 s timeout (`AbortSignal`).
   - Access token (D22):
     - With `FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY`: sign an RS256 JWT with `iss` = client email, `scope`
       `https://www.googleapis.com/auth/firebase.messaging`, `aud` `https://oauth2.googleapis.com/token`, a 1-hour
       `exp`. POST it to that URL (`grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer`).
     - Otherwise: the metadata-server URL used in `vertex-gemini.provider.ts`.
     - Cache the token until 5 minutes before it expires; drop the cache on a 401.
   - Body (every `data` value must be a string):
     ```json
     { "message": {
         "token": "<device token>",
         "notification": { "title": "<title>", "body": "<body>" },
         "data": { "target": "<allow-listed id>" },
         "android": { "priority": "HIGH", "ttl": "86400s", "collapse_key": "<collapseId>",
                      "notification": { "channel_id": "reminders", "tag": "<collapseId>" } } } }
     ```
   - Result:
     - 200: `{ providerMessageId: name }`.
     - 404 with status `UNREGISTERED`: throw `DeadTokenError`.
     - Anything else: throw an `Error` holding the HTTP status and FCM error status only.
     - Never include the token or the response body in errors or logs.
2. **`channel.ts`**: `PushMessage` gains `platform: "IOS" | "ANDROID"`.
3. **`push-router.ts`**: `PushRouter implements ChannelAdapter` (channel `PUSH`). It holds one adapter per platform,
   sends by `message.platform`, rejects a platform with no adapter, and exposes `platforms()`.
4. **`channels.ts`**: build `ApnsChannelAdapter` when the APNs keys are set and `FcmChannelAdapter` when
   `FCM_PROJECT_ID` is set, and register one `PushRouter` if either exists. `DeliveryService` gains
   `pushPlatforms(): ("IOS" | "ANDROID")[]` (empty when there's no router).
5. **`reminders.service.ts`**:
   - `pushDevices()` selects `platform` and filters `platform: { in: this.delivery.pushPlatforms() }`, not `"IOS"`.
   - Pass `platform` into the push message.
   - `forgetToken()`'s audit reason becomes `reported dead by APNs` or `reported dead by FCM`.
   - The `Message` table, the `Channel` type and the daily-cap logic stay unchanged.
6. **`config/index.ts`**: add `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY` (all optional).
   - Client email and private key are required together, and either one requires `FCM_PROJECT_ID`, mirroring the APNs
     group check.
   - Replace literal `\n` in the key, as `channels.ts` does for APNs.
7. **Logger:** confirm `FCM_PRIVATE_KEY` and `authorization` headers are redacted (`common/logger.ts`).
8. **Docs:** `.env.example` (commented FCM block) and `docs/cloud-environment/gcp-dev-environment.md` step 7 (FCM
   alongside APNs, keyless on the VM).
9. **Tests** (pattern: `__tests__/apns.test.ts` and `vertex-gemini.provider.test.ts`, fake `fetch`, no network):
   - Adapter: request shape, success, `UNREGISTERED`, other 4xx/5xx, timeout, token caching and refresh on 401, both
     token sources.
   - Router: per-platform routing.
   - Config: validation cases.
   - `reminders.int.test.ts`: one iOS and one Android device; each gets one push; retries don't duplicate; a dead FCM
     token is cleared and audited; with no FCM config, Android devices are skipped and iOS behaviour is unchanged.

**Done when:** the tests pass; an APNs-only configuration behaves exactly as before; `push.enabled` still gates
everything.

### WP4 — Push in the Android app (M) · branch off `mobile` (after WP1 and WP3)

1. **Notification channel.** Add `src/notification-channel.ts` with `ensureReminderChannel()`. On Android it calls
   `Notifications.setNotificationChannelAsync("reminders", { name: "Availability reminders", importance: HIGH })`.
   Call it at app start, before any permission request: Android 13+ only shows the prompt once a channel exists. The
   id must match the server's `channel_id`.
2. **`src/push.ts`:**
   - `pushPermission()`: on Android, return `"denied"` when `Constants.expoConfig.extra.androidPush` is false.
     Otherwise return the real status from `getPermissionsAsync()`, as on iOS.
   - `askForPush()`: keep the iOS options; Android needs none.
   - `registerThisDevice()` already sends `platform: "ANDROID"` and the token from `getDevicePushTokenAsync()` (the FCM
     token on Android).
   - `watchPushToken()`: check it doesn't loop on Android token refresh (the build-6 iOS bug).
3. **`src/components/push-alerts.tsx`:** the ask rule stays "undetermined and not yet prompted", after sign-in, with
   the explanation sheet. Below Android 13, permission is already granted, so no sheet appears and the device
   registers straight away. The in-app switch (`pushRemindersEnabled`) remains the contractor's control. Tap handling
   (`useLastNotificationResponse` + `pushTarget`) should work unchanged; cover it with a test.
4. **Tests:**
   - `src/__tests__/push.test.ts`: Android with and without `androidPush`; the permission mapping.
   - `push-target.test.ts`: an FCM-shaped request (`content.data.target`).

**`[HUMAN]` on device** (needs H2, H3, WP3 deployed to the dev VM, `push.enabled` on):
- A due reminder arrives with the app killed, in the background and in the foreground. Tapping it opens availability,
  through sign-in when signed out.
- Signing out, switching push off in settings, or revoking the permission in Android settings stops further pushes.

### WP5 — App Links and universal links (S–M) · server off `develop`, app off `mobile`

If 11B WP6 hasn't been done by the time this starts, do it here for both platforms; otherwise add only the Android
parts.

1. **Server** (`apps/api/src/static.ts`, before the SPA fallback):
   - Serve `/.well-known/assetlinks.json` as `application/json`, with no redirect.
   - It's built from `ANDROID_APP_PACKAGE` (default `com.join_loop.loop`) and `ANDROID_APP_CERT_SHA256` (a
     comma-separated list: the Play app-signing certificate and the upload certificate).
   - 404 when the fingerprints aren't set.
   - Same approach for `/.well-known/apple-app-site-association` from `IOS_APP_ID` (`TEAMID.bundle`), if not already
     there.
   - Tests for both, including the 404 path.
2. **Paths:** only the web routes for the ids in `RETURN_TARGETS` (`packages/domain/src/auth/return-target.ts`) and
   `/confirm`. Never `/` or a wildcard.
3. **App:**
   - `android.intentFilters` with `autoVerify: true` for the HTTPS host from `EXPO_PUBLIC_WEB_BASE_URL` and those
     paths. Add `ios.associatedDomains` if not already there.
   - Incoming links map to the existing `TARGETS` routes. `/confirm?token=…` opens a screen that redeems only on a
     button press, because email scanners open links. Never confirm on load.
4. **Docs:** env vars in `.env.example`; how to read the fingerprints in Play Console (App integrity) in the README.

**`[HUMAN]` on device (needs H5):** a link from a real email opens the app; Android settings show the domain as
verified; a non-allow-listed path stays in the browser.

### WP6 — Release pipeline, store listing and web (M) · workflow and app off `mobile`, web off `develop`

1. **`.github/workflows/android-release.yml`:**
   - Trigger: `workflow_dispatch` with input `environment` (`dev` | `production`), using the GitHub Environment
     `android-${{ inputs.environment }}` for secrets and approval.
   - `permissions: contents: read`.
   - Steps:
     1. Checkout, pnpm, Node from `.nvmrc`, the JDK React Native 0.88 requires, the Android SDK.
     2. `pnpm install --frozen-lockfile` and `pnpm build` (shared packages).
     3. Write `google-services.json` from secret `GOOGLE_SERVICES_JSON_B64` to `$RUNNER_TEMP` and export
        `GOOGLE_SERVICES_JSON`.
     4. Set `EXPO_PUBLIC_API_BASE_URL` and `EXPO_PUBLIC_WEB_BASE_URL` from Environment variables.
     5. In `apps/mobile`: `npx expo prebuild --platform android --clean --no-install`.
     6. Decode `ANDROID_UPLOAD_KEYSTORE_B64` to `$RUNNER_TEMP`.
     7. `./gradlew bundleRelease` with the `android.injected.signing.*` properties from
        `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS` and `ANDROID_UPLOAD_KEY_PASSWORD`.
     8. Upload the `.aab` as an artifact (7-day retention).
   - Fail early if the generated project's `targetSdkVersion` is below 36.
   - The workflow never prints secrets and never uploads to Play; a person uploads the AAB to the internal testing
     track.
   - Document it in `docs/cloud-environment/ci-cd-pipeline.md`, including the secret names for H4.
2. **Versioning** (D29): the README release steps say "raise `android.versionCode` before every upload".
3. **Web** (`develop`):
   - `welcome-page.tsx`: show a labelled QR code for each configured store link, not `IOS_URL ?? ANDROID_URL`.
   - Replace the TestFlight-only beta wording with text for both platforms. On Android the beta comes from Google
     Play's testing track.
   - Keep `my-loop-page.tsx` consistent with it.
   - Update or add tests.
4. **Store-listing drafts** in `docs/design-and-planning/phases/android-play-listing.md`, for a person to enter in Play
   Console:
   - Short and full description.
   - Data safety answers derived from what the app actually sends: email, name, phone, CV file, availability and
     preferences, device and push identifiers. No data sold, no ads, encrypted in transit, deletion available.
   - Account-deletion web link (the website's privacy page with deletion).
   - Content-rating notes, target audience 18+, and reviewer access via the 11B D17 review mailbox.

**`[HUMAN]`:**
- H1 and H4 done; run the workflow for `dev`; upload to the internal track; enter the listing.
- Set `VITE_ANDROID_APP_URL` and rebuild the web.
- Set `app.versions.android` for the environment.
- Internal testers complete sign-in, availability confirm, push, link open and account deletion.
- The Play pre-launch report shows no crashes or accessibility blockers.

### WP7 — Security and privacy review (S) · no branch unless fixes are needed

1. The agent writes `docs/design-and-planning/phases/android-security-review.md`, checking:
   - Merged-manifest exported components and permissions.
   - Backup exclusion.
   - No cleartext or debug flags in release.
   - FCM payloads carry only fixed wording and a target id.
   - No tokens or PII in server or app logs.
   - App Links scope.
   - The secrets live only in GitHub Environments.
2. It also drafts the D32 privacy-notice wording (Google as a push processor on Android) for a person to approve.

**`[HUMAN]`:** approve the review and the privacy wording (H8), then move from internal testing to a closed track.

## 6. Order

```
WP0 ─┬─ WP1 ── WP2 ─────────────┐
     ├─ WP3 (develop) ── WP4 ───┼── WP6 ── WP7
     └─ WP5 (needs H5) ─────────┘
H1–H8 run in parallel from day one.
```

WP1 and WP3 can be done in parallel. WP4 needs both. WP6's workflow can be written before H1 and H4 exist, but can
only be run after them.

## 7. Risks

- **Battery savers on some phones** (notably Samsung and Xiaomi) can delay background pushes. High priority helps,
  and the existing email fallback (`emailFallbackDue`) covers missed pushes.
- **Phones without Google Play services** get no FCM; they rely on email. Other Android app stores are out of scope.
- **Keyboard and edge-to-edge** layout issues are the most likely visual regressions (WP2).
- **Secrets committed by mistake** fail the CI secret scan (D24; ignore rules added in WP1).
- **Play review:** Data safety answers must match the app's behaviour exactly.
- **Rule 15:** iOS and Android builds will be at different versions at the same time, so server changes stay
  backward-compatible.

## 8. Definition of done (11D)

- [ ] WP0–WP7 merged; D20–D32 recorded; ADR 0015 addendum in place.
- [ ] Appendix A passes on two Android devices; iOS regression unchanged.
- [ ] FCM push live behind `push.enabled`; APNs-only configuration unchanged.
- [ ] App Links and universal links verified on real devices.
- [ ] Internal Play build accepted; listing, Data safety, deletion link and privacy notice complete.
- [ ] No secrets committed; no tokens or PII in logs; no unapproved dependency.

## Appendix A — Android regression checklist (seed for WP2)

Run on each device; record the build (`version (versionCode)`), device, Android version and result.

1. **Install and first launch:** the icon is correct (adaptive and themed); there's no permission prompt at launch; the
   status-bar icons are readable.
2. **Sign-in:** the email and code screens aren't hidden by the keyboard; a wrong code shows the error; resend
   respects the cooldown; "New to LOOP?" opens `/join` in the browser.
3. **Session:**
   - Kill and relaunch: still signed in.
   - After 15 minutes: a silent refresh.
   - "Sign out everywhere" on the web signs the app out.
   - Sign out in the app returns to sign-in.
4. **Home:** name, status badge and programmes match the web; pull to refresh; the bottom nav clears the gesture bar
   and the three-button bar.
5. **Availability:** confirm; update the situation; the date dialog opens and closes, and back dismisses it; notice
   fields.
6. **Profile, experience and preferences:** edit and save; back from a dirty form; "Edit on the website" links.
7. **CV:** pick PDF and DOCX from Downloads and Google Drive; upload; pending → done; delete with confirmation.
8. **Messages:** inbox and unread count; opening a message.
9. **Invite and Founding:** share sheet text; copy link.
10. **Privacy:** data export share; account deletion with the emailed code, where back never skips the confirmation.
11. **Settings:** push switch; "Open Settings" goes to LOOP's Android notification settings; Terms and Privacy links;
    taking the profile off LIVE.
12. **Push (WP4):** prompt after sign-in with the explanation; arrives when killed, in background and in foreground; tap
    opens availability; stops after sign-out and after revoking permission.
13. **Links (WP5):** an emailed link opens the app; confirm needs a button press; unknown paths stay in the browser.
14. **Update gate:** `app.versions.android.minSupported` above the installed version shows the update screen.
15. **Accessibility:** 200% font size leaves no clipped or overlapping text on any screen; TalkBack reads the sign-in
    and availability flows in order.
