import { Link } from "react-router";
import { useGetFoundingStatus } from "@loop/api-client";
import { QrCode } from "@loop/ui";
import { BTN_OUTLINE, BTN_SOLID, Card, Eyebrow, Muted, PAGE_H1 } from "../marketing/primitives";
import { SIGN_IN_PATH } from "../auth/return-target";
import { useMe } from "../my-loop/use-me";

const IOS_URL = import.meta.env.VITE_IOS_APP_URL || undefined;
const ANDROID_URL = import.meta.env.VITE_ANDROID_APP_URL || undefined;

/**
 * "Get the app" (V33 welcome screen) after GO LIVE. App-first (founder decision, 7 Nov): store links and the QR code appear only once real URLs are configured; there are no
 * "coming soon" buttons, demo previews or "continue without app" path, and the LIVE account is always preserved.
 */
export function WelcomePage() {
  const { me, isPending, unauthenticated } = useMe();
  const founding = useGetFoundingStatus({ query: { enabled: me?.live === true } });
  const appSignedIn = founding.data?.status === 200 && founding.data.data.appSignedIn;

  return (
    <section className="mx-auto max-w-[720px] px-5 py-12">
      <Eyebrow>Registration complete</Eyebrow>
      <Card className="mt-6 !border-[#294357] !bg-[#0b2237] !bg-none !p-8">
        {isPending && <Muted>Loading…</Muted>}
        {unauthenticated && (
          <>
            <h1 className={PAGE_H1}>Sign in</h1>
            <p role="alert" className="mb-6 text-red">
              Please sign in to see your welcome page.
            </p>
            <Link to={SIGN_IN_PATH} className={BTN_SOLID}>
              Sign in
            </Link>
          </>
        )}
        {me && !me.live && (
          <>
            <h1 className={PAGE_H1}>Almost there</h1>
            <Muted className="mb-6">Your profile isn't live yet. Review it and go live when you're ready.</Muted>
            <Link to="/join/review" className={BTN_SOLID}>
              Review and go live
            </Link>
          </>
        )}
        {me?.live && (
          <>
            <h1 className={PAGE_H1}>Welcome to LOOP.</h1>
            <p className="mb-4 text-xl text-muted">You're LIVE. Now stay in the LOOP.</p>
            <p className="mb-2 font-bold text-fg">
              {appSignedIn ? "You've signed in to the LOOP app. ✓" : "Download and sign in to the LOOP app. It's one of the steps to Founding Membership."}
            </p>
            <Muted className="mb-6">
              Use the app to keep your availability current in seconds, receive reminders, introduce contractors and follow your progress. Installing the
              app does not by itself make you a Founding Member.
            </Muted>
            {appSignedIn ? null : IOS_URL || ANDROID_URL ? (
              <div className="mb-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-[#294357] p-4">
                  <h2 className="mb-2 font-bold text-fg">On your computer</h2>
                  <QrCode value={IOS_URL ?? ANDROID_URL ?? ""} label="QR code for the LOOP app download page" size={140} />
                  <Muted className="mt-2 text-sm">Scan with your phone to open the app listing.</Muted>
                </div>
                <div className="rounded-xl border border-[#294357] p-4">
                  <h2 className="mb-2 font-bold text-fg">On your phone</h2>
                  <div className="grid gap-2">
                    {IOS_URL && (
                      <a href={IOS_URL} className={BTN_SOLID} rel="noopener">
                        Download on the App Store
                      </a>
                    )}
                    {ANDROID_URL && (
                      <a href={ANDROID_URL} className={BTN_SOLID} rel="noopener">
                        Get it on Google Play
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p role="status" className="mb-6 rounded-xl border border-[#294357] p-4 text-muted">
                {/* TODO(spec): QA-010 — store links and QR are configured with VITE_IOS_APP_URL / VITE_ANDROID_APP_URL at release. */}
                During the beta the LOOP app comes through Apple's TestFlight. We'll email you an invitation from TestFlight: install TestFlight, accept the invitation, then sign in to LOOP with the same email address.
              </p>
            )}
            <div className="mb-4 flex flex-wrap gap-3">
              <Link to="/my-loop" className={BTN_OUTLINE}>
                Go to My LOOP →
              </Link>
            </div>
            {!appSignedIn && <Muted className="text-sm">Your account remains LIVE. Founding eligibility is incomplete until you sign in to the app.</Muted>}
          </>
        )}
      </Card>
    </section>
  );
}
