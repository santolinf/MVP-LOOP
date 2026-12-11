import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQueryClient } from "@tanstack/react-query";
import {
  getListLoopMessagesQueryKey,
  getListNotificationsQueryKey,
  useListLoopMessages,
  useListNotifications,
  useMarkLoopMessageRead,
  useMarkNotificationRead,
} from "@loop/api-client";
import { isReturnTargetId, routeForReturnTarget, type ReturnTargetId } from "@loop/domain";
import { problemMessage } from "../../src/api/problem";
import { config } from "../../src/app-context";
import { formatDay, toIsoDay } from "../../src/availability/dates";
import { LinkButton } from "../../src/components/button";
import { Screen } from "../../src/components/screen";
import { colours, styles } from "../../src/theme";

interface ItemProps {
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  onOpen: () => void;
  target?: string | null;
}

/** Links go only to allow-listed targets: in the app where there is a screen, otherwise on the website. */
function openTarget(target: ReturnTargetId) {
  if (target === "AVAILABILITY") return router.push("/availability");
  if (target === "MY_LOOP") return router.dismissAll();
  void WebBrowser.openBrowserAsync(`${config.webBaseUrl}${routeForReturnTarget(target)}`);
}

function Item({ title, body, createdAt, read, onOpen, target }: ItemProps) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${read ? "" : "Unread: "}${title}`}
        onPress={() => {
          setOpen((o) => !o);
          if (!read) onOpen();
        }}
      >
        <Text style={read ? styles.text : styles.strong}>{read ? "" : "● "}{title}</Text>
        <Text style={styles.muted}>{formatDay(toIsoDay(new Date(createdAt)))}</Text>
      </Pressable>
      {open ? <Text style={styles.text}>{body}</Text> : null}
      {open && isReturnTargetId(target) ? <LinkButton label="Open" onPress={() => openTarget(target)} /> : null}
    </View>
  );
}

export default function Messages() {
  const qc = useQueryClient();
  const messages = useListLoopMessages();
  const notifications = useListNotifications();
  const readMessage = useMarkLoopMessageRead({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListLoopMessagesQueryKey() }) } });
  const readNotification = useMarkNotificationRead({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) } });
  const failed = messages.error ?? notifications.error;

  return (
    <Screen
      title="Messages"
      refreshing={messages.isRefetching || notifications.isRefetching}
      onRefresh={() => Promise.all([messages.refetch(), notifications.refetch()])}
    >
      {messages.isPending || notifications.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}
      <Text accessibilityRole="header" style={styles.heading}>From LOOP</Text>
      {messages.data?.data.items.length === 0 ? <Text style={styles.muted}>No messages yet.</Text> : null}
      {messages.data?.data.items.map((m) => (
        <Item key={m.id} title={m.subject} body={m.body} createdAt={m.createdAt} read={m.read} onOpen={() => readMessage.mutate({ messageId: m.id })} />
      ))}
      <Text accessibilityRole="header" style={styles.heading}>Notifications</Text>
      {notifications.data?.data.items.length === 0 ? <Text style={styles.muted}>No notifications yet.</Text> : null}
      {notifications.data?.data.items.map((n) => (
        <Item key={n.id} title={n.title} body={n.body} createdAt={n.createdAt} read={n.read} target={n.target} onOpen={() => readNotification.mutate({ notificationId: n.id })} />
      ))}
    </Screen>
  );
}
