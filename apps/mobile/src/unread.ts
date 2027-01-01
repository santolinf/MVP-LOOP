import { useListLoopMessages, useListNotifications } from "@loop/api-client";
import { unreadTotal } from "./inbox";

export function useUnreadCount(): number {
  const messages = useListLoopMessages({ query: { refetchInterval: 60_000 } });
  const notifications = useListNotifications({ query: { refetchInterval: 60_000 } });
  return unreadTotal(messages.data?.data, notifications.data?.data);
}
