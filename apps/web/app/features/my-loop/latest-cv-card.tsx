import { useEffect } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMeQueryKey, getGetReviewQueryKey, getListCvChangesQueryKey, useGetExtractionReview, useGetReview, useListCvChanges } from "@loop/api-client";
import { joinPathFor } from "../join/resume";
import { BTN_PRIMARY, PANEL } from "./frame";

const POLL_MS = 3000;

/**
 * What is happening to the newest CV and what to do next (issue #41). Driven by the server, so it is still right after a
 * reload or on another device.
 */
export function LatestCvCard({ uploadId }: { uploadId: string }) {
  const qc = useQueryClient();
  const reading = useGetExtractionReview(uploadId, {
    query: { refetchInterval: (q) => (q.state.data?.status === 200 && q.state.data.data.status === "PENDING" ? POLL_MS : false) },
  });
  const extraction = reading.data?.status === 200 ? reading.data.data : null;
  const finished = !!extraction && extraction.status !== "PENDING";
  const review = useGetReview({
    query: { refetchInterval: (q) => (q.state.data?.status === 200 && q.state.data.data.goLiveRequested && !q.state.data.data.live ? 5000 : false) },
  });
  const body = review.data?.status === 200 ? review.data.data : null;
  const changes = useListCvChanges();
  const pending = changes.data?.status === 200 ? changes.data.data.items.length : 0;
  const live = body?.live ?? false;

  // The suggestions are written just after the reading finishes, so look now and once more shortly after.
  useEffect(() => {
    if (!finished) return;
    const look = () => {
      void qc.invalidateQueries({ queryKey: getListCvChangesQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetReviewQueryKey() });
    };
    look();
    const timer = setTimeout(look, POLL_MS);
    return () => clearTimeout(timer);
  }, [finished, uploadId, qc]);
  useEffect(() => {
    if (live) void qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
  }, [live, qc]);

  if (!extraction) return null;

  const unreadable = extraction.status === "COULD_NOT_READ" && extraction.reason === "UNREADABLE";
  const [title, text] =
    extraction.status === "PENDING"
      ? ["Reading your CV…", "This usually takes 15 to 30 seconds and can take up to a minute. You can leave this page and come back."]
      : unreadable
        ? [
            "We couldn’t read this file",
            body?.cv.state === "ACCEPTED"
              ? "Your earlier CV still counts. Upload a readable PDF or Word file when you can."
              : "It has no text we can read (for example a scanned picture or a protected file). Please upload a different one.",
          ]
        : extraction.status === "COULD_NOT_READ"
          ? ["Your CV is saved", "We couldn’t read it automatically, so please check that your profile details are complete."]
          : pending > 0
            ? ["We’ve read your CV", `We found ${pending} ${pending === 1 ? "suggestion" : "suggestions"} below. Choose which to add; nothing changes until you do.`]
            : ["We’ve read your CV", "There is nothing new to review."];

  return (
    <section aria-label="Your latest CV" className={`${PANEL} grid gap-2`}>
      <div role="status" className="grid gap-1">
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#f0f6fa]">
          {extraction.status === "PENDING" && (
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-lime border-t-transparent" />
          )}
          {title}
        </h2>
        <p className="text-xs text-[#d5e5ec]">{text}</p>
      </div>
      {body && !unreadable && (
        <>
          {body.status === "LIVE" ? (
            <p className="text-xs text-lime">Your profile is LIVE.</p>
          ) : body.goLiveRequested ? (
            <p className="text-xs text-[#d5e5ec]">You’ve asked to go LIVE: we’ll do it as soon as your CV is in, and email you.</p>
          ) : (
            <div>
              <p className="mb-2 text-xs text-orange">Next: your profile is not LIVE yet.</p>
              <Link to={body.nextStep ? joinPathFor({ nextStep: body.nextStep, latestCvUploadId: null }) : "/join/review"} className={`${BTN_PRIMARY} inline-block !text-[#0a1114]`}>
                Finish and go live →
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}
