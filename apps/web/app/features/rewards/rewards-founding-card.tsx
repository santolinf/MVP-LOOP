import { useGetFoundingStatus, useListRewards } from "@loop/api-client";
import { Muted } from "../marketing/primitives";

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
            ? `Founding Contractor #${f.place}`
            : f.eligible
              ? "You have met the contractor introduction criteria."
              : `${Math.min(f.registeredReferrals, f.required)} of ${f.required} introductions registered${f.isCurrentProfile ? "" : " — confirm your availability to stay current"}.`}
        </p>
      ) : (
        <Muted className="mb-3">Founding status unavailable.</Muted>
      )}
      <Muted className="mb-3">
        Founding Membership will be available as soon as agencies are integrated with LOOP. You will also need to introduce at least two individual IT recruiters you know.
      </Muted>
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
