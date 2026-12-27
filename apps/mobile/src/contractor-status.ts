// Issue #41. The status, the CV state and the next step are the server's decisions; this only words them (rule 13).

export interface StatusFacts {
  status: "CV_NEEDED" | "PROCESSING" | "ACTION_NEEDED" | "LIVE";
  cv: { state: "NONE" | "PROCESSING" | "UNREADABLE" | "ACCEPTED"; problem?: "AI_FAILED" | "UNREADABLE" | null };
  nextStep?: string | null;
  latestCvUploadId?: string | null;
  goLiveRequested: boolean;
}

export type StatusAction = { label: string } & ({ screen: "/cv" } | { webPath: string });

export interface StatusCard {
  label: string | null;
  text: string | null;
  flag: string | null;
  action: StatusAction | null;
}

/** The website page for a step. Registration is finished there: the app has no review and go-live screen. */
export function webPathFor(nextStep: string | null | undefined, latestCvUploadId: string | null | undefined): string {
  switch (nextStep) {
    case "ELIGIBILITY":
      return "/join";
    case "CV":
      return "/join/cv";
    case "PROFILE":
      return latestCvUploadId ? `/join/profile?upload=${encodeURIComponent(latestCvUploadId)}` : "/join/profile";
    case "AVAILABILITY":
      return "/join/availability";
    case "PREFERENCES":
      return "/join/preferences";
    default:
      return "/join/review";
  }
}

/** Null when there is nothing to say: live, with a CV that was read. */
export function statusCard(r: StatusFacts): StatusCard | null {
  const flag =
    r.cv.problem === "AI_FAILED"
      ? "We couldn’t read your latest CV automatically. Your CV is saved: please check the details on your profile are complete."
      : r.cv.problem === "UNREADABLE" && r.cv.state === "ACCEPTED"
        ? "We couldn’t read your latest CV, so your earlier one still counts. Upload a readable PDF or Word file when you can."
        : null;
  if (r.status === "LIVE") return flag ? { label: null, text: null, flag, action: null } : null;

  const waiting = r.goLiveRequested ? " We’ll take you live as soon as your CV is in." : "";
  if (r.status === "CV_NEEDED") {
    return { label: "CV needed", text: `Agencies can’t find you yet. Add your CV to go live.${waiting}`, flag, action: { label: "ADD YOUR CV", screen: "/cv" } };
  }
  if (r.status === "PROCESSING") return { label: "Processing", text: `We’re reading your CV.${waiting}`, flag, action: null };
  if (r.cv.state === "UNREADABLE") {
    return { label: "Action needed", text: `We couldn’t read your CV. Please add a different file.${waiting}`, flag, action: { label: "ADD ANOTHER CV", screen: "/cv" } };
  }
  return {
    label: "Action needed",
    text: `A step is unfinished. You can finish it on the website.${waiting}`,
    flag,
    action: { label: "FINISH AND GO LIVE ↗", webPath: webPathFor(r.nextStep, r.latestCvUploadId) },
  };
}

/** What became of the newest CV. */
export function cvOutcome(
  reading: { status: "PENDING" | "READY" | "COULD_NOT_READ"; reason?: string | null },
  hasAcceptedCv: boolean,
  suggestions: number,
): { title: string; text: string } {
  if (reading.status === "PENDING") {
    return { title: "Reading your CV…", text: "This usually takes 15 to 30 seconds and can take up to a minute. You can leave this screen and come back." };
  }
  if (reading.status === "COULD_NOT_READ" && reading.reason === "UNREADABLE") {
    return {
      title: "We couldn’t read this file",
      text: hasAcceptedCv
        ? "Your earlier CV still counts. Upload a readable PDF or Word file when you can."
        : "It has no text we can read (for example a scanned picture or a protected file). Please upload a different one.",
    };
  }
  if (reading.status === "COULD_NOT_READ") {
    return { title: "Your CV is saved", text: "We couldn’t read it automatically, so please check that your profile details are complete." };
  }
  return {
    title: "We’ve read your CV",
    text:
      suggestions > 0
        ? `We found ${suggestions} ${suggestions === 1 ? "suggestion" : "suggestions"} below. Nothing changes until you choose.`
        : "There is nothing new to review.",
  };
}
