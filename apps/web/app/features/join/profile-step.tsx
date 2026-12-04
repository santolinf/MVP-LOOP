import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetJoinProfileQueryKey,
  getGetManualProfileQueryKey,
  getGetMeQueryKey,
  useGetExtractionReview,
  useGetJoinProfile,
  useGetManualProfile,
} from "@loop/api-client";
import { BTN_OUTLINE, BTN_SOLID, Card, Muted, PAGE_H1 } from "../marketing/primitives";
import { useMe } from "../my-loop/use-me";
import { Note } from "./form-bits";
import { readDraft } from "./draft-store";
import { readProfileDraft, writeProfileDraft, type ProfileDraft } from "./join-draft";
import { applyExtraction } from "./prefill";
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
const PREFILL_WAIT_MS = 5 * 60_000;
const POLL_MS = 3000;

type PrefillState = "none" | "reading" | "filled" | "unavailable";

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
  const [startedAt] = useState(() => Date.now());
  const [applied, setApplied] = useState<boolean | null>(null);
  const token = readDraft()?.draftToken;
  const review = useGetExtractionReview(uploadId ?? "", {
    query: {
      enabled: !!uploadId,
      retry: false,
      refetchInterval: (q) => (q.state.data?.status === 200 && q.state.data.data.status === "PENDING" && Date.now() - startedAt < PREFILL_WAIT_MS ? POLL_MS : false),
    },
    request: token ? { headers: { "x-draft-token": token } } : undefined,
  });
  const extraction = review.data?.status === 200 ? review.data.data : null;

  // A signed-in contractor edits what is stored, not an old browser draft. Applied once.
  useEffect(() => {
    if (loaded || !server.draft) return;
    setLoaded(true);
    setValue(server.draft);
  }, [server.draft, loaded]);

  // Pre-populate once, after the stored profile (if any) has loaded, so suggestions never replace stored or typed answers.
  const serverSettled = !isPending && (!me || loaded);
  useEffect(() => {
    if (applied !== null || !serverSettled || extraction?.status !== "READY") return;
    const before = value;
    const next = applyExtraction(before, extraction.fields);
    setValue((current) => (current === before ? next : applyExtraction(current, extraction.fields)));
    setApplied(next !== before);
  }, [applied, serverSettled, extraction, value]);

  const timedOut = extraction?.status === "PENDING" && Date.now() - startedAt >= PREFILL_WAIT_MS;
  const prefill: PrefillState = !uploadId
    ? "none"
    : applied
      ? "filled"
      : review.isError || extraction?.status === "COULD_NOT_READ" || applied === false || timedOut || (review.data && !extraction)
        ? "unavailable"
        : "reading";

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
          <Note>
            {prefill === "reading" && (
              <span role="status">
                <strong>Reading your CV…</strong> This can take a few minutes. You can start typing; we only fill fields you leave empty.
              </span>
            )}
            {prefill === "filled" && (
              <span role="status">
                <strong>We&apos;ve pre-filled what we found in your CV.</strong> Check every field, correct anything wrong and add what&apos;s missing. You
                always confirm your details.
              </span>
            )}
            {(prefill === "unavailable" || prefill === "none") && (
              <span>
                <strong>We couldn&apos;t pre-fill your details from your CV.</strong> Please enter them yourself; you always confirm them.
              </span>
            )}
          </Note>
        </div>
        {isPending ? (
          <Muted>Loading…</Muted>
        ) : (
          <form onSubmit={submit} noValidate className="grid gap-5">
            <ProfileForm value={value} onChange={setValue} signedIn={!!me} />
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
