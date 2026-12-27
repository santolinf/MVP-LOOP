import { useSearchParams } from "react-router";
import { useStopCvReminders } from "@loop/api-client";
import { UnsubscribeRequestSchema } from "@loop/contracts";
import { BTN_SOLID, Card, Muted, PAGE_H1 } from "../marketing/primitives";

/** Issue #41. Nothing changes until the button is pressed, because mail scanners open links before people do. */
export function StopRemindersPage() {
  const [params] = useSearchParams();
  const request = UnsubscribeRequestSchema.safeParse({ token: params.get("t") });
  const stop = useStopCvReminders();
  const done = stop.data?.status === 200 ? stop.data.data.unsubscribed : null;
  const invalid = !request.success || done === false;

  return (
    <section className="mx-auto max-w-3xl px-[26px] py-[70px] md:py-[90px]">
      <Card>
        <h1 className={PAGE_H1}>{done ? "Reminders stopped" : "Stop CV reminders"}</h1>
        {done ? (
          <p role="status" className="text-fg">
            We won't remind you about your CV again. Your account is saved, and you can sign in to add it whenever you're ready.
          </p>
        ) : invalid ? (
          <p role="status" className="text-fg">
            This link isn't valid.
          </p>
        ) : (
          <>
            <Muted className="mb-6">Stop the emails asking you to add your CV. Your account stays as it is.</Muted>
            {stop.isError && (
              <p role="alert" className="mb-4 text-red">
                We couldn't stop them just now. Please try again.
              </p>
            )}
            <button type="button" className={BTN_SOLID} disabled={stop.isPending} onClick={() => stop.mutate({ data: request.data })}>
              Stop reminders
            </button>
          </>
        )}
      </Card>
    </section>
  );
}
