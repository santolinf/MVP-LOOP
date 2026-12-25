import { UnsubscribePage } from "../features/unsubscribe/unsubscribe-page";

export function meta() {
  return [{ title: "Unsubscribe — LOOP" }, { name: "robots", content: "noindex" }];
}

export default function Unsubscribe() {
  return <UnsubscribePage />;
}
