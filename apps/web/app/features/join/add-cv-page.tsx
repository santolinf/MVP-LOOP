import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { completeCvLinkUpload, getCvLinkStatus, presignCvLinkUpload, type CvLinkStatusDtoState } from "@loop/api-client";
import { BTN_SOLID, Card, Muted, PAGE_H1 } from "../marketing/primitives";
import { CV_ACCEPT, uploadCv, uploadFailureMessage, validateCv } from "./upload-cv";

const POLL_MS = 4000;

const MESSAGES: Record<CvLinkStatusDtoState, { title: string; body: string }> = {
  NEEDED: { title: "Add your CV", body: "Upload a PDF or Word CV (up to 10 MB). Nothing else is needed on this page." },
  UNREADABLE: {
    title: "We couldn't read that file",
    body: "It has no text we can read (for example a scanned picture or a protected file). Please choose a different one.",
  },
  PROCESSING: { title: "We're reading your CV", body: "You can close this page. If you have already asked to go LIVE, we'll email you when you are." },
  DONE: { title: "Your CV is added", body: "Thank you. Sign in to check your profile." },
  EXPIRED: { title: "This link no longer works", body: "Links last 7 days. Sign in to add your CV." },
};

/** Issue #41: the upload screen an emailed link opens, on any device. It shows nothing about the account. */
export function AddCvPage() {
  const [params] = useSearchParams();
  const token = params.get("t") ?? "";
  const [state, setState] = useState<CvLinkStatusDtoState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (!token) return setState("EXPIRED");
    try {
      const res = await getCvLinkStatus({ token });
      if (res.status === 200) setState(res.data.state);
    } catch {
      setError("We couldn't check your link. Please refresh.");
    }
  }

  useEffect(() => {
    void refresh();
  }, [token]);

  useEffect(() => {
    if (state !== "PROCESSING") return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [state, token]);

  async function choose(file: File | undefined) {
    if (!file || busy) return;
    const problem = validateCv(file);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const { rejected } = await uploadCv(file, {
        presign: (input) => presignCvLinkUpload({ ...input, token }),
        complete: (id) => completeCvLinkUpload(id, { token }),
      });
      if (rejected) return setError(rejected);
      await refresh();
    } catch (e) {
      setError(uploadFailureMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const message = state ? MESSAGES[state] : null;
  return (
    <section className="mx-auto max-w-[720px] px-5 py-12">
      <Card className="!border-[#294357] !bg-[#0b2237] !bg-none !p-8">
        <h1 className={PAGE_H1}>{message?.title ?? "Add your CV"}</h1>
        <p role="status" className="mb-6">
          <Muted>{message?.body ?? "Checking your link…"}</Muted>
        </p>
        {(state === "NEEDED" || state === "UNREADABLE") && (
          <label className={`${BTN_SOLID} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-lime ${busy ? "pointer-events-none opacity-40" : ""}`}>
            {busy ? "Uploading your CV…" : "Choose from phone or cloud"}
            <input
              type="file"
              className="sr-only"
              accept={CV_ACCEPT}
              disabled={busy}
              onChange={(e) => {
                void choose(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {(state === "DONE" || state === "EXPIRED") && (
          <Link to="/sign-in" className={BTN_SOLID}>
            Sign in
          </Link>
        )}
        {error && (
          <p role="alert" className="mt-4 text-red">
            {error}
          </p>
        )}
      </Card>
    </section>
  );
}
