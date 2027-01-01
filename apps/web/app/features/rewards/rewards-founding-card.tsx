import { useGetFoundingStatus, useListRewards } from "@loop/api-client";
import { Link } from "react-router";
import { COPY } from "../../lib/copy";
import { BTN_SOLID, Muted } from "../marketing/primitives";
import { RecruiterButton } from "../marketing/programmes";

export function RewardsFoundingCard() {
  const founding = useGetFoundingStatus();
  const rewards = useListRewards();
  const f = founding.data?.data;
  const items = rewards.data?.data.items ?? [];

  return (
    <>
      <h2 className="mb-2 mt-3 text-lg font-bold tracking-[-0.02em] text-fg">Rewards and Founding status</h2>
      {f ? (
        <p className="mb-3">
          {f.place !== null
            ? `Founding Member #${f.place}`
            : f.eligible
              ? "You have met the contractor introduction criteria."
              : `${Math.min(f.registeredReferrals, f.required)} of ${f.required} contractor introductions${f.isCurrentProfile ? "" : " — confirm your availability to stay current"}.`}
        </p>
      ) : (
        <Muted className="mb-3">Founding status unavailable.</Muted>
      )}
      <Muted className="mb-3">
        Contractors count once they go LIVE. You’ll also need to introduce at least 2 individual IT recruiters you know.
        Recruiter introductions will become available when our agency network launches.
      </Muted>
      <div className="mb-4 flex flex-wrap gap-3">
        <Link to="/introduce" className={BTN_SOLID}>
          {COPY.home.rewards.ctaIn} ↗
        </Link>
        <RecruiterButton />
      </div>
      {items.length === 0 ? (
        <Muted>No rewards yet. Rewards appear once an introduction completes agency-verified service.</Muted>
      ) : (
        <ul className="space-y-1 text-sm">
          {items.map((r) => (
            <li key={r.id}>
              {r.type} — {r.status}
              {r.amountPence !== null ? ` — £${(r.amountPence / 100).toFixed(2)}` : ""}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
