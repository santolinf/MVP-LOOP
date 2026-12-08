import { ActivityIndicator, Text, View } from "react-native";
import { useGetMe } from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { session } from "../../src/app-context";
import { AvailabilityBadge } from "../../src/components/availability-badge";
import { Button, LinkButton } from "../../src/components/button";
import { colours, styles } from "../../src/theme";

const FRESHNESS = {
  CURRENT: "Up to date",
  NEEDS_CONFIRMATION: "Needs confirmation",
  UNCONFIRMED: "Unconfirmed",
} as const;

export default function Home() {
  const me = useGetMe();
  const data = me.data?.data;

  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>My LOOP</Text>
      {me.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {me.isError ? (
        <>
          <Text style={styles.error}>{problemMessage(me.error)}</Text>
          <Button label="Try again" onPress={() => void me.refetch()} />
        </>
      ) : null}
      {data ? (
        <>
          <Text style={styles.text}>{[data.firstName, data.lastName].filter(Boolean).join(" ")}</Text>
          <AvailabilityBadge colour={data.availability.colour} />
          <Text style={styles.muted}>
            {FRESHNESS[data.availability.freshnessState]}
            {data.availability.lastConfirmedAt
              ? ` · last confirmed ${new Date(data.availability.lastConfirmedAt).toLocaleDateString("en-GB", { timeZone: "Europe/London" })}`
              : ""}
          </Text>
        </>
      ) : null}
      <LinkButton label="Sign out" onPress={() => void session.signOut()} />
    </View>
  );
}
