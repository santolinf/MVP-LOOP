# Phase 11A — Contractor App: server auth and mobile skeleton (execution plan)

> Part of [Phase 11](phase-11-deferred-contractor-app.md) in the [master plan](../LOOP_V33_Phased_Implementation_Plan.md).
> Builds on [ADR 0001](../adr/0001-one-platform.md) (one platform, one API) and [ADR 0003](../adr/0003-sessions-and-tokens.md)
> (cookie sessions now, app tokens deferred). Stack decision to record as ADR 0015 (WP0).
> Status: **Done**, 10 Dec 2026 (proposed 6 Dec). iOS first; Android later from the same codebase. Stops for review after each WP.

## 1. Goal

Make the API ready for a native app client and stand up `apps/mobile`: an Expo (React Native) app in this monorepo that
signs a contractor in with email OTP, keeps the session securely on the device and shows their My LOOP status from
the API. The app is a thin client over `/api/v1`, like the web. It does not add new business rules.

Why React Native + Expo: LOOP is TypeScript end to end. The app reuses `@loop/contracts` (Zod), the Orval-generated
TanStack Query hooks in `@loop/api-client` and the monorepo's lint, typecheck, test and CI. Business rules stay
server-side (CLAUDE.md rules 1 and 13), so a cross-platform client loses nothing that matters.

## 2. What already exists (do not rebuild)

Phase 2 left the app seams in place. Read these before starting:

| Capability | Where | State |
| --- | --- | --- |
| `MOBILE_APP` client type, `AppPlatform` enum | `packages/contracts/src/auth.ts`, `packages/db/prisma/schema.prisma` (`Session`) | Done |
| Bearer JWT (HS256, 15 min, `sub` + `sid`) | `SessionService.signAccessToken` / `verifyAccessToken` in `apps/api/src/modules/auth/session.service.ts` | Done |
| Opaque refresh token, SHA-256 hashed, rotated on every use | `SessionService.refresh`, `POST /api/v1/auth/token/refresh` | Done, **no reuse detection** |
| App session lifetime 90 days absolute, no idle timeout | `APP_SESSION_DAYS` in `session.service.ts` | Done |
| Guard accepts `Authorization: Bearer` and re-checks the session on every request (revocation is immediate) | `apps/api/src/common/auth.guard.ts` | Done |
| `AuthResult` returns `accessToken`, `refreshToken`, `expiresInSeconds` for `MOBILE_APP` | `otp.service.ts` → `SessionService.create` | Done |
| `firstAppSignInAt` / `firstAppSignInSessionId` set on first `MOBILE_APP` verify | `otp.service.ts` | Done (not attestation-gated) |
| Attestation field accepted, not verified; `auth.attestation` flag seeded off | `otp.service.ts` (`TODO(spec)`), `packages/db/src/seed.ts` | Stub |
| `founding.require_app_signin` flag (seeded off) | `founding.service.ts`, `packages/domain/src/founding` | Done |
| `x-device-id` header: per-device rate limit, referral device hash, CORS allow-list | `common/rate-limit.ts`, `referrals.service.ts`, `common/security.ts` | Done |
| Logger redacts `accessToken`, `refreshToken` | `apps/api/src/common/logger.ts` | Done |
| Channel-agnostic messaging (`ChannelAdapter`) | `apps/api/src/modules/messaging/channel.ts` | Email only |
| Sign out, sign out everywhere, session list | `auth.controller.ts` | Done |

## 3. Scope

**In (11A):** refresh-token reuse detection, a device registry, supported-app-version config, a client transport in
`@loop/api-client` that works outside the browser, shared availability labels, the `apps/mobile` skeleton (sign in,
My LOOP home, sign out, update gate), and the monorepo, CI and Docker changes needed to carry it.

**Out (11B and later):** push sending (APNs/FCM adapter), push preferences, universal links / `/.well-known` files,
attestation verification, in-app registration and the join flow, feature parity with web My LOOP, OTA updates, store
listing and release, Android build, analytics or crash reporting, pen test. See section 7.

## 4. Decisions needed

Each has a recommended default, so work can start. Record the outcome in ADR 0015 or the plan's open questions.

