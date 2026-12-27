import { useQueryClient } from "@tanstack/react-query";
import { getGetVisitCountingQueryKey, useGetVisitCounting, useSetVisitCounting } from "@loop/api-client";
import { BTN_OUTLINE, Muted } from "../marketing/primitives";

/** The off switch for the registration statistics cookie: a simple, free way to object (PECR). */
export function VisitCounting() {
  const qc = useQueryClient();
  const state = useGetVisitCounting();
  const save = useSetVisitCounting({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getGetVisitCountingQueryKey() }) } });
  const off = state.data?.data.counted === false;

  return (
    <div className="mt-3 grid justify-items-start gap-2">
      <button type="button" className={BTN_OUTLINE} disabled={save.isPending} onClick={() => save.mutate({ data: { counted: off } })}>
        {off ? "Count my visit again" : "Don’t count my visit"}
      </button>
      <div role="status">{off ? <Muted>Your visits from this browser are not counted.</Muted> : null}</div>
      {save.isError ? (
        <p role="alert" className="text-red">
          We couldn’t save that. Please try again.
        </p>
      ) : null}
    </div>
  );
}
