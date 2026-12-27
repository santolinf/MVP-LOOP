import { StopRemindersPage } from "../features/unsubscribe/stop-reminders-page";

export function meta() {
  return [{ title: "Stop reminders — LOOP" }, { name: "robots", content: "noindex" }];
}

export default function StopReminders() {
  return <StopRemindersPage />;
}