| # | Decision | Recommended default | Blocks |
| --- | --- | --- | --- |
| D1 | Mobile stack | React Native + Expo (latest SDK), Expo Router, TypeScript strict | WP0 |
| D2 | Apple Developer account (organisation), bundle ID, Android package name | Richard's organisation enrols now (D-U-N-S can take days). IDs are `TODO(spec)` placeholders until then | Device builds, not WP1–6 |
| D3 | Token lifetimes (was open question 7) | Keep 15 min access / 90 days absolute refresh. No idle timeout for the app | — |
| D4 | Refresh reuse grace window | Strict: no grace. The client makes refresh single-flight. Revisit only if real false positives appear | WP1 |
| D5 | Biometric unlock, certificate pinning (was open question 7) | Defer both to 11B. Pinning adds rotation risk for little gain over TLS + Keychain at MVP | — |
| D6 | Build service | EAS Build (cloud) for store builds; local Xcode for day-to-day. Needs an Expo account owned by the organisation | WP6 device builds |
| D7 | Registration in the app | Not in 11A. Sign-in only; "New to LOOP?" opens `/join` on the website | WP6 |
| D8 | Attestation provider and question number | App Attest (iOS) / Play Integrity (Android) in 11B, flag stays off. The code's `TODO(spec)` calls this Q8, but master plan Q8 is admin identity: give attestation its own open question | 11B |
| D9 | Founding "verified first app sign-in" (open question 11) | Business call. If "verified" means attested, change `firstAppSignInAt` to be set only when `attestationVerified` is true (11B) | 11B |
| D10 | pnpm isolated installs vs `nodeLinker: hoisted` | Keep isolated (Expo supports it since SDK 54). Switching to hoisted is workspace-wide, so it needs a flag before doing it | WP7 |

## 5. Work packages

One PR per WP (CLAUDE.md: one spec area per PR). Run `pnpm lint && pnpm typecheck && pnpm test` before each PR is
declared done.

### WP0 — Docs and ADR

- ADR 0015 "Contractor app stack": D1 with the reasons in section 1, the alternatives considered (Flutter, Kotlin
  Multiplatform, fully native) and why they lost here.
- Master plan section 3 Phase 11 and `phases/phase-11-deferred-contractor-app.md`: link this plan and change the status
  from "not scheduled" to "11A in progress". Update the phase README list.
- Open questions: mark Q5 and Q7 as reopened, add the attestation question (D8), and note D9 against Q11.
- CLAUDE.md: add `apps/mobile` to the stack and repository layout, and state that `apps/mobile` has no `build` task in
  Turborepo (store builds go through EAS/Xcode).

### WP1 — Refresh-token reuse detection (server)

Today a rotated (stale) refresh token gets a 401, but the session stays alive. If the token was stolen and used first,
the attacker keeps the session. Fix it as follows:

- Prisma model `RetiredRefreshToken { hash String @id, sessionId String, retiredAt DateTime @db.Timestamptz }` with
  an index on `sessionId`. Migration `add_retired_refresh_tokens`.
- `SessionService.refresh`: do the rotation and the insert of the old hash into `RetiredRefreshToken` in one
  `prisma.$transaction`, keeping the existing conditional `updateMany`.
- When the presented hash is not current but is found in `RetiredRefreshToken`, revoke that session (`revokedAt`,
  `refreshTokenHash: null`) and write an `AuditEvent` with action `auth.refresh_reuse_detected` (rule 12). Log a warning
  that names the session id only, for the "refresh reuse" auth-anomaly alert in master plan section 4.10. Return the same
  401 body as an unknown token, so the response gives nothing away. Also update master plan section 4.3, which already
  names reuse detection as deferred.
- Clean-up: delete retired rows whose session is revoked or expired, in a scheduled job following the
  `rate-limit-cleanup.job.ts` pattern (pg-boss singleton key). Erasure (`modules/privacy/erasure.ts`) deletes them too.
- Tests:
  - Unit tests in `session.service.test.ts`.
  - Integration test (Testcontainers): rotate twice, present the first token, expect a 401 and a revoked session. A
    previously valid access token for that `sid` is then rejected by the guard.
  - A test that documents strict behaviour for two parallel refreshes with the same token (D4).

**Acceptance:** a reused refresh token revokes its session, is audited and logged without token values, and every
existing auth test stays green.

