import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMeQueryKey, useGetReview, useListCvChanges } from "@loop/api-client";
import { joinPathFor } from "../join/resume";
import { BTN_PRIMARY, BTN_SMALL } from "./desktop-profile-ui";

/** The server's status for someone not yet live, with the next thing to do (issue #41), and the flag on an unread CV. */
export function CvStatusCard() {
  // Check again while a CV is being read.
  const review = useGetReview({
    query: { refetchOnMount: "always", refetchInterval: (q) => (q.state.data?.status === 200 && q.state.data.data.status === "PROCESSING" ? 5000 : false) },
  });
  const changes = useListCvChanges();
  const suggestions = changes.data?.status === 200 ? changes.data.data.items.length : 0;
  const body = review.data?.status === 200 ? review.data.data : null;
  // Gone LIVE while the page was open: the profile around this card is out of date too.
  const qc = useQueryClient();
  const waiting = useRef(false);
  const live = body?.status === "LIVE";
  if (body && !live) waiting.current = true;
  useEffect(() => {
    if (live && waiting.current) void qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
  }, [live, qc]);
  if (!body) return null;
  const { status, cv, nextStep, latestCvUploadId, goLiveRequested } = body;

  const flag =
    cv.problem === "AI_FAILED"
      ? "We couldn’t read your latest CV automatically. Your CV is saved: please check the details on your profile are complete."
      : cv.problem === "UNREADABLE" && cv.state === "ACCEPTED"
        ? "We couldn’t read your latest CV, so your earlier one still counts. Upload a readable PDF or Word file when you can."
        : null;

  const card =
    status === "LIVE"
      ? null
      : status === "CV_NEEDED"
        ? { label: "CV needed", text: "Agencies can’t find you yet. Add your CV to go live.", to: "/my-loop/cv", action: "Add your CV" }
        : status === "PROCESSING"
          ? {
            label: "Processing",
            text: goLiveRequested && cv.state === "ACCEPTED" ? "We’re taking you live. There’s nothing else for you to do." : "We’re reading your CV.",
            to: null,
            action: null,
          }
          : cv.state === "UNREADABLE"
            ? { label: "Action needed", text: "We couldn’t read your CV. Please add a different file.", to: "/my-loop/cv", action: "Add another CV" }
            : { label: "Action needed", text: "A step is unfinished.", to: nextStep ? joinPathFor({ nextStep, latestCvUploadId }) : "/join/review", action: "Finish and go live" };

  if (!card && !flag && suggestions === 0) return null;
  return (
    <section aria-label="Your status" className="mb-3 rounded-[10px] border border-orange bg-[#2a2415] p-4">
      {card && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px] text-[#f0f6fa]">
            <strong className="text-orange">
              <span aria-hidden="true">⚠ </span>
              {card.label}
            </strong>{" "}
            — {card.text}
            {goLiveRequested && cv.state !== "ACCEPTED" && " We’ll take you live as soon as your CV is in."}
          </p>
          {card.to && (
            <Link to={card.to} className={`${BTN_PRIMARY} ${BTN_SMALL} !text-[#0a1114]`}>
              {card.action}
            </Link>
          )}
        </div>
      )}
      {flag && <p className="text-[13px] text-orange">{flag}</p>}
      {suggestions > 0 && (
        <p className="mt-2 text-[13px] text-[#f0f6fa]">
          Your CV has {suggestions} {suggestions === 1 ? "suggestion" : "suggestions"} for your profile. Reviewing them is optional and doesn’t affect going live.{" "}
          <Link to="/my-loop/cv" className="underline">
            Review them
          </Link>
        </p>
      )}
    </section>
  );
}
