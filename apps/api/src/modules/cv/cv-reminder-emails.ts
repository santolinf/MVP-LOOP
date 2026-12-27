import { CV_UPLOAD_LINK_DAYS } from "@loop/domain";
import type { RenderedEmail } from "../auth/email-templates.js";

// TODO(spec): wording for Richard to approve. Steps 1, 3 and 8 are the brief's three messages; the rest are drafted from them.
const HIDDEN = "your LOOP profile is still hidden from agencies because it has no CV.";

const LAST = { subject: "Last reminder: add your CV to LOOP", body: "this is our last reminder. Your account is saved, and you can add your CV whenever you’re ready:" };

const STEPS: Record<number, { subject: string; body: string }> = {
  1: { subject: "One step left to go live on LOOP", body: "agencies can’t find you on LOOP until your CV is added. If you’re at your computer now, you can upload it here:" },
  2: { subject: "Add your CV to go live on LOOP", body: "your LOOP account is saved, but agencies can’t find you until your CV is added. It takes a minute:" },
  3: { subject: "Agencies can’t see your profile yet", body: `${HIDDEN} Add yours here and we’ll do the rest:` },
  4: { subject: "Your LOOP profile is waiting for your CV", body: "your details are saved. Add your CV and we’ll read it for you:" },
  5: { subject: "Still hidden from agencies: add your CV", body: `${HIDDEN} Any recent PDF or Word version will do:` },
  6: { subject: "Don’t miss out: add your CV this week", body: "we only have a couple more reminders for you. Add your CV now so agencies can find you:" },
  7: { subject: "Tomorrow is our last CV reminder", body: `${HIDDEN} Add it today:` },
  8: LAST,
};

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function render(subject: string, firstName: string | null, body: string, url: string, stopUrl: string): RenderedEmail {
  const hello = firstName ? `Hi ${firstName},` : "Hi,";
  const outro = `The link works for ${CV_UPLOAD_LINK_DAYS} days and can only be used to add your CV.`;
  return {
    subject,
    text: `${hello} ${body}\n\n${url}\n\n${outro}\n\nStop these reminders: ${stopUrl}\n`,
    html: `<p>${escapeHtml(hello)} ${body}</p><p><a href="${url}">Add your CV</a></p><p>${outro}</p><p><a href="${stopUrl}">Stop these reminders</a></p>`,
  };
}

/** `onlyCvLeft`: they have done every other step, which decides the first subject line (brief). */
export function renderCvReminderEmail(i: { step: number; firstName: string | null; url: string; stopUrl: string; onlyCvLeft: boolean }): RenderedEmail {
  const step = STEPS[i.step] ?? LAST;
  const subject = i.step === 1 && !i.onlyCvLeft ? "Finish your LOOP profile" : step.subject;
  return render(subject, i.firstName, step.body, i.url, i.stopUrl);
}

export function renderCvUnreadableEmail(i: { firstName: string | null; url: string; stopUrl: string }): RenderedEmail {
  return render(
    "We couldn’t read your CV",
    i.firstName,
    "we couldn’t take any text from the file you added (for example a scanned picture or a protected file). Please upload a different one here:",
    i.url,
    i.stopUrl,
  );
}

// TODO(spec): wording for Richard to approve. A service message, so it carries no "stop" link.
export function renderCvDeletionWarningEmail(i: { firstName: string | null; url: string; deletesOn: Date }): RenderedEmail {
  const date = i.deletesOn.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
  const hello = i.firstName ? `Hi ${i.firstName},` : "Hi,";
  const body = `we haven’t received your CV, so your LOOP account and the details you entered will be deleted on ${date}. To keep it, add your CV before then:`;
  const outro = `The link works for ${CV_UPLOAD_LINK_DAYS} days and can only be used to add your CV. If you don’t want to keep your account, you don’t need to do anything.`;
  return {
    subject: `Your LOOP account will be deleted on ${date}`,
    text: `${hello} ${body}\n\n${i.url}\n\n${outro}\n`,
    html: `<p>${escapeHtml(hello)} ${body}</p><p><a href="${i.url}">Add your CV</a></p><p>${outro}</p>`,
  };
}
