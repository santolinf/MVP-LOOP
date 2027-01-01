import { invitationOpened } from "@loop/api-client";
import { useEffect } from "react";
import { captureReferralFromUrl } from "./referral-capture";

// Keeps ?ref= from any page for registration, which sends it with the new account (B5). Nothing is credited here:
// an introducer is recorded only at registration or when the contractor names them, so reopening an invitation link
// never undoes a "No".
export function InvitationCapture() {
  useEffect(() => {
    captureReferralFromUrl();
    // Issue #41: count an opened invitation. Fire and forget: nothing on the page depends on it.
    const params = new URLSearchParams(window.location.search);
    if (params.has("ref") || params.has("s")) {
      void invitationOpened({ source: params.get("s")?.slice(0, 10) }).catch(() => undefined);
    }
  }, []);
  return null;
}
