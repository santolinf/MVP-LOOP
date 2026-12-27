import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { completeCvUpload, getGetReviewQueryKey, presignCvUpload, useDeferMyCv } from "@loop/api-client";
import { COPY } from "../../lib/copy";
import { BTN_OUTLINE, BTN_SOLID, Card, Muted } from "../marketing/primitives";
import { Note } from "./form-bits";
import { StepBar } from "./step-bar";
import { isEligible, readEligibility } from "./eligibility-store";
import { useMe } from "../my-loop/use-me";
import { resumePath } from "./resume";
import { CV_ACCEPT, uploadCv, validateCv } from "./upload-cv";

const UPLOAD_FAILED = "We couldn't upload your CV. Try again, or choose Do it later.";

/** Join step 2 (issue #41): add the CV now, or later from an emailed link. Both choices lead on to the next step. */
export function CvStep() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const defer = useDeferMyCv();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { me, isPending } = useMe();

  // The account comes first, after the eligibility questions.
  useEffect(() => {
    if (!isPending && !me) navigate(isEligible(readEligibility()) ? "/join/register" : "/join", { replace: true });
  }, [isPending, me, navigate]);

  async function onward() {
    await qc.invalidateQueries({ queryKey: getGetReviewQueryKey() });
    navigate(await resumePath());
  }

  async function choose(file: File | undefined) {
    if (!file || busy) return;
    const problem = validateCv(file);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const { rejected } = await uploadCv(file, { presign: (input) => presignCvUpload(input), complete: (id) => completeCvUpload(id) });
      if (rejected) return setError(rejected);
      await onward();
    } catch {
      setError(UPLOAD_FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function later() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await defer.mutateAsync();
      await onward();
    } catch {
      setError("We couldn't save that. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-[720px] px-5 py-12">
      <StepBar step={2} />
      <Card className="!border-[#294357] !bg-[#0b2237] !bg-none !p-8">
        <h1 className="mb-4 text-[clamp(30px,4vw,43px)] font-black leading-[1.12] tracking-[-0.04em] text-fg">Add your CV</h1>
        <Muted className="mb-6">Upload a PDF or Word CV (up to 10 MB), or do it later. You’ll need one before you go LIVE.</Muted>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label className={`${BTN_SOLID} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-lime ${busy ? "pointer-events-none opacity-40" : ""}`}>
            Choose from phone or cloud
            <input
              type="file"
              className="sr-only"
              accept={CV_ACCEPT}
              disabled={busy}
              onChange={(e) => {
                void choose(e.target.files?.[0]);
                // Lets the same file be chosen again after an error.
                e.target.value = "";
              }}
            />
          </label>
          <button type="button" className={BTN_OUTLINE} disabled={busy} onClick={() => void later()}>
            Do it later
          </button>
        </div>
        <Muted className="mb-4 text-sm">If you do it later, we’ll email you a link to add it from any device.</Muted>
        {error && (
          <p role="alert" className="mb-2 text-red">
            {error}
          </p>
        )}
        {busy && (
          <p role="status" className="mb-2 text-fg">
            One moment…
          </p>
        )}
        <Note label="How AI is used">
          <p className="mb-1 font-bold uppercase tracking-wide text-lime">How we use AI</p>
          <p className="text-fg">{COPY.aiDisclosure}</p>
        </Note>
      </Card>
    </section>
  );
}
