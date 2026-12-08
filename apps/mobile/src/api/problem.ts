/** The readable part of an RFC 9457 problem thrown by the API client. */
export function problemMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const { detail, title } = error as { detail?: unknown; title?: unknown };
    if (typeof detail === "string" && detail) return detail;
    if (typeof title === "string" && title) return title;
  }
  return "We couldn't reach LOOP. Check your connection and try again.";
}
