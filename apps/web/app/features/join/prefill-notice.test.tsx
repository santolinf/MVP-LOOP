import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrefillNotice, type PrefillNoticeProps } from "./prefill-notice";

const html = (props: PrefillNoticeProps) => renderToStaticMarkup(<PrefillNotice {...props} />);

describe("PrefillNotice (Phase 4A.3)", () => {
  it("always renders one polite live region, so every state change is announced", () => {
    for (const state of ["none", "reading", "filled", "kept", "failed", "manual"] as const) {
      const out = html({ state });
      expect(out.match(/role="status"/g)).toHaveLength(1);
      expect(out).toContain('aria-live="polite"');
    }
  });

  it("reading is a lime callout with dark text and never claims the profile is pre-filled", () => {
    const out = html({ state: "reading" });
    expect(out).toContain("Reading your CV");
    expect(out).toContain("bg-lime");
    expect(out).toContain("text-[#0a1114]");
    expect(out).not.toContain("pre-filled</p>");
    expect(out).toContain("15 to 30 seconds");
  });

  it("filled keeps the agreed review wording", () => {
    const out = html({ state: "filled" });
    for (const phrase of [
      "Your profile has been pre-filled",
      "AI profile suggestions",
      "AI can make mistakes. Check every field, correct anything wrong and add what&#x27;s missing.",
      "Nothing is final until you confirm your details.",
    ])
      expect(out).toContain(phrase);
    expect(out).toContain("bg-lime");
  });

  it("failed is visually distinct (orange, not lime) and offers real buttons", () => {
    const out = html({ state: "failed", reason: "TIMED_OUT", retryable: true });
    expect(out).not.toContain("bg-lime border");
    expect(out).toContain("border-orange");
    expect(out).toContain("<button");
    expect(out).toContain("Retry reading my CV");
    expect(out).toContain("Continue manually");
  });

  it("offers no Retry for an unreadable file or when retries are used up", () => {
    expect(html({ state: "failed", reason: "UNREADABLE", retryable: false })).not.toContain("Retry reading my CV");
    const used = html({ state: "failed", reason: "AI_UNAVAILABLE", retryable: false });
    expect(used).not.toContain("Retry reading my CV");
    expect(used).toContain("used all your retries");
  });

  it("each failure reason has its own heading", () => {
    const headings = (["UNREADABLE", "AI_UNAVAILABLE", "TIMED_OUT", "NO_FIELDS"] as const).map((reason) => html({ state: "failed", reason, retryable: true }).match(/uppercase tracking-wide text-orange">([^<]+)/)?.[1]);
    expect(new Set(headings).size).toBe(4);
  });

  it("manual mode confirms the CV is saved and can offer another try", () => {
    const out = html({ state: "manual", retryable: true });
    expect(out).toContain("Your CV is saved");
    expect(out).toContain("Try reading my CV again");
  });

  it("the spinner respects reduced motion", () => {
    expect(html({ state: "reading" })).toContain("motion-reduce:animate-none");
  });
});
