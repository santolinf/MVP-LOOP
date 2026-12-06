import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetExtractionReviewQueryKey,
  getGetJoinProfileQueryKey,
  getGetManualProfileQueryKey,
  getGetMeQueryKey,
  retryExtraction,
  useGetExtractionReview,
  useGetJoinProfile,
  useGetManualProfile,
} from "@loop/api-client";
import { BTN_OUTLINE, BTN_SOLID, Card, Muted, PAGE_H1 } from "../marketing/primitives";
import { useMe } from "../my-loop/use-me";
import { readDraft } from "./draft-store";
import { readProfileDraft, writeProfileDraft, type ProfileDraft } from "./join-draft";
import { applyExtraction, touchedFields, type ProfileField } from "./prefill";
import { PrefillNotice, type PrefillState } from "./prefill-notice";
import { ProfileForm, profileProblems, saveProfileDraft } from "./profile-form";
import { StepBar } from "./step-bar";

/** Builds the editable draft from what the server already holds (a contractor who is signed in). */
export function useServerProfileDraft(): { draft: ProfileDraft | null; ready: boolean } {
  const { me } = useMe();
  const manual = useGetManualProfile({ query: { enabled: !!me } });
  const join = useGetJoinProfile({ query: { enabled: !!me } });
  const m = manual.data?.status === 200 ? manual.data.data : null;
  const j = join.data?.status === 200 ? join.data.data : null;
  if (!me || !m || !j) return { draft: null, ready: !me };
  const roles = [...j.preferredRoles, "", "", ""].slice(0, 3) as [string, string, string];
  return {
    ready: true,
    draft: {
      fullName: [me.firstName, me.lastName].filter(Boolean).join(" "),
      title: j.title ?? m.headline ?? "",
      preferredRoles: roles,
      skills: m.skills.join(", "),
      additionalRoles: j.additionalRoles ?? "",
      linkedin: j.linkedinUrl ?? "",
      location: j.location ?? "",
      locationConfirmed: j.locationConfirmed,
      includeHomeCity: j.includeHomeCity ?? true,
    },
  };
}

/**
 * Join step 2 (V33 "Profile review"). Before an account exists the answers are held in the browser and sent when the
 * account is created; a contractor who is already signed in has them saved straight away.
 * The CV step passes its upload id in `?upload=`; the AI suggestions for it fill only the fields still empty (A5).
 */
/**
 * The server ends every run within about two minutes (it reports a stuck run as timed out), so this is only a safety
 * net for a lost connection: past it the screen stops waiting and offers Retry and Continue manually.
 */
const CLIENT_WAIT_MS = 150_000;
const POLL_MS = 3000;

