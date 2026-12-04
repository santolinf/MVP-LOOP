import type { ReactNode } from "react";

export type PrefillState = "none" | "reading" | "filled" | "unavailable";

function Sparkles() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 shrink-0 fill-lime" focusable="false">
      <path d="M9.5 3 11 8l5 1.5L11 11l-1.5 5L8 11 3 9.5 8 8l1.5-5Zm8 8 .9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 shrink-0 animate-spin motion-reduce:animate-none" focusable="false">
      <circle cx="12" cy="12" r="9" fill="none" stroke="#294357" strokeWidth="3" />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="#c7fb49" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function Callout({ icon, heading, children, live }: { icon: ReactNode; heading: string; children: ReactNode; live: boolean }) {
  return (
    <div
      {...(live ? { role: "status" } : {})}
      className="flex gap-4 rounded-2xl border-2 border-lime bg-[#0f2a1f] p-5 text-sm shadow-[0_0_0_4px_rgba(199,251,73,0.08)]"
    >
      {icon}
      <div className="grid gap-1.5">
        <p className="text-base font-extrabold uppercase tracking-wide text-lime">{heading}</p>
        {children}
      </div>
    </div>
  );
}

/**
 * The CV pre-fill banner for the profile review step. Deliberately prominent (QA report 2026-12-03): the contractor
 * must notice that a CV is being read, and that the suggestions need checking before they confirm.
 * The "reading" state stays on screen until the run succeeds or fails, so it never disappears into a blank wait.
 */
export function PrefillNotice({ state }: { state: PrefillState }) {
  if (state === "reading") {
    return (
      <Callout live icon={<Spinner />} heading="Reading your CV">
        <p>This can take a few minutes. Please keep this page open.</p>
        <p>We&apos;re extracting your job titles, experience and technical skills to prepare your LOOP profile.</p>
        <p className="text-muted">You can start typing in the meantime; we only fill fields you leave empty.</p>
      </Callout>
    );
  }
  if (state === "filled") {
    return (
      <Callout live icon={<Sparkles />} heading="Your profile has been pre-filled">
        <p className="font-bold">AI profile suggestions</p>
        <p>AI can make mistakes. Check every field, correct anything wrong and add what&apos;s missing.</p>
        <p>Nothing is final until you confirm your details.</p>
      </Callout>
    );
  }
  return (
    <div role="note" className="rounded-xl border border-[#294357] p-4 text-sm">
      <strong>{state === "none" ? "Enter your details" : "We couldn't read your CV this time."}</strong>{" "}
      {state === "none"
        ? "Please enter them yourself; you always confirm them."
        : "You can carry on and enter your details yourself, or go back and upload your CV again. You always confirm your details."}
    </div>
  );
}