### WP2 — Device registry (server)

- Prisma model `Device`:
  - `id` (uuid), `contractorId`, `sessionId @unique`, `platform AppPlatform`.
  - `installIdHash` (SHA-256 of `x-device-id`), `appVersion`, `osVersion`.
  - `pushToken String? @unique`, `pushTokenUpdatedAt`, `createdAt`, `lastSeenAt`.
  - Migration `add_device_registry`.
- Contract `packages/contracts/src/device.ts`: `RegisterDeviceSchema` (`platform`, `appVersion`, `osVersion`,
  `pushToken` nullable) and `RegisterDeviceResultSchema`. Export it from the index.
- Endpoint `PUT /api/v1/me/device` (operationId `registerDevice`): upsert keyed by the caller's session. Only for
  `MOBILE_APP` sessions; a web session gets a 403. Write an `AuditEvent` on create and when the push token changes, not
  on every touch.
- Revocation paths remove push reachability: `SessionService.revoke` / `revokeAll`, the erasure request in
  `modules/privacy/privacy.service.ts` and `modules/privacy/erasure.ts` delete (or null the push token of) the affected `Device` rows.
- Add `pushToken` to the logger redaction list.
- Optional, additive: `SessionItemSchema` gains `platform` and `appVersion` so "signed-in devices" can name them.
- Run `pnpm api:generate` and commit the regenerated client.
- Tests: integration tests for upsert, the web-session 403, cleanup on logout, logout-all and erasure.

**Acceptance:** an app session can register and update its device, signed-out sessions keep no push token, and erasure
removes the rows.

### WP3 — Supported app versions (server)

- Runtime config row `app.versions` in `ReminderConfig`, read field by field over defaults (pattern:
  `common/auth-config.ts`). Seed it in `packages/db/src/seed.ts`:
  `{ ios: { minSupported: "1.0.0", latest: "1.0.0" }, android: { minSupported: "1.0.0", latest: "1.0.0" } }`.
- `PublicConfigSchema` gains an optional `app` object with the same shape (an additive, backward-compatible change,
  per rule 15). `public-config.service.ts` fills it in.
- Admin editing is 11B. Until then the row is changed by seed or SQL, with an audit note.

**Acceptance:** `GET` public config returns `app` versions, and existing web consumers are unaffected.

### WP4 — API client transport for non-browser clients (`packages/api-client`)

Today `customFetch` (`src/fetcher.ts`) assumes a same-origin browser: relative URLs, `credentials: "include"` and CSRF
read from `document.cookie`. Generated code imports `customFetch` from `../../fetcher`; do not edit generated files.

- Add `configureApiClient(options)` in `src/fetcher.ts`, exported from `src/index.ts`. It takes:
  - `baseUrl`: absolute API origin, prefixed to generated paths.
  - `credentials`: the mobile client sets `"omit"`.
  - `getHeaders()`: returns `Authorization` and `x-device-id`.
  - `onUnauthorized()`: refreshes the token and resolves `true` if the request should be retried.
- On a 401, call `onUnauthorized` once and retry once. Never retry `/auth/*` requests. With no configuration, the web
  and admin behaviour must stay byte-for-byte as today (CSRF header, `credentials: "include"`, error shapes).
- `package.json`: move `react` and `@tanstack/react-query` from `dependencies` to `peerDependencies`, and keep them in
  `devDependencies` for typecheck. **Why:** Expo SDK 58 pins React 19.2.3 while web is on `^19.3.1`. Under pnpm
  isolated installs, a regular dependency gives the app a second React copy ("Invalid hook call"). Check that web and
  admin still resolve and build.
- Add Vitest to the package (replace `"test": "echo no tests"`). Tests:
  - Unconfigured web path: CSRF on POST only, cookies included.
  - Configured path: base URL, headers, 401 → refresh → single retry, no retry loop, auth endpoints never retried.

**Acceptance:** web and admin are unchanged (their tests and e2e stay green), and the new fetcher tests pass.

### WP5 — Shared availability labels (`packages/ui`)

- Move the label and icon map (not the Tailwind classes) out of `src/availability-badge.tsx` into
  `src/availability-meta.ts`. Export it as the subpath `@loop/ui/availability-meta` so the app never imports DOM
  components.
