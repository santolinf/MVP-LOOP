import { useEffect, type ReactNode } from "react";
import { ActivityIndicator, Platform, StatusBar, Text, View } from "react-native";
import { Slot } from "expo-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { useGetPublicConfig } from "@loop/api-client";
import { appVersion, queryClient, session, useSessionStatus } from "../src/app-context";
import { Button } from "../src/components/button";
import { colours, styles } from "../src/theme";
import { isBelowVersion } from "../src/version";
import UpdateRequired from "./update-required";

/** Blocks installs below the supported minimum. If the config cannot be read, the app carries on. */
function VersionGate({ children }: { children: ReactNode }) {
  const { data } = useGetPublicConfig();
  const versions = data?.data.app?.[Platform.OS === "android" ? "android" : "ios"];
  if (versions && isBelowVersion(appVersion, versions.minSupported)) return <UpdateRequired />;
  return children;
}

function SessionGate() {
  const status = useSessionStatus();
  useEffect(() => {
    void session.restore();
  }, []);

  if (status === "loading") {
    return (
      <View style={styles.screen}>
        <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" />
      </View>
    );
  }
  if (status === "unreachable") {
    return (
      <View style={styles.screen}>
        <Text style={styles.text}>We couldn&apos;t reach LOOP. Check your connection and try again.</Text>
        <Button label="Try again" onPress={() => void session.restore()} />
      </View>
    );
  }
  return <Slot />;
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* The UI is dark, and Android 16 draws it behind the status bar. */}
      <StatusBar barStyle="light-content" />
      <VersionGate>
        <SessionGate />
      </VersionGate>
    </QueryClientProvider>
  );
}
