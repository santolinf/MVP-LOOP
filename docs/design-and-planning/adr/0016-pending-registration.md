# ADR 0016: A holding record for unverified registrations

Status: accepted, 26 December 2026. Issue #41.

## Context

Registration now starts with the account, and what is typed must be saved before the email code is accepted, so that it
can be finished later on any device. `Contractor.email` and `Contractor.phone` are unique, and every contractor row is
seen by reminders, referrals, Admin and the Founding rules.

## Decision

Save it in `PendingRegistration`, one row per email. It becomes a `Contractor` when a code for that email is accepted,
on either the registration or the website sign-in screen, and is deleted in the same transaction.

- Saved by `POST /auth/otp/request` when a REGISTER request carries the details. The response is the same as before.
- Never written for an email that already has an account. The app cannot finish one: registration is on the website.
- One "finish signing up" email after an hour, then purged after 30 days (to be confirmed, and stated in the privacy
  notice).

## Consequences

- A mistyped or borrowed mobile cannot block its owner.
- Someone can overwrite the saved details for an email they don't control. They never receive its code; the owner would
  see those details on an account they created by signing in, and can change the name.
- Who introduced the contractor, when typed rather than carried by a link, is attached by the website after the code, so
  it is not kept if they finish on another device.
