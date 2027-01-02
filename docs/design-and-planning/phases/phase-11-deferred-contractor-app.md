> Part of the [LOOP V33 Phased Implementation Plan](../LOOP_V33_Phased_Implementation_Plan.md) (§3 Phase detail). Source of truth is the master plan; this file is an extract.

### Phase 11 — Contractor App (11B in progress)
**Status (28 Dec 2026):** 11A (app sign-in, device registry, app skeleton) is done. 11B is in progress: the app screens and server-side push sending are built; push in the app and universal links are not. See the [11A execution plan](phase-11a-contractor-app-plan.md) and [ADR 0015](../adr/0015-contractor-app-stack.md). The [11B plan](phase-11b-contractor-app-plan.md) has the work packages.

The seams kept so far, which make the app additive:
- `/api/v1` stays backward-compatible and the generated OpenAPI client remains the only contract.
- Business rules and colour stay server-side.
- `Session.clientType` enum and `Contractor.firstAppSignInAt` already exist.
- The messaging adapter (Phase 8) is channel-agnostic.

The full app will need: JWT + rotating refresh tokens with reuse detection, device registry, push (APNs/FCM, payloads free of personal data), universal links on an allow-list, the `firstAppSignIn` evidence for Founding (Open Question 11), push preferences, and a pen-test round covering the app.

**Android (11D):** the same app on Google Play, planned in the [11D execution plan](phase-11d-android-app-plan.md).