- The web badge uses the new module, with no visual change. Labels stay as ADR 0010 defines them.

**Acceptance:** web renders identically, and the app can show the same label and icon for each server-supplied colour.

### WP6 — `apps/mobile` skeleton (Expo)

New runtime dependencies (this is the flag CLAUDE.md asks for): `expo`, `react-native`, `expo-router`,
`expo-secure-store`, `expo-application`, `expo-web-browser`, `@tanstack/react-query`. No server dependencies are added.

- **Scaffold:** `pnpm create expo-app apps/mobile` with the latest stable SDK. That is SDK 58 (React Native 0.88,
  React 19.2.3, Node ≥ 22.13) at the time of writing; check for newer. Package name `@loop/mobile`.
  - Use Continuous Native Generation: do not commit `ios/` or `android/`; configure everything in `app.config.ts`.
  - `tsconfig.json` extends `expo/tsconfig.base` with `strict`, `noUncheckedIndexedAccess` and `noImplicitOverride`
    (the same as `packages/config/tsconfig/base.json`). ESLint uses `@loop/config/eslint`.
- **Config:** `app.config.ts` sets name `LOOP`, scheme `loop` (`TODO(spec)` Q7 deep-link scheme), and
  `ios.bundleIdentifier` / `android.package` as `TODO(spec)` placeholders (D2). The API origin comes from
  `EXPO_PUBLIC_API_BASE_URL`, validated with Zod in `src/config.ts`. Nothing secret ships in the app.
- **Layout:**
  ```
  apps/mobile/
    app/_layout.tsx            QueryClientProvider, auth provider, version gate
    app/update-required.tsx    blocking screen when below app.versions.minSupported (WP3)
    app/(auth)/sign-in.tsx     email step
    app/(auth)/verify.tsx      code step
    app/(app)/_layout.tsx      redirects to sign-in when there is no session
    app/(app)/index.tsx        My LOOP home
    src/config.ts              env parsing
    src/api/configure.ts       configureApiClient: baseUrl, Authorization, x-device-id, onUnauthorized → refresh
    src/auth/token-store.ts    refresh token + install id in SecureStore; access token in memory only
    src/auth/session.ts        sign in, single-flight refresh, sign out
    src/components/availability-badge.tsx   React Native badge using @loop/ui/availability-meta
  ```
- **Sign-in flow:**
  1. `requestOtp` with `{ email, purpose: "SIGN_IN", clientType: "MOBILE_APP" }`. Show the code expiry from
     `expiresInSeconds` and allow resend after `resendAfterSeconds`.
  2. `verifyOtp` with `{ email, code, purpose: "SIGN_IN", clientType: "MOBILE_APP" }` and no attestation.
  3. Store the refresh token, then call `registerDevice` (WP2) with `pushToken: null`. Do not prompt for notifications
     in 11A.
  4. Show the home screen.

  Validate inputs with `OtpRequestSchema` / `OtpVerifySchema` from `@loop/contracts`, not with copied rules. Show
  RFC 9457 problem `title` / `detail` on errors.
- **Home:** `useGetMe` shows the contractor's name, availability badge (server colour with label and icon, per rule 13)
  and freshness as the API returns it, plus "Sign out" (calls `logout`, then clears storage). "New to LOOP?" opens
  `APP_BASE_URL/join` in the browser (D7).
- **Security and privacy:**
  - Refresh token in Keychain with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, so it is not in backups or carried to a new device.
  - Install id is a random UUID made on first launch (no advertising or vendor identifiers) and sent as `x-device-id`
    (≤ 128 chars, as the controller requires).
  - Never log tokens, emails or codes. No analytics or crash SDK until a DPIA decision.
- **Scripts:** `start` (not `dev`, so the root `pnpm dev` still runs api, web and admin only), `ios`, `lint`,
  `typecheck`, `test`. **No `build` script.**
- **Tests:** Vitest for `src/auth` (single-flight refresh under concurrent 401s, sign-out clears storage, store mocked)
  and `src/config`. Whether to add component tests (`jest-expo`) is a later decision; don't add Jest now.