export function ProfileStep() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { me, isPending } = useMe();
  const server = useServerProfileDraft();
  const [value, setValue] = useState<ProfileDraft>(() => readProfileDraft());
  const [loaded, setLoaded] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const uploadId = useSearchParams()[0].get("upload");
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [waitExpired, setWaitExpired] = useState(false);
  const [applied, setApplied] = useState<boolean | null>(null);
  // "Continue manually" stops waiting for good: any answer that arrives later is ignored, never applied over the form.
  const [manual, setManual] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);
  // Fields the contractor has typed into, edited or cleared. The AI never fills these, even if they are empty.
  const touched = useRef(new Set<ProfileField>());
  const token = readDraft()?.draftToken;
  const review = useGetExtractionReview(uploadId ?? "", {
    query: {
      enabled: !!uploadId,
      retry: false,
      refetchInterval: (q) => (q.state.data?.status === 200 && q.state.data.data.status === "PENDING" && !manual && !waitExpired ? POLL_MS : false),
    },
    request: token ? { headers: { "x-draft-token": token } } : undefined,
  });
  const extraction = review.data?.status === 200 ? review.data.data : null;

  useEffect(() => {
    if (!uploadId) return;
    setWaitExpired(false);
    const timer = setTimeout(() => setWaitExpired(true), Math.max(0, CLIENT_WAIT_MS - (Date.now() - startedAt)));
    return () => clearTimeout(timer);
  }, [uploadId, startedAt]);

  // A signed-in contractor edits what is stored, not an old browser draft. Applied once.
  useEffect(() => {
    if (loaded || !server.draft) return;
    setLoaded(true);
    setValue(server.draft);
  }, [server.draft, loaded]);

  // Pre-populate once, after the stored profile (if any) has loaded, so suggestions never replace stored or typed answers.
  const serverSettled = !isPending && (!me || loaded);
  useEffect(() => {
    if (applied !== null || manual || retrying || !serverSettled || extraction?.status !== "READY") return;
    const before = value;
    const next = applyExtraction(before, extraction.fields, touched.current);
    setValue((current) => (current === before ? next : applyExtraction(current, extraction.fields, touched.current)));
    setApplied(next !== before);
  }, [applied, manual, retrying, serverSettled, extraction, value]);

  /** Every edit the contractor makes is recorded, so a response that arrives later cannot refill a field they cleared. */
  function edit(next: ProfileDraft) {
    for (const field of touchedFields(value, next)) touched.current.add(field);
    setValue(next);
  }

  /** Reads the already-stored CV again. Nothing is uploaded, and nothing the contractor has typed is changed. */
  async function retry() {
    if (!uploadId || retrying) return;
    setRetrying(true);
    setRetryFailed(false);
    try {
      const res = await retryExtraction(uploadId, token ? { headers: { "x-draft-token": token } } : undefined);
      if ((res.status as number) !== 200) throw new Error("retry not started");
      qc.setQueryData(getGetExtractionReviewQueryKey(uploadId), res);
      setManual(false);
      setApplied(null);
      setStartedAt(Date.now());
    } catch {
      setRetryFailed(true);
    } finally {
      setRetrying(false);
    }
  }

  const pendingTooLong = extraction?.status === "PENDING" && waitExpired;
  const failed = review.isError || extraction?.status === "COULD_NOT_READ" || pendingTooLong || (!!review.data && !extraction);
  const prefill: PrefillState = !uploadId
    ? "none"
    : manual
      ? "manual"
      : applied
        ? "filled"
        : failed
          ? "failed"
          : applied === false
            ? "kept"
            : "reading";
  const failure = extraction?.status === "COULD_NOT_READ" ? extraction : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = profileProblems(value);
    setProblems(found);
    if (found.length > 0) return;
    setError(null);
    writeProfileDraft(value);
    if (!me) {
      navigate("/join/register");
      return;
    }
    setBusy(true);
    try {
      await saveProfileDraft(value);
      await Promise.all([
        qc.invalidateQueries({ queryKey: getGetMeQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetManualProfileQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetJoinProfileQueryKey() }),
      ]);
      navigate("/join/availability");
    } catch {
      setError("We couldn't save your profile. Please check the details and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-[720px] px-5 py-12">
      <StepBar step={2} />
      <Card className="!border-[#294357] !bg-[#0b2237] !bg-none !p-8">
        <h1 className={PAGE_H1}>Review your CV profile</h1>
        <Muted className="mb-6">
          AI will pre-populate what it can from your CV — including your name, previous job titles, relevant skills and other supported details. Review,
          correct, confirm and add anything missing.
        </Muted>
        <div className="mb-6">
          <PrefillNotice
            state={prefill}
            reason={failure?.reason ?? (pendingTooLong ? "TIMED_OUT" : "AI_UNAVAILABLE")}
            retryable={failure ? (failure.retryable ?? false) : pendingTooLong}
            busy={retrying}
            retryFailed={retryFailed}
            onRetry={retry}
            onContinue={() => setManual(true)}
          />
        </div>
        {isPending ? (
          <Muted>Loading…</Muted>
        ) : (
          <form onSubmit={submit} noValidate className="grid gap-5">
            <ProfileForm value={value} onChange={edit} signedIn={!!me} />
            {problems.length > 0 && (
              <ul role="alert" className="grid gap-1 text-orange">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            {error && (
              <p role="alert" className="text-red">
                {error}
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              <Link to="/join/cv" className={BTN_OUTLINE}>
                ← Back
              </Link>
              <button type="submit" className={BTN_SOLID} disabled={busy}>
                Continue →
              </button>
            </div>
          </form>
        )}
      </Card>
    </section>
  );
}
