import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  getListLoopMessagesQueryKey,
  getListNotificationsQueryKey,
  useListLoopMessages,
  useListNotifications,
  useMarkLoopMessageRead,
  useMarkNotificationRead,
} from "@loop/api-client";
import { isReturnTargetId, type ReturnTargetId } from "@loop/domain";
import { problemMessage } from "../../src/api/problem";
import { Button } from "../../src/components/button";
import { Card } from "../../src/components/kit";
import { Page } from "../../src/components/page";
import { colours, styles } from "../../src/theme";

type Tab = "messages" | "notifications";

/** Links go only to allow-listed targets, each with a screen in the app. */
const TARGETS = {
  MY_LOOP: { label: "BACK TO MY LOOP", href: "/" },
  AVAILABILITY: { label: "CONFIRM OR UPDATE", href: "/availability" },
  INTRODUCE: { label: "INVITE A CONTRACTOR", href: "/invite" },
  FOUNDING: { label: "VIEW FOUNDING", href: "/founding" },
  JOIN_CV: { label: "REVIEW MY CV", href: "/cv" },
} as const satisfies Record<ReturnTargetId, { label: string; href: string }>;

const CATEGORY = { REMINDER: "REMINDER", CONFIRMATION: "CONFIRMATION", SECURITY: "SECURITY" } as const;

interface Item {
  id: string;
  category: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  target: string | null;
}

const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });

export default function Messages() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === "notifications" ? "notifications" : "messages");
  const [openId, setOpenId] = useState<string | null>(null);
  const qc = useQueryClient();
  const messages = useListLoopMessages();
  const notifications = useListNotifications();
  const readMessage = useMarkLoopMessageRead({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListLoopMessagesQueryKey() }) } });
  const readNotification = useMarkNotificationRead({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) } });
  const failed = messages.error ?? notifications.error;

  const items: Item[] =
    tab === "messages"
      ? (messages.data?.data.items ?? []).map((m) => ({ id: m.id, category: "LOOP TEAM", title: m.subject, body: m.body, createdAt: m.createdAt, read: m.read, target: null }))
      : (notifications.data?.data.items ?? []).map((n) => ({ id: n.id, category: CATEGORY[n.kind], title: n.title, body: n.body, createdAt: n.createdAt, read: n.read, target: n.target }));
  const current = items.find((i) => i.id === openId);
  const counts: Record<Tab, number> = { messages: messages.data?.data.unreadCount ?? 0, notifications: notifications.data?.data.unreadCount ?? 0 };

  function open(item: Item) {
    setOpenId(item.id);
    if (item.read) return;
    if (tab === "messages") readMessage.mutate({ messageId: item.id });
    else readNotification.mutate({ notificationId: item.id });
  }

  return (
    <Page
      tab="messages"
      title="Messages"
      subtitle="Important updates from the LOOP team and reminders that help you stay current."
      refreshing={messages.isRefetching || notifications.isRefetching}
      onRefresh={() => Promise.all([messages.refetch(), notifications.refetch()])}
    >
      <View accessibilityRole="tablist" style={styles.tabs}>
        {(["messages", "notifications"] as const).map((t) => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            onPress={() => {
              setTab(t);
              setOpenId(null);
            }}
            style={[styles.tab, tab === t && styles.buttonPrimary]}
          >
            <Text style={[styles.buttonText, tab === t && styles.buttonPrimaryText]}>
              {t === "messages" ? "LOOP messages" : "Notifications"}
              {counts[t] > 0 ? ` (${counts[t]})` : ""}
            </Text>
          </Pressable>
        ))}
      </View>
      {messages.isPending || notifications.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}

      {current ? (
        <Card>
          <Pressable accessibilityRole="button" onPress={() => setOpenId(null)}>
            <Text style={styles.lime}>← Back to {tab}</Text>
          </Pressable>
          <Text style={styles.lime}>{current.category}</Text>
          <Text accessibilityRole="header" style={styles.headline}>{current.title}</Text>
          <Text style={styles.muted}>{shortDay(current.createdAt)}</Text>
          <Text style={styles.text}>{current.body}</Text>
          {isReturnTargetId(current.target) ? <Button label={`${TARGETS[current.target].label} →`} onPress={() => router.push(TARGETS[current.target as ReturnTargetId].href)} /> : null}
          <Button secondary label="BACK TO INBOX" onPress={() => setOpenId(null)} />
        </Card>
      ) : (
        <Card label={tab === "messages" ? "MESSAGES FROM LOOP" : "YOUR NOTIFICATIONS"}>
          {items.length === 0 ? <Text style={styles.muted}>{tab === "messages" ? "No messages yet." : "No notifications yet."}</Text> : null}
          {items.map((item, index) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.read ? "" : "Unread: "}${item.title}`}
              onPress={() => open(item)}
              style={index > 0 && styles.divided}
            >
              <Text style={styles.lime}>{item.category}</Text>
              <View style={styles.row}>
                <Text style={[styles.strong, styles.grow]}>
                  {item.read ? "" : <Text style={styles.lime}>● </Text>}
                  {item.title}
                </Text>
                <Text style={styles.muted}>{shortDay(item.createdAt)}</Text>
              </View>
              <Text numberOfLines={2} style={styles.body}>{item.body}</Text>
            </Pressable>
          ))}
        </Card>
      )}
    </Page>
  );
}