- **README** (`apps/mobile/README.md`):
  - Needs a Mac with Xcode and the iOS simulator. Use a development build (`npx expo run:ios`), not Expo Go.
  - The simulator reaches the API at `http://localhost:3000`; a physical device needs the LAN IP in
    `EXPO_PUBLIC_API_BASE_URL`.
  - The seed creates no contractors: register one through the web join flow first, and read the OTP from Mailpit
    (`http://localhost:8025`).

**Acceptance:** on the iOS simulator against local `pnpm dev`, a registered contractor can sign in, see their name and
correct badge, kill and relaunch the app and still be signed in, and sign out. After 15 minutes the app refreshes
silently. A refresh-token reuse (WP1) signs the app out. "Sign out everywhere" on the web signs the app out on its
next request.

### WP7 — Monorepo, CI and Docker

- **pnpm:** `apps/*` is already a workspace. Keep isolated installs (D10). Use Expo's monorepo defaults for Metro and
  add `watchFolders` or resolver settings only if resolution fails. Make sure there is a single React and React Native
  instance in the app bundle.
- **Turborepo:** the app joins `lint`, `typecheck` and `test` automatically. No `build` or `dev` task (see WP6 scripts).
- **CI** (`.github/workflows/ci.yml`): the `verify` job now covers the app. The `security` job's licence allow-list and
  `pnpm audit --prod` now scan the React Native and Expo tree. Run both locally first. If a licence falls outside the
  list, flag it; don't widen the list silently.
- **Docker:** the `Dockerfile` does `COPY . .`, `pnpm install --frozen-lockfile`, `pnpm build`. Keep the app out of the
  production image: add `apps/mobile` to `.dockerignore` and filter the install to the API, web and admin graphs.
  Check that pnpm accepts the frozen lockfile with the mobile importer absent, and adjust if not.

**Acceptance:** CI is green with the app included, the production image builds with no `react-native` packages in it,
and image size and build time are roughly unchanged.

## 6. Order

WP0 → WP1 → WP2 → WP3 (server; can go in parallel with WP4–5) → WP4 → WP5 → WP6 → WP7.
WP7's Docker step must land before or with WP6, so the first PR that adds `apps/mobile` does not break the image build.

## 7. Next (11B), for planning, not for building now

- Push channel: an APNs/FCM adapter that implements `ChannelAdapter` with no cadence-engine change, PII-free payloads,
  push preferences, and the provider choice (open question 4; direct APNs/FCM keeps the UK-residency and cloud-agnostic
  rules; Expo's push relay needs a DPIA note).
- Universal links: `/.well-known/apple-app-site-association` and `assetlinks.json` served before the SPA fallback in
  `apps/api/src/static.ts`, paths limited to the return-target allow-list, and one-touch confirm links opening in the
  app.
- Attestation (D8) and the Founding verified-sign-in rule (D9).
- My LOOP parity screens, the join flow (CV upload via presign, review, go live) and in-app account deletion (App Store
  requirement for apps that create accounts; `deleteMyAccount` already exists).
- OTA updates (`expo-updates`) inside rule-15 limits, the Admin editor for `app.versions`, TestFlight and App Store
  release, the Android build, and a pen test covering the app.

## 8. Risks

- **React version skew** between web (19.3) and Expo (19.2): mitigated by peer dependencies (WP4). Every Expo SDK
  upgrade must be checked against shared packages.
- **React Native libraries under pnpm isolated installs:** some may fail to resolve. D10 is the fallback, with a flag.
- **Licence or audit failures** from the React Native tree blocking CI (WP7).
- **Apple account lead time** (D2) delaying device and TestFlight builds. It doesn't block simulator work.
- **Email OTP on a phone** means switching to the mail app and back. Watch drop-off; 11B universal links can carry a
  sign-in link.

## 9. Definition of done (11A)

- [x] ADR 0015 accepted; master plan, phase files, open questions and CLAUDE.md updated.
- [x] Refresh reuse detection, device registry and app versions shipped with unit and integration tests; client
      regenerated.
- [x] `@loop/api-client` works in browser and app; web and admin e2e green.
- [x] `apps/mobile` meets the WP6 acceptance on the iOS simulator.
- [x] CI green with the app included; production image free of mobile packages.
- [x] No feature flags enabled; no secrets committed; no tokens or PII in logs.
