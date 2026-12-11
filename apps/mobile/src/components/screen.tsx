import type { ReactNode } from "react";
import { KeyboardAvoidingView, RefreshControl, ScrollView, Text } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { colours, styles } from "../theme";
import { LinkButton } from "./button";

interface Props {
  title: string;
  children: ReactNode;
  /** Pull down to ask the server again, e.g. after a change made on the website. */
  onRefresh?: () => Promise<unknown>;
  refreshing?: boolean;
}

/** A titled, scrolling screen with a way back. */
export function Screen({ title, children, onRefresh, refreshing = false }: Props) {
  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView behavior="padding" style={styles.page}>
        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colours.lime} /> : undefined}
        >
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          {children}
          <LinkButton label="Back" onPress={() => router.back()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
