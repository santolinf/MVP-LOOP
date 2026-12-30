import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useListLoopMessages } from "@loop/api-client";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { styles } from "../theme";

export type Tab = "home" | "invite" | "messages" | "profile";

// U+FE0E asks for the plain text form, so iOS does not swap in a colour emoji.
const TABS = [
  { tab: "home", label: "Home", icon: "⌂︎", href: "/" },
  { tab: "invite", label: "Invite", icon: "↗︎", href: "/invite" },
  { tab: "messages", label: "Messages", icon: "✉︎", href: "/messages" },
  { tab: "profile", label: "Profile", icon: "♙︎", href: "/profile" },
] as const;

/** Keeps the stack at home plus at most one section, so switching tabs never piles screens up. */
function open(href: (typeof TABS)[number]["href"]) {
  if (router.canDismiss()) router.dismissAll();
  if (href !== "/") router.push(href);
}

export function NavBar({ selected }: { selected: Tab }) {
  const { bottom } = useSafeAreaInsets();
  // Checked each minute, so a new message shows without opening the inbox.
  const unread = useListLoopMessages({ query: { refetchInterval: 60_000 } }).data?.data.unreadCount ?? 0;
  return (
    <View accessibilityRole="tablist" style={[styles.nav, { paddingBottom: Math.max(bottom, 10) }]}>
      {TABS.map((t) => {
        const on = t.tab === selected;
        const count = t.tab === "messages" ? unread : 0;
        return (
          <Pressable key={t.tab} accessibilityRole="tab" accessibilityLabel={count > 0 ? `${t.label}, ${count} unread` : t.label} accessibilityState={{ selected: on }} onPress={() => open(t.href)} style={styles.navItem}>
            <Text style={[styles.navIcon, on && styles.navSelected]}>{t.icon}</Text>
            <Text style={[styles.navLabel, on && styles.navSelected]}>{t.label}</Text>
            {count > 0 ? (
              <View style={styles.navBadge}>
                <Text style={styles.badgeText}>{count}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
