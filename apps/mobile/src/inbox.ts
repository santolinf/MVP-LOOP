import type { LoopMessageList, NotificationList } from "@loop/contracts";

export interface InboxItem {
  id: string;
  /** Which record to mark read: the two are stored apart. */
  source: "message" | "notification";
  category: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  target: string | null;
}

export const fromNotifications = (list: NotificationList | undefined): InboxItem[] =>
  (list?.items ?? []).map((n) => ({ id: n.id, source: "notification", category: n.kind, title: n.title, body: n.body, createdAt: n.createdAt, read: n.read, target: n.target }));

/** LOOP messages shows everything, reminders included; Notifications shows the reminders alone. */
export function allMessages(messages: LoopMessageList | undefined, notifications: NotificationList | undefined): InboxItem[] {
  const fromLoop = (messages?.items ?? []).map(
    (m): InboxItem => ({ id: m.id, source: "message", category: "LOOP TEAM", title: m.subject, body: m.body, createdAt: m.createdAt, read: m.read, target: m.target }),
  );
  return [...fromLoop, ...fromNotifications(notifications)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The one count shown everywhere. A reminder is one record, so it is counted once. */
export const unreadTotal = (messages: LoopMessageList | undefined, notifications: NotificationList | undefined) =>
  (messages?.unreadCount ?? 0) + (notifications?.unreadCount ?? 0);
