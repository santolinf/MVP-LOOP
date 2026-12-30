# Phase 11B — Contractor App: stay current from the phone (execution plan)

> Part of [Phase 11](phase-11-deferred-contractor-app.md) in the [master plan](../LOOP_V33_Phased_Implementation_Plan.md).
> Follows [Phase 11A](phase-11a-contractor-app-plan.md). Stack: [ADR 0015](../adr/0015-contractor-app-stack.md).
> Status: **In progress**, 28 Dec 2026. WP0 to WP5 built (WP5 on 30 Dec, not yet tried on a device). WP6 (universal links) not started.
> WP7: a TestFlight build has been tested (1.0.0 (2)); see [contractor-beta-qa-record](contractor-beta-qa-record.md).
> iOS first. Stops for review after each WP.
> Agreed: D11 (scope split). D12: the Apple Developer account is ready; bundle ID and link scheme are still to be fixed.

## 1. Goal

An existing contractor installs LOOP from TestFlight, is reminded by push, and confirms or updates their availability
in a few taps. The app stays a thin client over `/api/v1`: no business rules, no colour calculation (rules 1 and 13).

## 2. What exists today

| Capability | Where | State |
| --- | --- | --- |
| Sign-in, token refresh, sign out, update gate, home with badge | `apps/mobile` | Done (11A) |
| Device registry with `pushToken` | `PUT /api/v1/me/device`, `Device` model | Done; the app sends `null` |
| Availability confirm | `POST /api/v1/me/availability/confirm` | Done |
| Inbox, notifications, preferences, consents, pause, export, delete account | `me`, `messaging`, `privacy` controllers | Done |
| One-touch confirm API | `POST /api/v1/confirm-links/redeem` | API done. **No web page calls it** (see WP0) |
| Link allow-list | `packages/domain/src/auth/return-target.ts` | Done |
| Channel adapter | `apps/api/src/modules/messaging/channel.ts` | Email only. Push needs more than a new adapter (WP4) |
| Public HTTPS environment | — | **None.** The dev VM has no public exposure and no production infrastructure code exists |

## 3. Scope

**In (11B):** the web fixes the app depends on, availability confirm and update, the My LOOP screens a contractor needs
on a phone, in-app account deletion, push reminders, universal links and an internal TestFlight build.

**Out (proposed 11C):** joining from the app (CV upload, profile review, go live), full profile, CV and assignment
editing, referrals and rewards screens, attestation, Android, public App Store release, OTA updates, biometric unlock,
certificate pinning.

## 4. Decisions needed

| # | Decision | Recommended default | Who | Blocks |
| --- | --- | --- | --- | --- |
| D11 | Scope split above | Accept. Ship "stay current" to testers first; joining stays on the website | Product | All |
| D12 | Apple Developer organisation account, bundle ID, deep-link scheme (open question 7) | Enrol now; D-U-N-S can take days | Richard | WP5 on a device, WP6, WP7 |
| D13 | Public HTTPS staging environment and domain | A staging environment running `NODE_ENV=production`, planned as its own piece of work. Test data only | Frank / Richard | WP6, WP7 |
| D14 | Push provider (open question 4) | Direct APNs from the API, using Node's built-in HTTP/2 and crypto: no relay and no new server dependency | Frank | WP4 |
| D15 | Does push replace email or add to it (open question 14) | Add to it for now. A push can be missed or switched off, and email is the proven channel. One reminder on two channels counts as one for the daily cap | Product | WP4 |
| D16 | Fresh code before account deletion | Add it. Master plan §4.2 requires it, but the endpoint only checks `confirm: true`, on web too | Product | WP3 |
| D17 | How Apple's reviewer signs in | A dedicated review mailbox, with access given in the review notes. No fixed code or sign-in bypass in the API | Richard | WP7 external testing |
| D18 | Attestation and Founding "verified first app sign-in" (open questions 11, 15) | Defer to 11C and keep `auth.attestation` and `founding.require_app_signin` off. If Founding must require a verified sign-in at launch, attestation moves into 11B | Product | 11C |
| D19 | Crash reporting | Apple's own crash reports from TestFlight; no third-party SDK | Frank | WP7 |

### New dependencies to approve

- `expo-notifications` (WP5).
- EAS CLI and an organisation-owned Expo account, if cloud builds are used (WP7; 11A decision D6).

## 5. Work packages

One PR per WP. Server and web changes branch from `develop`; app changes from `mobile`. Merge `develop` into `mobile`
after each server WP. Every PR answers the security checkpoint (master plan §4.11).

### WP0 — Web fixes (`develop`)

- Add the `/confirm` page. Reminder emails link to `/confirm?t=…`, and `apps/web/app/routes.ts` has no such route.
  The page needs a button press before redeeming, so a mail scanner that opens the link confirms nothing.
- Add "Sign out everywhere" to My LOOP (`POST /auth/logout-all` exists; the web has no button).

**Acceptance:** a link from a real reminder email in Mailpit confirms availability once; reuse, expiry and changed
facts lead to sign-in. e2e covers both. "Sign out everywhere" signs the app out.

### WP1 — Availability in the app (`mobile`)

- "Still the same" in one tap, and an update form for employment situation and dates.
- Validation from `@loop/contracts`, with date limits from `@loop/domain` as on the website; status and colour come from
  the API response. The next-check date is left out: the API does not return one (agreed 10 Dec 2026).
- Dates are picked with `@react-native-community/datetimepicker` (approved 10 Dec 2026).
- Server (`develop`): confirmations from app sessions are recorded as `APP`, not `WEB`.

**Acceptance:** a change in the app shows on web and Admin on the next read, with the same audit trail.

### WP2 — Messages and preferences (`mobile`)

