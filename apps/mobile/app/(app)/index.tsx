import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { router } from "expo-router";
import * as Crypto from "expo-crypto";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMeQueryKey, useConfirmAvailability, useGetMe, type MeDto } from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { session } from "../../src/app-context";
import { formatDay } from "../../src/availability/dates";
import { SITUATIONS, endDatePassed, situationOf, stillTheSame } from "../../src/availability/situation";
import { AvailabilityBadge } from "../../src/components/availability-badge";
import { Button, LinkButton } from "../../src/components/button";
import { colours, styles } from "../../src/theme";

const FRESHNESS = {
  CURRENT: "Up to date",
  NEEDS_CONFIRMATION: "Needs confirmation",
  UNCONFIRMED: "Unconfirmed",
} as const;

/** What is on record, so the contractor can see what "Still the same" confirms. */
function onRecord(me: MeDto): string {
  if (!me.employment) return "You haven't told us your situation yet.";
  const situation = SITUATIONS.find((s) => s.value === situationOf(me))?.label ?? "";
  if (me.contractEndDate) return `${situation}, ending ${formatDay(me.contractEndDate)}`;
  if (me.availableFrom) return `${situation}, from ${formatDay(me.availableFrom)}`;
  return situation;
}

function Confirm({ me }: { me: MeDto }) {
  const qc = useQueryClient();
  const [idempotencyKey, setIdempotencyKey] = useState(() => Crypto.randomUUID());
  const confirm = useConfirmAvailability({ request: { headers: { "Idempotency-Key": idempotencyKey } } });
  const unchanged = stillTheSame(me, new Date());

  async function confirmUnchanged() {
    if (!unchanged || confirm.isPending) return;
    try {
      await confirm.mutateAsync({ data: unchanged });
      setIdempotencyKey(Crypto.randomUUID());
      await qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
    } catch {
      // Shown from `confirm.error`.
    }
  }

  return (
    <>
      <Text style={styles.text}>{onRecord(me)}</Text>
      {endDatePassed(me, new Date()) ? <Text style={styles.muted}>Your contract end date has passed. Tell us what&apos;s happening now.</Text> : null}
      {confirm.isError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{problemMessage(confirm.error)}</Text> : null}
      {confirm.isSuccess ? <Text accessibilityLiveRegion="polite" style={styles.muted}>Thanks, confirmed.</Text> : null}
      {unchanged ? <Button label="Still the same" disabled={confirm.isPending} onPress={() => void confirmUnchanged()} /> : null}
      <LinkButton label="Update availability" onPress={() => router.push("/availability")} />
    </>
  );
}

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
          <Confirm me={data} />
        </>
      ) : null}
      <LinkButton label="Sign out" onPress={() => void session.signOut()} />
    </View>
  );
}
