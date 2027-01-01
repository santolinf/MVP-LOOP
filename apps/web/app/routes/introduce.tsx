import { Card, PAGE_H2, Section } from "../features/marketing/primitives";
import { Programmes } from "../features/marketing/programmes";
import { ReferralLinkCard, useHasReferralLink } from "../features/referrals/referral-link-card";

export function meta() {
  return [{ title: "Introduce IT Contractors — LOOP" }];
}

export default function Introduce() {
  const { has } = useHasReferralLink();
  return (
    <Section narrow>
      {has && (
        <div id="invite" className="mb-12 scroll-mt-24">
          <Card>
            <h2 className={PAGE_H2}>Your invitation link</h2>
            <ReferralLinkCard />
          </Card>
        </div>
      )}
      <Programmes as="h1" inviteHref="#invite" />
    </Section>
  );
}
