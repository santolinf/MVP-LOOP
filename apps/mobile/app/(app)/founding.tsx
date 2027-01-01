import { ActivityIndicator, Text } from "react-native";
import { router } from "expo-router";
import { useGetFoundingStatus, useListReferrals, useListRewards } from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { Card, Row } from "../../src/components/kit";
import { Page } from "../../src/components/page";
import { Programmes } from "../../src/components/programmes";
import { colours, styles } from "../../src/theme";

const pounds = (pence: number) => `£${(pence / 100).toLocaleString("en-GB")}`;
const words = (value: string) => value.toLowerCase().replace(/_/g, " ");

export default function Founding() {
  const founding = useGetFoundingStatus();
  const referrals = useListReferrals();
  const rewards = useListRewards();
  const status = founding.data?.data;
  const failed = founding.error ?? referrals.error ?? rewards.error;
  const items = rewards.data?.data.items ?? [];
  const paid = items.filter((r) => r.status === "PAID").reduce((sum, r) => sum + (r.amountPence ?? 0), 0);

  return (
    <Page
      tab="profile"
      title="Founding & Rewards"
      refreshing={founding.isRefetching}
      onRefresh={() => Promise.all([founding.refetch(), referrals.refetch(), rewards.refetch()])}
    >
      {founding.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}

      <Programmes status={status} />

      <Card label="YOUR REWARD ACTIVITY">
        <Row first title="Rewards paid" detail={items.length === 0 ? "No qualifying assignments recorded yet." : "Total paid to you."} right={<Text style={styles.strong}>{pounds(paid)}</Text>} />
        {items.map((r) => (
          <Row key={r.id} title={words(r.type)} detail={words(r.status)} right={<Text style={styles.strong}>{r.amountPence === null ? "—" : pounds(r.amountPence)}</Text>} />
        ))}
        <Row title="Introductions" detail={`${referrals.data?.data.lifetimeCount ?? 0} completed direct registrations`} action="View" onPress={() => router.push("/invite")} />
      </Card>
    </Page>
  );
}
