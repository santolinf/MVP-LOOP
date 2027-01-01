import { ActivityIndicator, Alert, Text, View } from "react-native";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useGetFoundingStatus, useGetJoinProfile, useGetMe, useGetReferralLink, useListReferrals, type MeDto } from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { session } from "../../src/app-context";
import { Button, LinkButton } from "../../src/components/button";
import { ConfirmButton } from "../../src/components/confirm-button";
import { Card, Progress, Row } from "../../src/components/kit";
import { Page, useToast } from "../../src/components/page";
import { NoticeSummary } from "../../src/components/notice-summary";
import { StatusSummary } from "../../src/components/status";
import { ReminderCard } from "../../src/components/reminder-card";
import { YourStatus } from "../../src/components/your-status";
import { stillGreyNotice } from "../../src/availability/situation";
import { copyInvite, shareInvite } from "../../src/referrals";
import { colours, styles } from "../../src/theme";
import { useUnreadCount } from "../../src/unread";

function Availability({ me, onConfirmed }: { me: MeDto; onConfirmed: (colour: MeDto["availability"]["colour"]) => void }) {
  // Only a permanent employee has a notice period. Shown as the server worked it out, so it moves on each day.
  const join = useGetJoinProfile({ query: { enabled: me.employment === "PERMANENT" } });
  const notice = join.data?.data;
  return (
    <Card label="YOUR AVAILABILITY">
      <StatusSummary me={me} />
      {me.employment === "PERMANENT" && notice ? <NoticeSummary profile={notice} /> : null}
      <ConfirmButton me={me} onDone={onConfirmed} />
      <Button secondary label="UPDATE AVAILABILITY →" onPress={() => router.push("/availability")} />
    </Card>
  );
}

function Network({ onCopied }: { onCopied: () => void }) {
  const referrals = useListReferrals();
  const founding = useGetFoundingStatus();
  const link = useGetReferralLink();
  const count = referrals.data?.data.lifetimeCount;
  const status = founding.data?.data;
  const url = link.data?.data.url;

  return (
    <Card label="GROW YOUR NETWORK">
      <Text style={styles.headline}>Bring someone into the LOOP.</Text>
      <Text style={styles.body}>The more current contractors we bring together, the more reasons recruiters and consultancies have to join.</Text>
      {count === undefined ? null : (
        <View style={styles.count}>
          <Text style={styles.big}>{count}</Text>
          <Text style={styles.body}>successful introductions</Text>
        </View>
      )}
      {status ? (
        status.registeredReferrals >= status.required ? (
          <Text style={styles.lime}>✓ 5 contractor introductions reached. Founding Membership also needs 2 IT recruiters.</Text>
        ) : (
          <>
            <Progress filled={status.registeredReferrals} total={status.required} />
            <Text style={styles.muted}>{status.required - status.registeredReferrals} more contractors towards Founding Membership, which also needs 2 IT recruiters.</Text>
          </>
        )
      ) : null}
      <Button label="↗  INVITE A CONTRACTOR" disabled={!url} onPress={() => (url ? void shareInvite(url) : undefined)} />
      <Button secondary label="COPY PERSONAL LINK" disabled={!url} onPress={() => (url ? void copyInvite(url).then(onCopied) : undefined)} />
    </Card>
  );
}

function YourLoop({ me }: { me: MeDto }) {
  const unread = useUnreadCount();
  return (
    <Card label="YOUR LOOP">
      <Row first title="Founding & Rewards" action="View details" onPress={() => router.push("/founding")} />
      <Row title="Professional profile" action={me.live ? (me.paused ? "Paused" : "Active ✓") : "View"} onPress={() => router.push("/profile")} />
      <Row title="Messages" action={unread > 0 ? `${unread} unread` : "Open"} onPress={() => router.push("/messages")} />
    </Card>
  );
}

/** Still grey: an alert, so there is time to read it and a way to go and update. */
function stillGrey(colour: MeDto["availability"]["colour"]): boolean {
  const notice = stillGreyNotice(colour);
  if (!notice) return false;
  Alert.alert(notice.title, notice.message, [
    { text: "Later", style: "cancel" },
    { text: "Update availability", onPress: () => router.push("/availability") },
  ]);
  return true;
}

export default function Home() {
  const me = useGetMe();
  const qc = useQueryClient();
  const [toast, showToast] = useToast();
  const data = me.data?.data;

  return (
    <Page
      tab="home"
      title="My LOOP"
      subtitle="Stay current. Stay visible. Stay in the LOOP."
      toast={toast}
      refreshing={me.isRefetching}
      // Pull down to pick up changes made on the website.
      onRefresh={() => qc.invalidateQueries()}
    >
      {me.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {me.isError ? (
        <>
          <Text style={styles.error}>{problemMessage(me.error)}</Text>
          <Button label="Try again" onPress={() => void me.refetch()} />
          <LinkButton label="Sign out" onPress={() => void session.signOut()} />
        </>
      ) : null}
      {data ? (
        <>
          <YourStatus />
          <ReminderCard />
          <Availability
            me={data}
            onConfirmed={(colour) => {
              if (!stillGrey(colour)) showToast("Availability confirmed. You're up to date.");
            }}
          />
          <Network onCopied={() => showToast("Personal link copied")} />
          <YourLoop me={data} />
        </>
      ) : null}
    </Page>
  );
}
