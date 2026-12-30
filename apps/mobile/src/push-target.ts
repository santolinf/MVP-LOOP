import { isReturnTargetId, type ReturnTargetId } from "@loop/domain";

/**
 * The allow-listed target an alert carries. The server sends it straight through Apple as a top-level key, which the
 * notifications library exposes on the trigger's raw payload rather than in `content.data`.
 */
export function pushTarget(request: { content: { data?: unknown }; trigger?: unknown }): ReturnTargetId | null {
  const raw = (request.trigger as { payload?: { target?: unknown } } | null | undefined)?.payload?.target;
  const data = (request.content.data as { target?: unknown } | null | undefined)?.target;
  const target = raw ?? data;
  return typeof target === "string" && isReturnTargetId(target) ? target : null;
}
