# Contractor beta: QA record, gap analysis and action plan

Source: Richard's consolidated QA report of 24 December 2026 (TestFlight 1.0.0 (2)), GitHub issue #80.
Analysis: 26 December 2026. **No application code was changed to produce this.**
Update the status column here as items are done.

Status words: **Manual PASS** (Richard's testing), **Automated PASS** (tests run for this analysis), **Built,
untested**, **Gap** (missing or wrong in the code), **Decision** (needs an answer first), **Later** (agency side).

## 1. Already working: do not rebuild

| Area | Status |
| --- | --- |
| Availability colours, transitions, 28/29-day boundary, Unconfirmed on the end date | Manual PASS |
| Permanent employment: rolling and fixed dates, app and website in step | Manual PASS |
| Marketing preferences, profile visibility, passwordless sign-in and sign-out | Manual PASS |
| Notice options (all ten), rolling date, fixed date, legacy "please confirm" | Automated PASS |
| Fixed date passed: reminders on day 1, 3 and 7; stop when the date changes; "Still correct" leaves them | Automated PASS (not yet seen delivered) |
| Admin confirming on a contractor's behalf: staff, time and reason audited, source recorded as Admin | Built, untested |
| Referral attribution at registration, self and repeat referrals refused, Admin shows the introducer and can override | Built; unit tests pass; not shown end to end |
| Terms, Privacy, support email, acceptance and marketing consent (#81) | Built after build 1.0.0 (2); not deployed |

Report section 4 (automated tests) is therefore mostly covered. To add: an explicit weekend and bank-holiday case.

## 2. Gaps

| ID | Item (report section) | Finding | Proposed change | Where | Size | Status, 27 December |
| --- | --- | --- | --- | --- | --- | --- |
| G1 | Unconfirmed success message (2.1) | On the contract end date the status is already grey, but "Still correct" is still offered and says "You're up to date". Two places in the app (`index.tsx`, `availability.tsx`); the website's email confirm page says the same. | Choose the message from the status the server returns. No change to availability rules. | `mobile`, `develop` | Small | **Done** (app, website, confirm link) |
| G2 | "Needed to be LIVE" (2.2) | App `settings.tsx`, and the website's My LOOP privacy page. | Remove on both, for every row that shows it. Keep the confirmation dialogue. | `mobile`, `develop` | Small | **Done** (app, website) |
| G3 | Referral entry point (2.3) | Links go to `/join?ref=`. The website already keeps a code arriving on any page. | Change the link to `/?ref=`. Old links keep working. Add a browser test from homepage to registration. | `develop` | Small | **Done.** The code is also saved before the page finishes loading; browser test added |
| G4 | Attribution proof (2.4) | A referral counts only once the new contractor reaches **GO LIVE**, not on account creation. | Add an end-to-end test against the real API, then the manual run in section 4. | `develop` | Medium | **Open.** No end-to-end run against the real API yet |
| G5 | Account contact details (2.6) | There is no way to change email or phone, and the app says to do it in My Profile. | For the beta: correct the wording and point to support. Later: verified email change. **Decision.** | `mobile`; later `develop` | Small; later medium | **Done** for the beta: the app points to support. Verified change is later |
| G6 | Admin messaging (2.5) | One-to-one messages and campaigns are built. A one-to-one message only appears in the inbox; nothing alerts the contractor. | Give Richard an Admin login and test. Add an alert if wanted. **Decision.** | config; `develop` | Small | **Open.** Needs Richard's Admin login |
| G7 | Registration without a CV (3.3) | The CV upload is mandatory, and the account is created only after it. Go-live itself needs one headline or skill, not a CV file. | See decision D1. | `develop` | Large | **Done** in #41: no CV, not live |

Carried over from the 16 December brief and **not** in the new report (decision D5):

| ID | Item | Finding | Proposed change |
| --- | --- | --- | --- |
| C1 | Introductions history (APP-018) | "View" opens Invite, which shows a count only. The server already returns first names. | Add the list in the app. |
| C2 | Invitation wording (APP-016) | Share text is still one generic line. | Use approved wording. |
| C3 | iPhone Pro Max layout (APP-UI-01) | Cannot be diagnosed without screenshots. | Confirm whether still seen. |
| C4 | Push notifications (APP-019) | Not built in the app; Settings says "Coming soon". | Confirm whether needed for the beta. |

Merged locally on 27 December; not deployed and not yet in a TestFlight build.

## 3. What stops 20 testers that the report does not list

| ID | Blocker | Detail |
| --- | --- | --- |
| B1 | Testers cannot reach the system | DEV is private and plain HTTP ([gcp-dev-environment](../../cloud-environment/gcp-dev-environment.md)). Invitation links and QR codes need a public HTTPS address. |
| B2 | No email reaches real inboxes | DEV sends to Mailpit, so no tester could receive a sign-in code. An email provider must be chosen and set up (Open Question 4). |
| B3 | Legal pages | Company number and incorporation date are still placeholders. The "Review and go LIVE" step says contact details and CV are not shared with agencies, which contradicts Terms section 6. |
| B4 | New app build | Logo, legal links and these fixes need a new TestFlight build, then a regression round. |

Accounts created before #81 have no recorded acceptance of the Terms.

Still open on 27 December: B1 to B4. For B2, Richard has agreed to an email provider being set up; the account and the
DNS records are still to be done.

## 4. Manual checks still needed

1. **Referral:** A shares a link; B opens it, registers and reaches GO LIVE; A's count goes to 1; Admin shows A as
   B's introducer. Repeat with the QR code, and once from inside WhatsApp.
2. **Admin message:** send to one synthetic contractor; check inbox, unread count, reading, and after signing in again.
3. **Overdue date:** confirm the day 1 email arrives, with the right name and date.
4. **Admin confirmation:** confirm on behalf; check the record shows Admin, the time and the reason.

## 5. Plan, in order

| Step | Content | Priority | Depends on |
| --- | --- | --- | --- |
| 1 | G1, G2, G3, and the G5 wording | P1 | D2, D3 |
| 2 | G4 attribution test; G6 Admin login and messaging test; manual checks | P1 | Richard's Admin access |
| 3 | B1 and B2: tester environment and email. **Start now: longest lead time** | P0 | D4 |
| 4 | G7 registration without a CV | P1 | D1 | Registration without a CV (also #41). | **Decided 26 December:** complete the steps, go live once a CV is processed. See [registration-without-cv-plan](registration-without-cv-plan.md). Tell Richard this differs from section 3.3 of this report. |
| 5 | C1 to C3, as confirmed | P2 | D5 |
| 6 | B3, then deploy, new TestFlight build, full regression | P0 | Company number |

Later, with the agency side: visibility exclusion and restoration, contract verification, rewards and payments.
Rewards and payouts stay switched off.

## 6. Decisions for Richard

Decided so far: **D1** complete the steps, live once a CV is processed (confirmed by Richard, 27 December). **D2** the
recommended message, and **D3** wording only (both decided 27 December; Richard still to be told). D4 to D6 are open.

| ID | Question | Recommendation |
| --- | --- | --- |
| D1 | Without a CV, can a contractor **complete** registration by typing their details (this report), or only save an account and finish once they have a CV (Richard's comment on #41)? | Decide before any work. Saving the account early and sending upload reminders is needed either way. |
| D2 | Is an Unconfirmed contractor hidden from search? The requested message says "to become visible again", but they are not hidden immediately. | "Your check-in has been recorded. Please update your availability to show your current status." |
| D3 | Contact details: wording only for the beta, or verified email change now? | Wording only. |
| D4 | What address and email sender will testers use? | `www.join-loop.com`, sending from the same domain. |
| D5 | Are C1 to C4 still wanted for the beta? | C1 yes; C2 when wording is approved; C3 if still seen; C4 after the beta. |
| D6 | Should Founding require an app sign-in? The app's checklist says so; the server does not enforce it. | Keep it off until the app is available to everyone who can register. |
