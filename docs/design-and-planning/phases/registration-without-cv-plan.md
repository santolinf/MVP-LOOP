# Registration without a CV to hand (issue #41)

Status: work packages 1 to 4 built on `develop` and package 5 on `mobile` (26 and 27 December 2026).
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

## 6. How package 3 works

- A job runs every five minutes. Reminders go one hour after "Do it later", then daily on days 1 to 7, from 08:00 to
  20:00 UK time (`packages/domain/src/cv-reminders`). Missed ones are not sent as a burst. Each carries a fresh link and
  a stop link (`/stop-reminders`). They end when a CV arrives.
- A file with no text in it is emailed about once, however it was uploaded.
- On day 8 a call task is raised. Admin has a "CV follow-up" tab, and a contractor's page shows the CV flag.
- Accounts that are not live no longer get the 90-day profile review or the CV review reminder.
- Someone who leaves at the CV step without choosing "Do it later" gets the same reminders and call task, counted from
  when the account was made (Richard, 27 December).

### Reminder wording, for Richard to approve

Every email starts "Hi [first name]" and gives the upload link, "The link works for 7 days and can only be used to add
your CV" and "Stop these reminders". Rows marked *brief* are the brief's own words.

| When | Subject | Message |
| --- | --- | --- |
| 1 hour (*brief*) | One step left to go live on LOOP (or "Finish your LOOP profile" if other steps are open) | agencies can’t find you on LOOP until your CV is added. If you’re at your computer now, you can upload it here: |
| Day 1 | Add your CV to go live on LOOP | your LOOP account is saved, but agencies can’t find you until your CV is added. It takes a minute: |
| Day 2 (*brief*) | Agencies can’t see your profile yet | your LOOP profile is still hidden from agencies because it has no CV. Add yours here and we’ll do the rest: |
| Day 3 | Your LOOP profile is waiting for your CV | your details are saved. Add your CV and we’ll read it for you: |
| Day 4 | Still hidden from agencies: add your CV | your LOOP profile is still hidden from agencies because it has no CV. Any recent PDF or Word version will do: |
| Day 5 | Don’t miss out: add your CV this week | we only have a couple more reminders for you. Add your CV now so agencies can find you: |
| Day 6 | Tomorrow is our last CV reminder | your LOOP profile is still hidden from agencies because it has no CV. Add it today: |
| Day 7 (*brief*) | Last reminder: add your CV to LOOP | this is our last reminder. Your account is saved, and you can add your CV whenever you’re ready: |
| Unreadable file | We couldn’t read your CV | we couldn’t take any text from the file you added (for example a scanned picture or a protected file). Please upload a different one here: |

## 7. How package 4 works

- One `FunnelJourney` per person: a time for each step, a source tag, a coarse device class and, for a late CV, which
  email brought it. No personal data. Erasure unlinks it from the account and keeps the counts.
- Decided 27 December: share buttons on the website (WhatsApp, LinkedIn, Email) each tag the link (`?s=`), as do the QR
  code and "Copy link"; a random first-party cookie (`loop_visitor`, 30 days) joins an opened link to the account; Admin
  has a "Funnel" tab, split by source and by device.
- LinkedIn's share page takes only the address, so the message there is the contractor's own.
- The app's share sheet tags its link `app`; its QR code and copy button tag `qr` and `cp`. The app has no registration of
  its own.
- Only accounts created after this is deployed are counted.
- To confirm with Richard: the cookie notice must mention `loop_visitor`, and how long journeys are kept (nothing
  removes them yet).

## 8. How package 5 works

- The app's home shows a "Your status" card for anyone not yet live, with the next action, and flags an unread CV and
  waiting suggestions. "My CV" shows the reading's progress and outcome.
- The app has no review and go-live screen: "Finish and go live" opens that page on the website, which may ask them to
  sign in.
- Not yet tried on a device or simulator.

## 9. Richard's answers, 27 December

| Question | Answer |
| --- | --- |
| Reminder wording, and up to nine emails in a week | Approved |
| No CV | Not live; reminders as above. Kept as built: the other steps can be filled in meanwhile |
| People who leave at the CV step | Chase them in the same way |
| Cookie notice | Happy; draft it |
| Retention | 30 days for all |
| Email service | Happy for it to be set up |

How retention works:

- **No CV and never live:** emailed on day 27, erased on day 30 (never less than three days after the warning). Accounts
  that existed before this release get 30 days from the release. An account that has been live is never erased this way.
- **Funnel journeys:** after 30 days each is added to a monthly total and deleted. A step taken after that is not
  counted. The 90-day and all-time views include whole months.
- **Unconfirmed sign-ups:** 30 days, as before.

Still for Richard to approve: the deletion warning email, and the two paragraphs added to the Privacy Notice
("How long we keep information" and "Cookies").

Added 27 December: "Don't count my visit" in the Privacy Notice's Cookies section, with no pop-up. It deletes the
visitor cookie and that visit's record, and sets `loop_no_count` so nothing more is recorded from that browser.

Email still to do: an account with the provider (Postmark has an adapter) in the business's name, DNS records for the
sending domain, and the token and webhook secret in the environment.

## 10. Open points

None beyond those above.
