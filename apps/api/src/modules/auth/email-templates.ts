export interface OtpEmailInput {
  kind: "REGISTER" | "SIGN_IN" | "DELETE_ACCOUNT";
  code: string;
  ttlMinutes: number;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** Registration and sign-in code emails (CH-03). Plain, no links: the code is typed back into LOOP. */
export function renderOtpEmail({ kind, code, ttlMinutes }: OtpEmailInput): RenderedEmail {
  const intro =
    kind === "REGISTER"
      ? "Welcome to LOOP. Use this code to finish creating your contractor account:"
      : kind === "DELETE_ACCOUNT"
        ? "Use this code to confirm deleting your LOOP account. Deleting is permanent and can't be undone:"
        : "Use this code to sign in to LOOP:";
  const outro = `The code expires in ${ttlMinutes} minutes and can be used once. If you did not ask for it, you can ignore this email.`;
  return {
    subject: kind === "REGISTER" ? `Your LOOP registration code: ${code}` : kind === "DELETE_ACCOUNT" ? `Your LOOP account deletion code: ${code}` : `Your LOOP sign-in code: ${code}`,
    text: `${intro}\n\n${code}\n\n${outro}\n`,
    html: `<p>${intro}</p><p style="font-size:24px;letter-spacing:4px"><strong>${code}</strong></p><p>${outro}</p>`,
  };
}

/** The one email an unverified address gets (issue #41). Names nobody: the address is not yet known to be theirs. */
export function renderFinishSignupEmail({ joinUrl, retentionDays }: { joinUrl: string; retentionDays: number }): RenderedEmail {
  const intro = "You started joining LOOP but haven't finished. Carry on here, on any device, with this email address:";
  const outro = `This is the only reminder. If it wasn't you, ignore this email: we delete unfinished registrations after ${retentionDays} days.`;
  return {
    subject: "Finish signing up to LOOP",
    text: `${intro}\n\n${joinUrl}\n\n${outro}\n`,
    html: `<p>${intro}</p><p><a href="${joinUrl}">Finish signing up</a></p><p>${outro}</p>`,
  };
}

const escapeName = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A greeting and one link, for the CV emails of issue #41. */
function renderLinkEmail(subject: string, firstName: string | null, body: string, linkText: string, url: string, outro: string): RenderedEmail {
  const hello = firstName ? `Hi ${firstName},` : "Hi,";
  const helloHtml = firstName ? `Hi ${escapeName(firstName)},` : "Hi,";
  return {
    subject,
    text: `${hello}\n\n${body}\n\n${url}\n\n${outro}\n`,
    html: `<p>${helloHtml}</p><p>${body}</p><p><a href="${url}">${linkText}</a></p><p>${outro}</p>`,
  };
}

export const renderCvLinkEmail = ({ firstName, url, days }: { firstName: string | null; url: string; days: number }): RenderedEmail =>
  renderLinkEmail(
    "Your link to add your CV",
    firstName,
    "Your LOOP account is saved. When you have your CV to hand, add it here on any device:",
    "Add your CV",
    url,
    `The link works for ${days} days. It can only be used to add your CV.`,
  );

export const renderNowLiveEmail = ({ firstName, url }: { firstName: string | null; url: string }): RenderedEmail =>
  renderLinkEmail("You're now LIVE on LOOP", firstName, "We've got your CV, so your LOOP profile is now LIVE.", "Open My LOOP", url, "You can update your details at any time.");
