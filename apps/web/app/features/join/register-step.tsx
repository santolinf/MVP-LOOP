import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetMeQueryKey,
  lookupIntroducer,
  setIntroducer,
  useCheckReferralCode,
  useRequestOtp,
  useVerifyOtp,
} from "@loop/api-client";
import { CONSENT_WORDING } from "@loop/domain";
import { BTN_OUTLINE, BTN_SOLID, Card, Muted, PAGE_H1 } from "../marketing/primitives";
import { useMe } from "../my-loop/use-me";
import { clearReferralCode, readReferralCode } from "../referrals/referral-capture";
import { ConfirmBox, Note, OptionGroup, Radio, TextField } from "./form-bits";
import { isEligible, readEligibility } from "./eligibility-store";
import { clearAccountDraft, readAccountDraft, writeAccountDraft, type AccountDraft } from "./join-draft";
import { splitFullName } from "./profile-form";
import { resumePath } from "./resume";
import { StepBar } from "./step-bar";

/** Opens in a new tab, so reading a document never loses what has been typed. */
function LegalLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} target="_blank" rel="noopener" className="font-semibold text-lime underline">
      {children}
    </Link>
  );
}

/** Mirrors the server's normaliseUkMobile so a bad number is caught before a code is sent. The server decides. */
function isUkMobile(input: string): boolean {
  let n = input.replace(/[\s\-().]/g, "");
  if (n.startsWith("00")) n = `+${n.slice(2)}`;
  if (n.startsWith("07")) n = `+44${n.slice(1)}`;
  if (n.startsWith("+440")) n = `+44${n.slice(4)}`;
  return /^\+447[1-57-9]\d{8}$/.test(n);
}

/** Client-side pause between code requests; the server's own rate limit still decides. */
const RESEND_SECONDS = 60;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Best effort: the registrant typed the introducer, so a failure is reported on the next step rather than blocking sign-up. */
async function attachIntroducer(text: string): Promise<boolean> {
  try {
    const value = text.trim();
    if (EMAIL.test(value)) {
      const found = await lookupIntroducer({ email: value });
      if (found.status !== 200 || !found.data.found || !found.data.code) return false;
      const set = await setIntroducer({ code: found.data.code, source: "VERBAL" });
      return set.status === 200 && set.data.attributed;
    }
    const set = await setIntroducer({ code: value, source: "CODE" });
    return set.status === 200 && set.data.attributed;
  } catch {
    return false;
  }
}

function describeExpiry(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return seconds >= 60 ? `${minutes} minute${minutes === 1 ? "" : "s"}` : `${seconds} seconds`;
}

/**
 * Join step 1 (issue #41): name, email, mobile, introducer, terms and optional offers, then a one-time code. What is typed
 * is saved with the code request, so it can be finished later on any device. No passwords.
 */
