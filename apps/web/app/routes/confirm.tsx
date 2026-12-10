import { ConfirmLinkPage } from "../features/availability/confirm-link-page";

export function meta() {
  return [{ title: "Confirm your availability — LOOP" }, { name: "robots", content: "noindex" }];
}

export default function Confirm() {
  return <ConfirmLinkPage />;
}
