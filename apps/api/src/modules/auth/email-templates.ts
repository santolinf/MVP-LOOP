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
