import { useCallback, useEffect, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useListNotifications } from "@loop/api-client";
import { colours, styles } from "../theme";
import { NavBar, type Tab } from "./nav-bar";

/** What sits opposite the logo. */
export type HeaderAction = "bell" | "home" | "back";

function Bell() {
  const unread = useListNotifications().data?.data.unreadCount ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      onPress={() => router.push({ pathname: "/messages", params: { tab: "notifications" } })}
      style={styles.roundButton}
    >
      <Text style={styles.roundGlyph}>{"♧︎"}</Text>
      {unread > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

interface Props {
  tab: Tab;
  title: string;
  subtitle?: string;
  header?: HeaderAction;
  /** Shows the "‹ My Profile" link under the header. */
  back?: "My Profile";
  toast?: string | null;
  onRefresh?: () => Promise<unknown>;
  refreshing?: boolean;
  children: ReactNode;
}

/** Every signed-in screen: brand header, title, content and the bottom tabs. */
export function Page({ tab, title, subtitle, header = "bell", back, toast, onRefresh, refreshing = false, children }: Props) {
  return (
    <View style={styles.page}>
      <SafeAreaView edges={["top", "left", "right"]} style={styles.page}>
        <KeyboardAvoidingView behavior="padding" style={styles.page}>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colours.lime} /> : undefined}
          >
            <View style={styles.header}>
              <View accessible accessibilityLabel="LOOP. Stay current. Stay visible. Stay in the LOOP.">
                <Text style={styles.brand}>
                  L<Text style={styles.brandAccent}>OO</Text>P
                </Text>
                <Text style={styles.tagline}>Stay current. Stay visible. Stay in the LOOP.</Text>
              </View>
              {header === "bell" ? <Bell /> : null}
              {header === "home" ? (
                <Pressable accessibilityRole="button" onPress={() => (router.canDismiss() ? router.dismissAll() : undefined)} style={styles.backPill}>
                  <Text style={styles.text}>← Home</Text>
                </Pressable>
              ) : null}
              {header === "back" ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.roundButton}>
                  <Text style={styles.roundGlyph}>←</Text>
                </Pressable>
              ) : null}
            </View>
            {back ? (
              <Pressable accessibilityRole="button" onPress={() => router.dismissTo("/profile")}>
                <Text style={styles.backLink}>‹ {back}</Text>
              </Pressable>
            ) : null}
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      {toast ? (
        <View pointerEvents="none" accessibilityLiveRegion="polite" style={styles.toast}>
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
      <NavBar selected={tab} />
    </View>
  );
}

/** A short confirmation above the tabs that clears itself. */
export function useToast(): [string | null, (message: string) => void] {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 2800);
    return () => clearTimeout(timer);
  }, [message]);
  return [message, useCallback((m: string) => setMessage(m), [])];
}
