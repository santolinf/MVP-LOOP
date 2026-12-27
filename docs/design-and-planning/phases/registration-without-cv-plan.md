# Registration without a CV to hand (issue #41)

Status: work packages 1 and 2 built on `develop` (26 and 27 December 2026); 3 to 5 not started.
Sources: developer brief of 22 December (`LOOP mobile registration developer brief.pdf`), Richard's comment of
23 December on #41, and the consolidated QA report of 24 December (section 3.3).

## 1. Decisions taken

| Question | Decision |
| --- | --- |
| "Do it later" | The contractor completes the other steps, filling the profile by hand, and **goes live once a CV is processed** (the brief) |
| Data saved before the email code is accepted | A **separate holding record**, which becomes a contractor when the code is accepted |
| Reminders | After 1 hour, then **daily for 7 days**, then Richard phones (his comment on #41) |
| Referrals | Unchanged: a contractor counts towards their introducer **when they go live** |
| Passwords | None. Website and app already sign in with an emailed code (ADR 0002) |
| AI fails to read a CV | Keep it, flag it, they type their details and **can go live** (agreed by Richard, 27 December) |
| No text can be taken from the file | Keep it, flag it, ask for another before going live (agreed by Richard) |
| Live contractor replaces or deletes their CV | An accepted CV stands until a new one is accepted. Deleting takes them off live until another is added; profile and referral are kept (agreed by Richard) |

Two things to tell Richard:

- His 24 December report asks for contractors **with no CV** to register by typing their details. Under this plan they
  can fill in everything, but never go live without a CV.
- The last reminder goes on day 7. With the first link, that is up to nine emails in a week, which raises the risk of
  being marked as spam and so of sign-in codes landing in spam too.

## 2. Flow

Eligibility check, then: account and email code → CV ("Choose from phone or cloud" or "Do it later") → profile →
availability → preferences → review and go live.

## 3. Today

| Brief requirement | Today |
| --- | --- |
| 1. Account first | Missing: the account is step 3, after CV upload and profile review |
| 2. Resume on any device | Mostly missing: profile answers are kept in the browser tab until the account exists |
| 3, 4. "Do it later", upload link | Missing |
| 5. Late CV never overwrites | Largely built for signed-in uploads (`CvChange` suggestions) |
| 6. No CV, not in search | Missing: going live needs no CV file. Agency search is not built yet |
| 7. Four statuses | Missing |
| 8. Failed upload | Partly: error and retry only |
| 9. No duplicates | Built for the same email. The same mobile with another email is refused |
| 10. In-app browsers | Untested. A reload on the code screen forgets that a code was sent |
| Code limits, same message for any email | Built |
| Funnel tracking | Missing |

Bug found: the website says CVs up to 10 MB, but the default limit before an account exists is 5 MB
(`CV_MAX_BYTES_ANON`). Uploading after the account exists removes the difference.

The brief's open questions: only the profile review is pre-filled by AI and it can already be filled by hand; neither
the database nor the go-live rule assumes a CV; accepted files are PDF, DOC and DOCX.

## 4. Work packages

| # | Content | Branch |
| --- | --- | --- |
| 1 | **Account first.** `PendingRegistration` table holding name, email, mobile, acceptance choices and referral code. Code accepted: create the contractor. Reorder the website steps, save each on completion, resume at the next unfinished step, keep the code screen through a reload, send one "finish signing up" email, purge old holding records. ADR for the holding record | `develop` |
| 2 | **CV later.** "Do it later"; upload link (token stored hashed, shows no profile data, 7 days or until a CV arrives); go live requires a processed CV (rule in `packages/domain`); four statuses on My LOOP; late CV offered as suggestions | `develop` |
| 3 | **Reminders and Admin.** The schedule above, with a stop link and cancellation when a CV arrives; verified addresses only; 8am to 8pm for these emails. Admin list of who chose "Do it later", who has uploaded and who has finished, with a call task after day 7. Stop the existing CV and profile review reminders for unfinished accounts | `develop` |
| 4 | **Funnel tracking** by device and invitation source. The source needs a marker on shared links, or it cannot be told apart reliably | `develop`, `mobile` |
| 5 | **App.** Show the status and next action for a contractor who is not yet live | `mobile` |

Packages 1 and 2 must be released together. Package 1 changes the database (one new migration).

Testing in the WhatsApp and LinkedIn browsers, and code delivery to Gmail and Outlook, need a public HTTPS address and
a real email provider (B1 and B2 in [contractor-beta-qa-record](contractor-beta-qa-record.md)).

## 5. How package 2 works

- A request to go live with only the CV missing is kept (`goLiveRequestedAt`) and completed by a job that runs every
  minute, followed by a "You're now LIVE" email. Withdrawing a required consent or asking to delete the account drops it.
- Contractors who were already live without a CV stay live: the rule applies when going live.
- The upload link (`/add-cv?t=…`) is stored hashed, lasts 7 days, and stops uploading once a CV is accepted. It needs no
  sign-in and shows nothing about the account.
- A reading still pending after 10 minutes counts as our failure, so it does not hold anyone back.
- Not yet covered: Admin does not show the flag (package 3), and someone whose linked upload cannot be read is told on
  that page but not by email (package 3).

## 6. Open points

| # | Question | Proposed answer |
| --- | --- | --- |
| 3 | How long are holding records, and accounts with no CV, kept? The privacy notice must say | Holding records 30 days; accounts, Richard to choose |
| 4 | Wording for eight reminders. The brief has three, and Richard wants urgency about the 7 days | Draft from the brief's three for Richard to approve |