export function RegisterStep() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [form, setForm] = useState<AccountDraft>(() => readAccountDraft());
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestOtp = useRequestOtp();
  const verifyOtp = useVerifyOtp();
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  // Set once the account exists but the introducer could not be matched: the contractor can correct it or skip, never lose it silently.
  const [introFailed, setIntroFailed] = useState(false);
  const [introBusy, setIntroBusy] = useState(false);
  const set = <K extends keyof AccountDraft>(k: K, v: AccountDraft[K]) => setForm((f) => ({ ...f, [k]: v }));
  const sentTo = form.sentTo;
  const setSentTo = (v: string) => set("sentTo", v);
  const { me } = useMe();
  // Set while this page creates the account, so the "already signed in" redirect doesn't jump in ahead of it.
  const submitting = useRef(false);
  // The invite link's owner is shown, so the registrant can confirm, correct or decline the introduction (B5).
  const linkCode = form.linkCode;
  const check = useCheckReferralCode(linkCode ?? "", { query: { enabled: linkCode !== null } });
  const invite = check.data?.status === 200 ? check.data.data : null;
  const inviter = invite?.valid ? (invite.referrerFirstName ?? "A LOOP member") : null;
  const declinedLink = form.introduced === "no" || (form.introduced === "yes" && form.introducer.trim() !== "");
  const mobileOk = isUkMobile(form.mobile);
  const emailOk = EMAIL.test(form.email.trim());
  const name = splitFullName(form.fullName);

  useEffect(() => writeAccountDraft(form), [form]);
  useEffect(() => {
    const code = readReferralCode();
    if (code) set("linkCode", code);
  }, []);
  useEffect(() => {
    if (inviter) setForm((f) => (f.introduced === null ? { ...f, introduced: "yes" } : f));
  }, [inviter]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  // The eligibility questions come first.
  useEffect(() => {
    if (!me && !submitting.current && !isEligible(readEligibility())) navigate("/join", { replace: true });
  }, [me, navigate]);
  // Someone who already has an account carries on where they left off.
  useEffect(() => {
    if (me && !submitting.current) void resumePath().then((path) => navigate(path, { replace: true }));
  }, [me, navigate]);

  async function retryIntroducer() {
    if (introBusy) return;
    setIntroBusy(true);
    setError(null);
    const ok = await attachIntroducer(form.introducer);
    setIntroBusy(false);
    if (!ok) return setError("We still couldn't match them. Check the email address or introduction code, or skip this for now.");
    clearAccountDraft();
    navigate("/join/cv");
  }

  /** What the account is made from, or the message saying what is still missing. */
  function registration() {
    if (!name) return "Enter your first and last name.";
    if (!emailOk) return "Enter a valid email address.";
    if (!mobileOk) return "Enter a UK mobile number, for example 07700 900123.";
    if (form.introduced === null) return "Tell us whether someone introduced you to LOOP.";
    if (form.introduced === "yes" && !form.introducer.trim() && !inviter) return "Please enter who introduced you, or select No.";
    if (!form.terms) return "Please accept the Terms and Conditions to continue.";
    return {
      firstName: name.firstName,
      lastName: name.lastName,
      mobile: form.mobile.trim(),
      termsAccepted: true as const,
      marketingOptIn: form.offers,
      eligibilityDeclared: true as const,
      declinedLinkIntroduction: linkCode !== null && declinedLink,
    };
  }

  async function sendCode() {
    if (busy) return;
    setError(null);
    const details = registration();
    if (typeof details === "string") return setError(details);
    const email = form.email.trim().toLowerCase();
    if (cooldown > 0) return setStatus(`You can ask for another code in ${cooldown}s. The code we emailed is still valid until it expires.`);
    setBusy(true);
    // Otherwise a later sign-in on this browser would still credit the link.
    if (details.declinedLinkIntroduction) clearReferralCode();
    try {
      const res = await requestOtp.mutateAsync({
        data: { email: form.email.trim(), purpose: "REGISTER", clientType: "WEB", registration: details, referralCode: declinedLink ? undefined : (linkCode ?? undefined) },
      });
      setSentTo(email);
      setCode("");
      setCooldown(RESEND_SECONDS);
      // The resend cooldown is only how soon another code can be requested; the code itself stays valid for the (longer) expiry window.
      const expiry = res.status === 200 ? describeExpiry(res.data.expiresInSeconds) : null;
      setStatus(
        `We've emailed ${sentTo === email ? "a new" : "a"} code to ${form.email.trim()}. ${
          expiry ? `It is valid for ${expiry}, and you can ask for another in ${RESEND_SECONDS} seconds.` : "It expires shortly, so enter it now."
        }`,
      );
    } catch (e) {
      const s = typeof e === "object" && e !== null ? (e as { status?: number }).status : undefined;
      if (s === 429) {
        setCooldown(RESEND_SECONDS);
        // An unused code still works, so accept one: without `sentTo` the form would refuse it.
        setSentTo(email);
      }
      setError(
        s === 429
          ? "We haven't sent a new code, because one was asked for very recently. If you have one you haven't used, enter it below. Otherwise wait a minute and resend."
          : "We couldn't send your code. Please check your email address and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const details = registration();
    if (typeof details === "string") return setError(details);
    if (!sentTo) return setError("Send yourself a code first, then enter it below.");
    if (!/^\d{4,10}$/.test(code)) return setError("Enter the code we emailed you.");
    setBusy(true);
    submitting.current = true;
    let registered: boolean;
    try {
      const result = await verifyOtp.mutateAsync({
        data: {
          email: form.email.trim(),
          code,
          clientType: "WEB",
          purpose: "REGISTER",
          registration: details,
          referralCode: declinedLink ? undefined : (linkCode ?? undefined),
        },
      });
      registered = result.status !== 200 || result.data.registered !== false;
    } catch (err) {
      submitting.current = false;
      const s = typeof err === "object" && err !== null ? (err as { status?: number }).status : undefined;
      setError(
        s === 409
          ? "We couldn't create an account with those details. They may already be registered, so try signing in instead."
          : s === 400
            ? "Please check your details, especially that your mobile is a valid UK number, then try again."
            : s === 429
              ? "Too many attempts. Please wait a few minutes and try again."
              : "That code didn't work. Check it and try again, or request a new one.",
      );
      setBusy(false);
      return;
    }
    // Before the session is seen, so the page-wide attribution has nothing left to send.
    if (details.declinedLinkIntroduction) clearReferralCode();
    await qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
    // The email already had an account: nothing typed here is applied to it.
    if (!registered) {
      clearAccountDraft();
      navigate(await resumePath());
      return;
    }
    if (form.introduced === "yes" && form.introducer.trim() && !(await attachIntroducer(form.introducer))) {
      // Stay here with the answer preserved; do not jump ahead and strand the attribution.
      setBusy(false);
      setIntroFailed(true);
      return;
    }
    clearAccountDraft();
    navigate("/join/cv");
  }

  if (introFailed)
    return (
      <section className="mx-auto max-w-[720px] px-5 py-12">
        <StepBar step={1} />
        <Card className="!border-[#294357] !bg-[#0b2237] !bg-none !p-8">
          <h1 className={PAGE_H1}>Your account is created</h1>
          <p role="alert" className="mb-4 text-orange">
            We couldn't match the person who introduced you. Check their email address or introduction code and try again, or skip this for now.
          </p>
          <TextField label="Who introduced you?" value={form.introducer} placeholder="Their email address or introduction code" maxLength={254} onChange={(v) => set("introducer", v)} />
          {error && (
            <p role="alert" className="mt-3 text-red">
              {error}
            </p>
          )}
          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              type="button"
              className={BTN_OUTLINE}
              onClick={() => {
                clearAccountDraft();
                navigate("/join/cv");
              }}
            >
              Skip for now
            </button>
            <button type="button" className={BTN_SOLID} disabled={introBusy} onClick={retryIntroducer}>
              Try again
            </button>
          </div>
        </Card>
      </section>
    );

  return (
    <section className="mx-auto max-w-[720px] px-5 py-12">
      <StepBar step={1} />
      <Card className="!border-[#294357] !bg-[#0b2237] !bg-none !p-8">
        <h1 className={PAGE_H1}>Create your account</h1>
        <Muted className="mb-6">No passwords. Enter your email and verify with a one-time code.</Muted>
        <form onSubmit={submit} noValidate className="grid gap-5">
          <TextField label="Full name" required value={form.fullName} autoComplete="name" maxLength={161} onChange={(v) => set("fullName", v)} />
          <TextField label="Email address" type="email" required value={form.email} placeholder="name@example.com" autoComplete="email" maxLength={254} onChange={(v) => set("email", v)} />
          <TextField label="Mobile number" type="tel" required value={form.mobile} placeholder="e.g. 07700 900000" autoComplete="tel" maxLength={20} onChange={(v) => set("mobile", v)} />
          {inviter && (
            <p className="rounded-xl border border-[#294357] p-4 text-fg">
              You were invited by <strong>{inviter}</strong>. Choose No if they didn’t introduce you.
            </p>
          )}
          <OptionGroup legend="Did someone introduce you to LOOP?">
            <Radio name="introduced" label="Yes" checked={form.introduced === "yes"} onChange={() => set("introduced", "yes")} />
            <Radio name="introduced" label="No" checked={form.introduced === "no"} onChange={() => set("introduced", "no")} />
          </OptionGroup>
          {form.introduced === "yes" && (
            <div className="grid gap-2">
              <Muted className="text-sm">
                {inviter
                  ? `Leave this blank to credit ${inviter}. If someone else introduced you, enter their email address or introduction code.`
                  : "Verbal recommendations count. Enter their email address or introduction code; private contact details are not shown."}{" "}
                Only one confirmed introducer receives credit.
              </Muted>
              <TextField label="Who introduced you?" value={form.introducer} placeholder="Their email address or introduction code" maxLength={254} onChange={(v) => set("introducer", v)} />
            </div>
          )}
          <ConfirmBox checked={form.terms} onChange={(v) => set("terms", v)}>
            I agree to the LOOP <LegalLink to="/terms">Contractor Terms &amp; Conditions</LegalLink> and acknowledge that I have read the LOOP{" "}
            <LegalLink to="/privacy">Contractor Privacy Notice</LegalLink>. *
          </ConfirmBox>
          <ConfirmBox checked={form.offers} onChange={(v) => set("offers", v)}>
            {CONSENT_WORDING.LOOP_MARKETING.text} (Optional)
          </ConfirmBox>
          <Muted className="text-sm">
            You can change your marketing preference at any time. Essential account and availability messages are separate.
          </Muted>
          <Note label="Email verification">
            <strong>Email verification</strong>
            <p className="mb-3 mt-1 text-muted">We'll email you a one-time code to confirm it's you.</p>
            <button type="button" className={BTN_OUTLINE} disabled={busy} onClick={sendCode}>
              {sentTo ? (cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code") : "Email me a code"}
            </button>
            {status && (
              <p role="status" className="mt-3 text-fg">
                {status}
              </p>
            )}
            <div className="mt-3">
              <TextField label="One-time code" required value={code} placeholder="6-digit code" maxLength={10} autoComplete="one-time-code" onChange={(v) => setCode(v.trim())} />
            </div>
          </Note>
          <Muted className="text-sm">
            Already a member?{" "}
            <Link to="/sign-in" className="font-semibold text-lime">
              Sign in
            </Link>
          </Muted>
          {error && (
            <p role="alert" className="text-red">
              {error}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <Link to="/join" className={BTN_OUTLINE}>
              ← Back
            </Link>
            <button type="submit" className={BTN_SOLID} disabled={busy}>
              Continue →
            </button>
          </div>
        </form>
      </Card>
    </section>
  );
}
