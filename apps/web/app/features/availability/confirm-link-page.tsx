import { Link, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMeQueryKey, useRedeemConfirmLink } from "@loop/api-client";
import { RedeemConfirmLinkRequestSchema, type RedeemConfirmLinkResult } from "@loop/contracts";
import { signInPathFor } from "../auth/return-target";
import { BTN_OUTLINE, BTN_SOLID, Card, Muted, PAGE_H1 } from "../marketing/primitives";

type Reason = NonNullable<RedeemConfirmLinkResult["reason"]>;

const REASON_TEXT: Record<Reason, string> = {
  INVALID: "This link isn't valid.",
  USED: "This link has already been used.",
  EXPIRED: "This link has expired.",
  FACTS_CHANGED: "Your details have changed since we sent this link.",
  END_DATE_PASSED: "Your contract end date has passed, so we need to know what happens next.",
};

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto max-w-3xl px-[26px] py-[70px] md:py-[90px]">
      <Card>
        <h1 className={PAGE_H1}>{title}</h1>
        {children}
      </Card>
    </section>
  );
}

/** The link couldn't confirm anything. Sign-in resumes at availability; someone already signed in goes straight there. */
export function ConfirmLinkFallback({ reason }: { reason: Reason }) {
  return (
    <Frame title="Check your availability">
      <p role="status" className="mb-6 text-fg">
        {REASON_TEXT[reason]} Nothing has been changed.
      </p>
      <Link to={signInPathFor("/my-loop/availability")} className={BTN_SOLID}>
        Check my availability
      </Link>
    </Frame>
  );
}

/**
 * B4: where the one-touch "still the same" email link lands. Nothing is redeemed until the button is pressed, because
 * mail scanners open links before people do. The token is only ever sent in the request body.
 */
export function ConfirmLinkPage() {
  const [params] = useSearchParams();
  const request = RedeemConfirmLinkRequestSchema.safeParse({ token: params.get("t") });
  const qc = useQueryClient();
  const redeem = useRedeemConfirmLink({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getGetMeQueryKey() }) },
  });
  const result = redeem.data?.data;

  if (!request.success) return <ConfirmLinkFallback reason="INVALID" />;
  if (result?.outcome === "SIGN_IN_REQUIRED") return <ConfirmLinkFallback reason={result.reason ?? "INVALID"} />;
  if (result?.outcome === "CONFIRMED" && result.colour === "GREY") {
    return (
      <Frame title="Check-in recorded">
        <p role="status" className="mb-6 text-fg">
          Your check-in has been recorded. Please update your availability to show your current status.
        </p>
        <Link to={signInPathFor("/my-loop/availability")} className={BTN_SOLID}>
          Update my availability
        </Link>
      </Frame>
    );
  }
  if (result?.outcome === "CONFIRMED") {
    return (
      <Frame title="Availability confirmed">
        <p role="status" className="mb-6 text-fg">
          Thanks. Your availability is up to date.
        </p>
        <Link to="/my-loop" className={BTN_OUTLINE}>
          Go to My LOOP
        </Link>
      </Frame>
    );
  }

  return (
    <Frame title="Is your availability still the same?">
      <Muted className="mb-6">Confirm that nothing has changed since you last told us. It takes one tap.</Muted>
      {redeem.isError && (
        <p role="alert" className="mb-4 text-red">
          We couldn't confirm just now. Please try again.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={BTN_SOLID} disabled={redeem.isPending} onClick={() => redeem.mutate({ data: request.data })}>
          Yes, nothing has changed
        </button>
        <Link to={signInPathFor("/my-loop/availability")} className={BTN_OUTLINE}>
          Something has changed
        </Link>
      </div>
    </Frame>
  );
}
