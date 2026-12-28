# Notice period and earliest start date (permanent employees), with the contractor app QA round

Status: **Built**, 28 Dec 2026 (proposed 20 Dec). Requested by Richard. Work packages 1 to 3 are on `develop` and 4 on
`mobile`. The sections below are the plan as proposed; for current testing status see
[contractor-beta-qa-record](contractor-beta-qa-record.md).

Richard's QA brief of 16 Dec 2026 (`requirements/LOOP_Contractor_App_QA_Claude_Brief.md`) contains this change as
**APP-012** (rolling start date) and **APP-011** (permanent wording). Both are covered here. The other brief items are
in section 7. The findings came from reading the code before the work started.

## 1. Requirement

- A structured notice period dropdown that tells four weeks apart from one calendar month.
- Ask whether notice has been handed in. If not, earliest start = today + notice period, rolling daily. If so, the
  contractor enters a fixed date.
- Status stays blue (Permanently Employed) until the contractor confirms a change.
- A fixed date that passes prompts reconfirmation. It never changes availability by itself.
- The same values on app, website and Admin, from one shared calculation, also usable by future search and matching.
- Migrate existing text where it can be read reliably; otherwise ask the contractor.
- "Still correct" updates the confirmation timestamp only.

## 2. Today

- `ContractorJoinProfile.noticePeriodText` (free text, 60 characters) and `earliestStartDate` (date) are stored as
  entered. Nothing is calculated and nothing checks for a past date.
- Website (`availability-form.tsx`, `profile-editors.tsx`, `my-loop-page.tsx`), app (`availability.tsx`) and Admin
  (notice text only) each read these fields directly.
- Already as required: permanent stays blue (`deriveUnderlyingStatus`), and confirming availability does not touch
  the notice fields.
- `ContractorPreferences.noticePeriod` is an older enum with no months. It is unused and stays untouched.

## 3. Design

**Data.** On `ContractorJoinProfile`, add `noticePeriod` (enum, nullable) and `noticeGiven` (boolean, nullable).
`earliestStartDate` then means the fixed date and is only used when `noticeGiven` is true. The text column is kept
for migration and old clients. The rolling date is never stored as the contractor's answer.

**Options.** None, 1 week, 2 weeks, 4 weeks, 1 month, 6 weeks, 8 weeks, 2 months, 3 months, 6 months.

**Calculation** (`packages/domain`, one function): from the notice period, `noticeGiven`, the fixed date and `now`,
return a date and a state: `ROLLING`, `FIXED`, `FIXED_PASSED` or `NEEDS_CONFIRMATION`.

- "Today" is the Europe/London date.
- Weeks add 7 days each. Months add calendar months, limited to the last day of a shorter month
  (31 Jan + 1 month = 28 Feb, or 29 Feb in a leap year).

**API.** The server returns the calculated date and state; clients never calculate (architecture rule 13).

**Old clients** (including the TestFlight build) must keep working: a save that omits the new fields must not wipe
them, one that sends back unchanged new fields with new notice text must re-read the text, and the calculated values
must not be part of the body that clients send back.

**Search.** A cached column, like `searchColour`, set on save and refreshed daily by the freshness sweep. Screens
always calculate live.

**Fixed date passed.** The contractor stays blue. The app and website show a prompt, and one new reminder type goes
by email (and push). Search treats the date as unknown.

**Migration.** Convert only unambiguous text ("4 weeks", "one month", "3 months"). Ranges, qualifiers and anything
else become `NEEDS_CONFIRMATION`. `noticeGiven` is unknown for every existing contractor, so all are asked.

Every change writes an `AuditEvent`. No new dependencies.

## 4. Questions for Richard

| # | Question | Proposed answer |
| --- | --- | --- |
| 1 | Is the list of notice periods right? | As above |
| 2 | Existing contractors have not said whether they handed in notice. What shows until they do? | The saved date, marked "please confirm"; nothing rolls until they answer |
| 3 | Should weekends and bank holidays move the date? | No |
| 4 | A fixed date has passed and they tap "Still correct". | Timestamp updates, the date stays, the prompt stays until they change it |
| 5 | How often to remind after a fixed date passes? | The day after, then 3 and 7 days later |
| 6 | Admin staff can already confirm availability for a contractor. Does that count as "personally"? | Keep it, as it is audited with a reason |

## 5. Tests

Domain table tests: daily rollover, every option, month ends, leap years, both UK clock changes and times near
midnight, fixed date before, on and after the day. Parser tests for migration. API integration tests: "Still correct"
leaves notice and fixed date unchanged, old-client saves, audit events. Existing Playwright tests updated.

## 6. Work packages (one PR each)

1. Domain, schema, migration and API (`develop`).
2. Reminder for a passed date, and the search cache (`develop`).
3. Website and Admin (`develop`). Includes the APP-011 wording on the website.
4. App (`mobile`). Includes the APP-011 wording, and notice and earliest start on the Home screen, which today shows
   neither. The website already does.

Richard's example (four weeks on 16 Dec gives 13 Jan, then 14 Jan, 15 Jan) is a test case for PR 1. A date he has
already saved as a fixed date must not roll: existing contractors are asked first (section 3, Migration).

## 7. Other items from the QA brief

Kept out of the notice-period PRs. Findings are from reading the code and are not yet tested.

| ID | Finding | Next step |
| --- | --- | --- |
| APP-018 | "View" on Introductions in `founding.tsx` goes to Invite, which shows a count only. The server already returns a list with first names (`GET /referrals`). **Fix required, in the app.** | App PR on `mobile`: an introductions list with a privacy-safe row for each person |
| APP-018 | Attribution and Founding rules are built on the server. Not demonstrated. **Launch gate.** | Test with synthetic accounts on DEV: 0, 1, 5 and 6 referrals, duplicates, self-referral, a changed introducer, QR and link. Needs Frank's go-ahead for each DEV change |
| APP-015 | Links and QR are built from the server address, now `http://34.142.17.40:3000`. The DEV firewall admits two IP addresses, so anyone else is blocked. Cause **not established**. **Configuration.** | Decode the QR and compare it with the copied link. Real check needs staging over HTTPS |
| APP-016 | Share text is one line in `src/referrals.ts`. **Product decision.** | Use Richard's draft once the programme wording is approved |
| APP-UI-01 | Layout offset and clipped header on iPhone Pro Max. **Cannot diagnose without screenshots.** Suspect `page.tsx` padding or safe areas | Collect screenshots, then fix on `mobile` |
| APP-019 | Inbox and Admin campaigns exist. "Still correct" creating no notification may be as intended. Push in the app is WP5 | Test one synthetic recipient. Richard to approve which events create notifications |
| APP-014 | Marketing consents are coded as off by default. Help, terms and privacy text are Richard's content | Test with disposable accounts. Wire in the final content when supplied |

## 8. Suggested order

1. Notice-period PRs 1 to 4, including APP-011.
2. App fixes: introductions list, layout, share wording once approved.
3. WP5, push in the app. Richard marks the reminder mechanism as essential.
4. One TestFlight build (build number 2 or higher) covering 1 to 3, then staging for QR and link checks, then
   Richard's regression round.

## 9. Questions for Richard, from the brief

- Approve the "permanent employment" wording in APP-011.
- Approve the invitation text, once the programme terms are final.
- Which events should create an inbox notification?
- Is a push message required at launch, or can it follow?
- Should Founding require a verified app sign-in at launch? The flag `founding.require_app_signin` is off.
