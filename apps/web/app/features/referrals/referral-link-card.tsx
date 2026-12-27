import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { SourceTag } from "@loop/domain";
import { useGetReferralLink, useListReferrals } from "@loop/api-client";
import { Muted } from "../marketing/primitives";

/** Issue #41: each way of sharing adds its own short tag, so the funnel can tell them apart. */
export function tagged(url: string, tag: SourceTag): string {
  const u = new URL(url);
  u.searchParams.set("s", tag);
  return u.toString();
}

const INVITE = "Join LOOP, the UK IT contractor network, using my introduction link:";

export const shareTargets = (url: string) => [
  { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${INVITE} ${tagged(url, "wa")}`)}` },
  { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(tagged(url, "li"))}` },
  { label: "Email", href: `mailto:?subject=${encodeURIComponent("Join LOOP")}&body=${encodeURIComponent(`${INVITE} ${tagged(url, "em")}`)}` },
];

// Returns null when there is no session so callers can fall back to the join invitation.
export function ReferralLinkCard() {
  const link = useGetReferralLink();
  const list = useListReferrals();
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  const url = link.data?.data.url;
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    QRCode.toDataURL(tagged(url, "qr"), { margin: 1, width: 192 })
      .then((d) => !cancelled && setQr(d))
      .catch(() => !cancelled && setQr(null));
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (link.isPending) return <Muted>Loading your link…</Muted>;
  const data = link.data?.data;
  if (link.isError || !data) return null;

  const items = list.data?.data.items ?? [];
  const lifetime = list.data?.data.lifetimeCount ?? 0;
  const reviewing = items.filter((i) => i.underReview).length;

  async function copy() {
    if (!data) return;
    await navigator.clipboard.writeText(tagged(data.url, "cp"));
    setCopied(true);
  }

  return (
    <div className="mb-6">
      <p className="mb-2 text-sm font-semibold">Your introduction link</p>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <code className="break-all rounded-xl border border-[#2b3747] bg-card-grad px-3 py-2 text-sm">{data.url}</code>
        <button type="button" onClick={copy} className="rounded-full border border-[#465366] px-4 py-2 text-sm font-extrabold hover:text-lime">
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <ul aria-label="Share your link" className="mb-3 flex flex-wrap gap-2">
        {shareTargets(data.url).map((t) => (
          <li key={t.label}>
            <a href={t.href} {...(t.href.startsWith("mailto:") ? {} : { target: "_blank", rel: "noopener noreferrer" })} className="inline-block rounded-full border border-[#465366] px-4 py-2 text-sm font-extrabold hover:text-lime">
              {t.label}
            </a>
          </li>
        ))}
      </ul>
      {qr && (
        <img src={qr} width={192} height={192} alt="QR code for your introduction link" className="mb-3 rounded-lg bg-white p-1" />
      )}
      <Muted className="text-sm">
        {lifetime} introduction{lifetime === 1 ? "" : "s"} counted so far.
        {lifetime >= 5 ? " You've reached the five-introduction milestone, and every further introduction still counts." : " Five is a milestone, not a limit."}
        {reviewing > 0 ? ` ${reviewing} ${reviewing === 1 ? "is" : "are"} being checked before counting.` : ""}
      </Muted>
    </div>
  );
}

export function useHasReferralLink() {
  const link = useGetReferralLink();
  return { pending: link.isPending, has: !link.isError && !!link.data?.data };
}