- Inbox and notifications with read state, work preferences, and communication consents.
- Profile and CV are read-only, with a link to edit on the website.
- Preferences are the website's form, editable except extra towns and London boroughs (agreed 11 Dec 2026). The form's
  rules are shared from `@loop/domain` and its option labels from `@loop/ui`. The older `/me/preferences` is not used.
- Server (`develop`): consent changes from app sessions are recorded as `APP`.
- The website's Messages page showed fixed text rather than the inbox; fixed separately on `develop`.

**Acceptance:** consent changes apply to the next send; marketing and operational consent stay separate.

### WP3 — Privacy and account deletion (`mobile`, server part on `develop` if D16 is accepted)

- Pause, unpause, data export and delete account.
- D16: a one-time code before deletion, on web and app. Treat it as a change to an existing endpoint under rule 15.

**Decisions made in WP3**

- D16 accepted and built on `develop` (#74): `POST /me/delete-account/code` emails a code; delete needs `{ confirm, code }`. A wrong code is a 403, not a 401, so clients do not refresh or sign out over a typo.
- Data export uses the built-in iOS share sheet with the JSON as text, so no file or sharing package is added. A saved `.json` file would need `expo-file-system` and `expo-sharing`; decide if testers ask for it.
- After a successful delete the app clears its local sign-in and returns to sign-in.

**Acceptance:** deletion in the app signs out every session and removes devices; the erasure job runs as it does today.

### App design alignment (`mobile`, done before WP4)

The screens were rebuilt to the approved V33 prototype (`02_CONTRACTOR_APP`): dark theme, brand header, bottom tabs
(Home, Invite, Messages, Profile) and the pages Availability, Invite, Messages, Profile, Experience, CV, Founding and
Settings. This replaces the earlier "profile is read only in the app" decision. New mobile dependencies, approved by
Frank: `qrcode` (referral QR), `expo-clipboard` (copy link) and `expo-document-picker` (CV upload).

Where the prototype asks for more than the API offers, the app does not pretend:

- "I'm not sure yet" explains what happens; there is no way to set Unconfirmed by hand.
- The push notification switch is disabled until WP4 and WP5.
- Assignments have no responsibilities or technologies fields.
- The sign-in email is not shown; the photo is changed on the website.
- Privacy notice, terms and support contact are placeholders until they are published.

### WP4 — Push sending (server, `develop`)

- Migration: `Message.reminderId` is unique today, so one reminder cannot go to two channels. Make it unique per
  reminder and channel, keeping the "send once" guarantee.
- `Channel` gains `PUSH`; `OutboundMessage` must not require an email address.
- APNs adapter behind `ChannelAdapter`; credentials from env, never committed. Flag `push.enabled`, seeded off.
- Payloads carry no personal data: fixed wording and a link target id from the allow-list.
- A push preference separate from email. Remove tokens APNs reports as dead.

**Acceptance:** with the flag off, nothing changes. With it on, a due reminder produces at most one push per device and
one email, retries never duplicate, and tokens are never logged.

### WP5 — Push in the app (`mobile`)

- Ask for notification permission after sign-in, with a screen explaining why, not at first launch.
- Register the token with `PUT /me/device`; clear it when permission is withdrawn.
- Tapping a notification opens the screen for its target id; signed out, it goes through sign-in first.

**Acceptance:** on a real device, a reminder arrives and opens availability. Signing out stops pushes to that device.

**Before alerts can arrive:** an APNs key in `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY` and `APNS_BUNDLE_ID`; `APNS_ENVIRONMENT=production` for TestFlight builds; the `push.enabled` flag on; and the Push Notifications capability on the bundle ID.

Only availability reminders are pushed (Build 4 QA, APP-003). Other routine updates go to LOOP messages.

### WP6 — Universal links (server on `develop`, app on `mobile`)

- Serve `/.well-known/apple-app-site-association` explicitly, before the SPA fallback in `apps/api/src/static.ts`.
- Only the allow-listed paths and `/confirm`. The app redeems confirm tokens with the same button press as the web.
- Without the app installed, every link still works on the website.

**Acceptance:** on a real device, an emailed link opens the app; unknown paths stay in the browser.

### WP7 — TestFlight (`mobile`)

- Real bundle ID, icon and splash, privacy manifest, App Privacy answers and privacy policy URL.
- Store build (EAS or Xcode), `app.versions` set for the staging environment, release steps documented.
- A security review of the app, tokens, push and links before external testers.

**Acceptance:** an internal tester installs from TestFlight and completes sign-in, confirm, push and deletion.

## 6. Order

WP0 → WP1 → WP2 → WP3 → WP4 → WP5 → WP6 → WP7.

WP0 to WP4 need no Apple account or public environment, so they can start now. Start D12 and D13 at the same time: WP5
to WP7 cannot be finished without them.

## 7. Risks

- **No public environment** (D13) is the largest piece of unplanned work, and universal links and TestFlight depend on it.
- **Apple account lead time** (D12).
- **App Review** may question email-code sign-in (D17) or a sign-in-only app that sends people to the web to join. This
  matters at public release more than for TestFlight.
- **Older app versions** stay installed: server changes must stay backward-compatible (rule 15).
- **Email scanners** open links before people do; confirm must never happen on page load.

## 8. Definition of done (11B)

- [ ] Decisions D11–D19 recorded here, in ADR 0015 or in the master plan's open questions.
- [ ] `/confirm` works from a real reminder email.
- [ ] Availability, messages, preferences, privacy and deletion work on a real iPhone.
- [ ] Push reminders arrive with no personal data in the payload; universal links open the app.
- [ ] Internal TestFlight build installed and accepted.
- [ ] CI green; production image free of mobile packages; no secrets committed; no tokens or PII in logs.
- [ ] Flags for payouts, profit sharing and agency access still off.
