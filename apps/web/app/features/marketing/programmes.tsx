import { useGetFoundingStatus } from "@loop/api-client";
import { COPY } from "../../lib/copy";
import { BTN_SOLID, ButtonLink, Muted } from "./primitives";
import { INVITE_PATH, JOIN_PATH, useSignedIn } from "./use-member-cta";

const R = COPY.home.rewards;

const TITLE = "text-[clamp(35px,5vw,60px)] font-black leading-[1.1] tracking-[-0.04em] text-fg";
const H3 = "text-[23px] font-bold leading-tight tracking-[-0.02em] text-fg md:text-[28px]";
const EYEBROW = "text-xs font-extrabold uppercase tracking-[0.2em] text-lime";
const PANEL = "rounded-[20px] bg-[#131a21] p-6 md:p-8";

/** Visitors are asked to join; members are sent to their invitation link. */
function InviteButton({ inviteHref }: { inviteHref: string }) {
  const signedIn = useSignedIn();
  if (!signedIn) {
    return (
      <ButtonLink to={JOIN_PATH}>
        {R.joinToday} →
      </ButtonLink>
    );
  }
  return (
    <ButtonLink to={inviteHref}>
      {R.ctaIn} ↗
    </ButtonLink>
  );
}

/** Greyed out until the agency network launches. */
export function RecruiterButton() {
  return (
    <button type="button" disabled className={`${BTN_SOLID} justify-center !bg-[#2f3a42] !text-[#a7b0b8] !opacity-100`}>
      {R.recruiterButton} · {R.comingSoon}
    </button>
  );
}

/** The member's own count. No recruiter count is shown until recruiter invitations open. */
function Progress() {
  const signedIn = useSignedIn();
  const { data } = useGetFoundingStatus({ query: { enabled: signedIn } });
  if (!signedIn || data?.status !== 200) return null;
  const { registeredReferrals, required, place } = data.data;
  if (place !== null) return <p className="font-bold text-lime">You’re Founding Member #{place}.</p>;
  return (
    <div>
      <progress
        className="h-2 w-full accent-lime"
        max={required}
        value={Math.min(registeredReferrals, required)}
        aria-label="Contractor introductions towards Founding Membership"
      />
      <Muted className="text-sm">
        {registeredReferrals} of {required} contractor introductions so far.
      </Muted>
    </div>
  );
}

/**
 * Founding Membership first, then LOOP Rewards, under one "Help us build LOOP" heading (Build 5 mockups). The homepage,
 * /founding and /introduce all show this, so the two programmes read the same everywhere.
 */
export function Programmes({ as: Title = "h2", inviteHref = INVITE_PATH }: { as?: "h1" | "h2"; inviteHref?: string }) {
  return (
    <div className="space-y-12">
      <header>
        <p className="mb-2 font-extrabold text-lime">{R.eyebrow}</p>
        <Title className={TITLE}>
          {R.title[0]}
          <br />
          <span className="text-lime">{R.title[1]}</span>
        </Title>
        <Muted className="mt-5 max-w-[760px] text-lg">{R.body}</Muted>
      </header>

      <div className="space-y-6 border-t border-[#2b3747] pt-8">
        <p className={EYEBROW}>{R.foundingEyebrow}</p>
        <div className={`${PANEL} text-center`}>
          <p className={EYEBROW}>{R.poolsTitle}</p>
          <ul className="my-4 grid grid-cols-2 divide-x divide-[#34475b]">
            {R.pools.map((p) => (
              <li key={p.title} className="px-2">
                <span className="block text-[clamp(44px,7vw,68px)] font-black leading-none text-lime">{p.big}</span>
                <span className="font-bold text-fg">{p.title}</span>
              </li>
            ))}
          </ul>
          <Muted className="text-sm">{R.poolsNote}</Muted>
        </div>
        <div>
          <h3 className={H3}>{R.foundingTitle}</h3>
          <Muted className="mt-2">{R.foundingText}</Muted>
        </div>
        <div className={`${PANEL} grid gap-8 md:grid-cols-2`}>
          <div>
            <h4 className={`${H3} mb-4`}>{R.qualifyTitle}</h4>
            <ol className="space-y-4">
              {R.steps.map((s, i) => (
                <li key={s.title} className="flex gap-3">
                  <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#2b333c] text-xs font-bold text-lime">
                    {i + 1}
                  </span>
                  <span>
                    <span className="font-bold text-fg">{s.title}</span>
                    {"detail" in s && <span className="block text-sm text-muted">{s.detail}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex flex-col gap-3 [&>a]:justify-center">
            <p className="font-bold text-fg">{R.noLimit}</p>
            <Progress />
            <InviteButton inviteHref={inviteHref} />
            <RecruiterButton />
            <Muted className="text-sm">{R.recruiterNote}</Muted>
          </div>
        </div>
        <div>
          <h4 className="font-bold text-fg">{R.keepTitle}</h4>
          <Muted>{R.keepText}</Muted>
          <Muted className="mt-3 text-xs">{R.disclaimer}</Muted>
        </div>
      </div>

      <div className="space-y-6 border-t border-[#2b3747] pt-8">
        <div>
          <p className={EYEBROW}>{R.rewardsEyebrow}</p>
          <h3 className={`${TITLE} mt-3`}>
            {R.rewardsTitle[0]} <span className="text-lime">{R.rewardsTitle[1]}</span>
          </h3>
          <Muted className="mt-3 text-lg">{R.rewardsBody}</Muted>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <div className={PANEL}>
            <h4 className={H3}>{R.exampleTitle}</h4>
            <Muted className="mt-3">{R.example}</Muted>
            <div className="my-5 grid grid-cols-2 gap-3 text-center">
              {R.persons.map((p) => (
                <div key={p.name} className="rounded-[14px] bg-[#1d262f] p-4">
                  <p className="font-bold text-fg">{p.name}</p>
                  <p className="text-[34px] font-black text-lime">{p.amount}</p>
                  <p className="text-sm text-muted">{p.caption}</p>
                </div>
              ))}
            </div>
            <h5 className="font-bold text-fg">{R.extensionTitle}</h5>
            <Muted>{R.extension}</Muted>
          </div>
          <div className={PANEL}>
            <h4 className={H3}>{R.earnTitle}</h4>
            <Muted className="mt-3">{R.earnText}</Muted>
            <table className="mt-4 w-full">
              <thead>
                <tr className="border-b border-[#34475b] text-left text-xs text-muted">
                  <th scope="col" className="py-2">{R.earnColumns[0]}</th>
                  <th scope="col" className="py-2 text-right">{R.earnColumns[1]}</th>
                </tr>
              </thead>
              <tbody>
                {R.earnRows.map(([count, amount]) => (
                  <tr key={count} className="border-b border-[#34475b]">
                    <td className="py-2 text-fg">{count}</td>
                    <td className="py-2 text-right font-black text-lime">{amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Muted className="mt-3 text-sm">{R.earnNote}</Muted>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] bg-[#17221c] p-6">
          <div>
            <h4 className="font-bold text-fg">{R.readyTitle}</h4>
            <Muted>{R.readyText}</Muted>
          </div>
          <InviteButton inviteHref={inviteHref} />
        </div>
        <div>
          <h4 className="text-sm font-bold text-fg">{R.detailsTitle}</h4>
          <Muted className="text-sm">{R.details}</Muted>
        </div>
      </div>
    </div>
  );
}
