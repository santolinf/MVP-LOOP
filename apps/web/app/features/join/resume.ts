import { getReview } from "@loop/api-client";

type Review = Extract<Awaited<ReturnType<typeof getReview>>, { status: 200 }>["data"];

/** The page for the step the server says is next. Which step that is, is the server's decision (rule 13). */
export function joinPathFor({ nextStep, latestCvUploadId }: Pick<Review, "nextStep" | "latestCvUploadId">): string {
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
    case "REVIEW":
      return "/join/review";
    default:
      return "/my-loop";
  }
}

/** Where a signed-in contractor carries on. My LOOP when that can't be found out, so nobody is left stuck. */
export async function resumePath(): Promise<string> {
  try {
    const review = await getReview();
    return review.status === 200 ? joinPathFor(review.data) : "/my-loop";
  } catch {
    return "/my-loop";
  }
}
