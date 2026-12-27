import type { ReactNode } from "react";

export type PrefillState = "none" | "reading" | "filled" | "kept" | "failed" | "manual";
export type PrefillFailure = "UNREADABLE" | "AI_UNAVAILABLE" | "TIMED_OUT" | "NO_FIELDS";

export interface PrefillNoticeProps {
  state: PrefillState;
  /** Why reading failed (state "failed"). */
  reason?: PrefillFailure;
  /** Retry can help: the stored CV is read again, nothing is uploaded. */
  retryable?: boolean;
  /** A retry request is in flight. */
  busy?: boolean;
  /** The last Retry press could not be started. */
  retryFailed?: boolean;
  onRetry?: () => void;
  onContinue?: () => void;
}

// Dark text on LOOP lime (#c7fb49) is about 15:1, far above the 4.5:1 needed for body text.
const ON_LIME = "text-[#0a1114]";
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime";

function Sparkles() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8 shrink-0 fill-[#0a1114]" focusable="false">
      <path d="M9.5 3 11 8l5 1.5L11 11l-1.5 5L8 11 3 9.5 8 8l1.5-5Zm8 8 .9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8 shrink-0 animate-spin motion-reduce:animate-none" focusable="false">
      <circle cx="12" cy="12" r="9" fill="none" stroke="#0a1114" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="#0a1114" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function Warning() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8 shrink-0 fill-orange" focusable="false">
      <path d="M12 2 1 21h22L12 2Zm1 14h-2v-5h2v5Zm0 3h-2v-2h2v2Z" />
    </svg>
  );
}

function LimeCallout({ icon, heading, children }: { icon: ReactNode; heading: string; children: ReactNode }) {
  return (
    <div className={`flex gap-4 rounded-2xl border-2 border-lime bg-lime p-5 text-sm shadow-[0_0_0_4px_rgba(199,251,73,0.18)] sm:p-6 ${ON_LIME}`}>
      {icon}
      <div className="grid gap-1.5">
        <p className="text-base font-extrabold uppercase tracking-wide">{heading}</p>
        {children}
      </div>
    </div>
  );
}

const BTN_PRIMARY = `inline-flex min-h-[44px] items-center justify-center rounded-full bg-lime px-5 py-2.5 font-extrabold text-[#0a1114] disabled:opacity-50 ${FOCUS}`;
const BTN_OUTLINE = `inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#658299] px-5 py-2.5 font-extrabold text-fg ${FOCUS}`;

const FAILURE: Record<PrefillFailure, { heading: string; body: string }> = {
  UNREADABLE: {
    heading: "We couldn't read your CV",
    body: "The file has no text we can read (for example a scanned image or a protected file). Enter your details yourself, or go back and upload a different CV. You'll need one we can read before you go LIVE.",
  },
  TIMED_OUT: { heading: "Reading your CV took too long", body: "Your CV is saved. You can try again, or enter your details yourself." },
  AI_UNAVAILABLE: { heading: "We couldn't read your CV just now", body: "Your CV is saved. You can try again, or enter your details yourself." },
  NO_FIELDS: { heading: "We couldn't find details to pre-fill", body: "Your CV is saved. You can try again, or enter your details yourself." },
};

/** What a screen reader hears when the state changes (the region is always present, so changes are announced). */
function announcement(state: PrefillState, reason: PrefillFailure | undefined, retryFailed: boolean | undefined): string {
  switch (state) {
    case "reading":
      return "Reading your CV. This usually takes up to a minute. You can start typing; only empty fields are filled.";
    case "filled":
      return "Your profile has been pre-filled. AI can make mistakes. Check every field before you continue.";
    case "kept":
      return "We read your CV but kept what you had already entered. Check every field before you continue.";
    case "manual":
      return "You are entering your details yourself. Your CV is saved. Check every field before you continue.";
    case "failed":
      return `${FAILURE[reason ?? "AI_UNAVAILABLE"].heading}. ${retryFailed ? "We could not start another attempt. " : ""}You can retry, or enter your details yourself.`;
    default:
      return "";
  }
}

/**
 * The CV pre-fill banner for the profile review step. Reading and filled are prominent lime callouts (QA report
 * 2026-12-03, 2026-12-05); a failure is a different colour and shape with real buttons, so the states are never confused.
 * One live region stays mounted and only its text changes, which is what makes screen readers announce each transition.
 * "Reading" is shown only while the run is genuinely pending, never once it has ended.
 */
export function PrefillNotice({ state, reason, retryable, busy, retryFailed, onRetry, onContinue }: PrefillNoticeProps) {
  const failure = FAILURE[reason ?? "AI_UNAVAILABLE"];
  return (
    <div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement(state, reason, retryFailed)}
      </div>

      {state === "reading" && (
        <LimeCallout icon={<Spinner />} heading="Reading your CV">
          <p>This usually takes 15 to 30 seconds and can take up to a minute. Please keep this page open.</p>
          <p>We&apos;re extracting your job titles, experience and technical skills to prepare your LOOP profile.</p>
          <p>You can start typing in the meantime; we only fill fields you leave empty.</p>
        </LimeCallout>
      )}

      {state === "filled" && (
        <LimeCallout icon={<Sparkles />} heading="Your profile has been pre-filled">
          <p className="font-extrabold">AI profile suggestions</p>
          <p>AI can make mistakes. Check every field, correct anything wrong and add what&apos;s missing.</p>
          <p>Nothing is final until you confirm your details.</p>
        </LimeCallout>
      )}

      {state === "kept" && (
        <div className="rounded-xl border border-[#294357] p-4 text-sm">
          <strong>We read your CV and kept what you had already entered.</strong> Check every field and confirm your details.
        </div>
      )}

      {state === "failed" && (
        <div className="flex gap-4 rounded-2xl border-2 border-orange bg-[#0b2237] p-5 text-sm text-fg sm:p-6">
          <Warning />
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <p className="text-base font-extrabold uppercase tracking-wide text-orange">{failure.heading}</p>
              <p>{failure.body}</p>
              {reason !== "UNREADABLE" && retryable === false && <p>You&apos;ve used all your retries for this CV, so please enter your details yourself.</p>}
              {retryFailed && <p className="text-orange">We couldn&apos;t start another attempt. Please try again, or enter your details yourself.</p>}
              <p className="text-muted">You always check and confirm your details before going live.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              {retryable && (
                <button type="button" className={BTN_PRIMARY} onClick={onRetry} disabled={busy}>
                  {busy ? "Starting…" : "Retry reading my CV"}
                </button>
              )}
              <button type="button" className={BTN_OUTLINE} onClick={onContinue}>
                Continue manually
              </button>
            </div>
          </div>
        </div>
      )}

      {state === "manual" && (
        <div className="grid gap-2 rounded-xl border border-[#294357] p-4 text-sm">
          <p>
            <strong>You&apos;re entering your details yourself.</strong> Your CV is saved. Check every field and confirm your details.
          </p>
          {retryable && (
            <div>
              <button type="button" className={BTN_OUTLINE} onClick={onRetry} disabled={busy}>
                {busy ? "Starting…" : "Try reading my CV again"}
              </button>
            </div>
          )}
        </div>
      )}

      {state === "none" && (
        <div className="rounded-xl border border-[#294357] p-4 text-sm">
          <strong>Enter your details.</strong> Please enter them yourself; you always confirm them.
        </div>
      )}
    </div>
  );
}
