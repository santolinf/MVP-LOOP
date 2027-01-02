# ADR 0015: Contractor app stack

Status: **Proposed** (6 Dec 2026). Becomes Accepted when the WP0 PR is approved. Delivery is tracked in the
[Phase 11A plan](../phases/phase-11a-contractor-app-plan.md) (decision D1).

Builds on [ADR 0001](0001-one-platform.md) (one platform, one API) and [ADR 0003](0003-sessions-and-tokens.md)
(cookie sessions now, app tokens deferred; the token mechanics now exist server-side).

## Context

- The API already supports a native client: `MOBILE_APP` client type, short bearer JWTs, rotating opaque refresh tokens,
  a guard that re-checks the session on every request, and the `x-device-id` header.
- The whole repository is TypeScript. Business rules and colour live on the server (CLAUDE.md rules 1 and 13), so a
  client has little logic to share beyond contracts and generated API hooks.
- iOS first; Android later from the same codebase. The team is small and web-skilled.

## Decision

Build the contractor app as **React Native with Expo** in this monorepo (`apps/mobile`, package `@loop/mobile`):

- Latest stable Expo SDK, Expo Router, TypeScript strict (same compiler flags as `packages/config`).
- Continuous Native Generation: `ios/` and `android/` are not committed; configuration lives in `app.config.ts`.
- A thin client over `/api/v1`. It reuses `@loop/contracts` (Zod) and the Orval-generated TanStack Query hooks in
  `@loop/api-client`, and adds no business rules.
- Refresh token in the OS keychain (device-only, not backed up); access token in memory only.
- EAS Build for store builds, local Xcode for day-to-day (D6). `apps/mobile` has no Turborepo `build` task and is kept
  out of the production Docker image.

## Why

- One language and one toolchain: shared contracts, generated client, lint, typecheck, test and CI.
- Cross-platform loses nothing that matters, because rules are server-side.
- Expo covers secure storage, builds and (later) OTA updates and push without bespoke native code.

## Alternatives considered

| Option | Why it lost here |
| --- | --- |
| Flutter | Dart means a second language and no reuse of `@loop/contracts` or the generated hooks; the API contract would be generated a second time. |
| Kotlin Multiplatform (with SwiftUI/Compose UI) | Shares logic we deliberately keep on the server, still needs two UIs, and needs native skills the team doesn't have. |
| Fully native (Swift, then Kotlin) | Two codebases and two skill sets for a thin client; slowest route to Android. |
| PWA only | No keychain-grade storage and no push on the terms needed for 11B; weaker store presence. |

## Consequences and risks

- **React version skew:** Expo pins its own React, which can differ from web. `@loop/api-client` therefore declares
  `react` and `@tanstack/react-query` as peer dependencies (WP4).
- **pnpm:** keep isolated installs (D10). Switching to `nodeLinker: hoisted` is workspace-wide and needs a flag first.
- **Supply chain:** the React Native tree enters the CI licence allow-list and `pnpm audit` scans (WP7); licence
  failures are flagged, not waved through.
- **Store requirements:** account-creating apps need in-app account deletion (11B). Apple Developer enrolment (D2) can
  take days and blocks device builds only, not simulator work.
- **Deferred to 11B:** push (APNs/FCM adapter behind `ChannelAdapter`), universal links, attestation (D8, D9),
  biometric unlock and certificate pinning (D5), OTA updates.
- Provider-specific infrastructure stays out of the app and the API image (rule 14).

## Addendum: Android (2 Jan 2027)

Android is a second build of the same `apps/mobile` codebase, not a second app. The decisions are recorded in the
[Phase 11D plan](../phases/phase-11d-android-app-plan.md):

- **D20, one codebase:** iOS and Android ship from `apps/mobile`; the code is already almost all platform-neutral.
- **D21, push:** the API sends directly to FCM HTTP v1 with Node's built-in `crypto` and `fetch`. No Firebase Admin SDK
  and no Expo push service, so there is no relay and no new server dependency.
- **D22, credentials:** the FCM access token comes from the GCE metadata server when no key is configured, or from a
  service-account key in env (`FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY`). Keyless on GCP, provider-agnostic elsewhere.
- **D23, environments:** one Firebase project each for dev and production, so test sends cannot reach production phones.
- **D24, Firebase config:** `google-services.json` is never committed. `app.config.ts` reads its path from
  `GOOGLE_SERVICES_JSON`; without it the app builds with Android push switched off.
- **D26, signing and builds:** Play App Signing with an upload key. A manually started GitHub Actions workflow builds the
  release bundle; development builds run locally with `expo run:android`. This replaces EAS or Xcode for Android only.
