import { Link, useSearchParams } from "react-router";
import { useUnsubscribe } from "@loop/api-client";
import { UnsubscribeRequestSchema } from "@loop/contracts";
import { BTN_SOLID, Card, Muted, PAGE_H1 } from "../marketing/primitives";

/**
 * Where a marketing email's unsubscribe link lands. No sign-in, but nothing changes until the button is pressed,
 * because mail scanners open links before people do.
 */
export function UnsubscribePage() {
  const [params] = useSearchParams();
  const request = UnsubscribeRequestSchema.safeParse({ token: params.get("t") });
  const unsubscribe = useUnsubscribe();
  const done = unsubscribe.data?.status === 200 ? unsubscribe.data.data.unsubscribed : null;
  const invalid = !request.success || done === false;

  return (
    <section className="mx-auto max-w-3xl px-[26px] py-[70px] md:py-[90px]">
      <Card>
        <h1 className={PAGE_H1}>{done ? "You've unsubscribed" : "Unsubscribe from LOOP offers"}</h1>
        {done ? (
          <p role="status" className="text-fg">
            We won't send you any more marketing emails. Essential account and availability messages are separate.
          </p>
        ) : invalid ? (
          <p role="status" className="text-fg">
            This link isn't valid. You can change your email preferences in{" "}
            <Link to="/my-loop/privacy" className="font-semibold text-lime underline">
              My LOOP
            </Link>
            .
          </p>
        ) : (
          <>
            <Muted className="mb-6">Stop LOOP's marketing emails. Essential account and availability messages are separate.</Muted>
            {unsubscribe.isError && (
              <p role="alert" className="mb-4 text-red">
                We couldn't unsubscribe you just now. Please try again.
              </p>
            )}
            <button type="button" className={BTN_SOLID} disabled={unsubscribe.isPending} onClick={() => unsubscribe.mutate({ data: request.data })}>
              Unsubscribe
            </button>
          </>
        )}
      </Card>
    </section>
  );
}
