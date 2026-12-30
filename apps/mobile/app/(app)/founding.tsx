import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useGetFoundingStatus, useGetPublicConfig, useListReferrals, useListRewards } from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { Button } from "../../src/components/button";
import { Card, Pill, Progress, Row, Sheet } from "../../src/components/kit";
import { Page } from "../../src/components/page";
import { colours, styles } from "../../src/theme";

const INFO = {
  founding: [
    "Founding status",
    [
      "Founding Membership will be available as soon as agencies are integrated with LOOP. It is awarded only when a contractor is among the first 50,000 to satisfy all programme requirements: completed registration, at least five confirmed direct contractor registrations, at least two individual IT recruiter introductions, a verified first app sign-in and current confirmed availability.",
      "Once awarded, historical Founding status stays with you. Eligibility for any future distribution is separate and may depend on keeping your profile and availability current under the final programme terms.",
    ],
  ],
  participation: [
    "Proposed participation",
    [
      "The proposal is to allocate a collective 5% of LOOP net profits and a collective 5% of qualifying sale proceeds to eligible Founding contractors, under final legal, tax and eligibility terms.",
      "This does not give individual contractors 5% each, shares, voting rights or a guaranteed return. The scheme is not final or operational.",
    ],
  ],
  rewards: [
    "How the £50 rewards work",
    [
      "A contractor can receive a one-time £50 reward after completing six verified months on their first qualifying LOOP assignment, verified by the supplying agency and approved by LOOP.",
      "Their direct introducer can separately receive a one-time £50 reward when that same qualifying milestone is met. There are no downstream or multi-level rewards.",
      "Extensions on the same assignment count towards the six months. A three-month contract followed by a three-month extension on the same assignment counts once all six months of work have been completed and verified. Time on unrelated assignments cannot be combined.",
      "Registration and introductions alone do not trigger payment.",
    ],
  ],
} as const;

const pounds = (pence: number) => `£${(pence / 100).toLocaleString("en-GB")}`;
const words = (value: string) => value.toLowerCase().replace(/_/g, " ");

function Step({ done, title, detail }: { done: boolean; title: string; detail: string }) {
  return (
    <View accessible accessibilityLabel={`${title}: ${done ? "done" : "not yet"}. ${detail}`} style={styles.step}>
      <View style={styles.stepDot}>
        <Text style={styles.stepMark}>{done ? "✓" : "○"}</Text>
      </View>
      <View style={styles.grow}>
        <Text style={styles.strong}>{title}</Text>
        <Text style={styles.muted}>{detail}</Text>
      </View>
    </View>
  );
}

function More({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}>
      <Text style={styles.link}>{label} →</Text>
    </Pressable>
  );
}

export default function Founding() {
  const founding = useGetFoundingStatus();
  const referrals = useListReferrals();
  const rewards = useListRewards();
  const config = useGetPublicConfig();
  const [info, setInfo] = useState<keyof typeof INFO | null>(null);
  const status = founding.data?.data;
  const failed = founding.error ?? referrals.error ?? rewards.error;
  const items = rewards.data?.data.items ?? [];
  const paid = items.filter((r) => r.status === "PAID").reduce((sum, r) => sum + (r.amountPence ?? 0), 0);
  const cap = (config.data?.data.founding.cap ?? 50_000).toLocaleString("en-GB");

  return (
    <Page
      tab="profile"
      title="Founding & Rewards"
      subtitle="Join early. Keep it current. Share in what we build."
      refreshing={founding.isRefetching}
      onRefresh={() => Promise.all([founding.refetch(), referrals.refetch(), rewards.refetch()])}
    >
      {founding.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}

      {status ? (
        <>
          <Card style={styles.heroCard}>
            <Pill text={status.place ? `FOUNDING CONTRACTOR #${status.place}` : "FOUNDING CONTRACTOR PROGRAMME"} />
            <Text style={styles.headline}>Help build LOOP.{"\n"}Share in its success.</Text>
            <Text style={styles.body}>The first {cap} contractors who complete the Founding requirements can earn permanent Founding status. Founding Membership will be available as soon as agencies are integrated with LOOP.</Text>
            <Text style={styles.label}>DIRECT INTRODUCTIONS</Text>
            <View style={styles.count}>
              <Text style={styles.big}>{status.registeredReferrals}</Text>
              <Text style={styles.body}>/ {status.required} completed registrations</Text>
            </View>
            <Progress filled={status.registeredReferrals} total={status.required} />
            <Text style={styles.muted}>
              {status.registeredReferrals >= status.required
                ? "Five-introduction milestone reached. Keep sharing LOOP!"
                : `${status.required - status.registeredReferrals} more completed introductions to reach this requirement.`}
            </Text>
            <Button label="INVITE A CONTRACTOR ↗" onPress={() => router.push("/invite")} />
            <Text style={styles.muted}>Five contractors is a minimum, not a limit. You will also need to introduce at least two individual IT recruiters you know, with no limit on those either.</Text>
          </Card>

          <Card label="YOUR FOUNDING CHECKLIST">
            <Step done title="Register your LOOP profile" detail="Your account is registered." />
            <Step done title="Sign in to the contractor app" detail="One verified app sign-in is required." />
            <Step done={status.isCurrentProfile} title="Keep your availability confirmed" detail="Your current status must be confirmed; update it whenever it changes." />
            <Step done={status.registeredReferrals >= status.required} title="Introduce at least five UK IT contractors" detail="They must complete their own registration and confirm you as their direct introducer." />
            <Step done={false} title="Introduce at least two individual IT recruiters" detail="Recruiters you know. How to do this will follow when agencies are integrated with LOOP." />
            <Step done={status.place !== null} title={`Qualify within the first ${cap}`} detail="No place is reserved until all eligibility requirements are met." />
            <More label="How Founding status works" onPress={() => setInfo("founding")} />
          </Card>
        </>
      ) : null}

      <Card label="PROPOSED FOUNDING PARTICIPATION">
        <Row first title="5% of annual LOOP net profits" detail="Proposed contractor-only participation pool." />
        <Row title="5% if LOOP is sold" detail="Proposed contractor-only participation pool on a qualifying sale." />
        <Text style={styles.muted}>
          These are proposed collective pools for eligible Founding contractors, not 5% per person. They are not equity, guaranteed payments or an existing
          legal entitlement. Participation depends on final programme terms, legal and tax review, and ongoing eligibility rules.
        </Text>
        <More label="Read the important details" onPress={() => setInfo("participation")} />
      </Card>

      <Card label="ONE-TIME CONTRACT REWARDS">
        <View style={styles.row}>
          <Text style={styles.big}>£50</Text>
          <View style={styles.grow}>
            <Text style={styles.strong}>Your first qualifying LOOP assignment</Text>
            <Text style={styles.muted}>
              You receive £50 after completing six verified months on your first qualifying contract through a recruiter or IT consultancy using LOOP,
              subject to approval.
            </Text>
          </View>
        </View>
        <View style={[styles.row, styles.divided]}>
          <Text style={styles.big}>£50</Text>
          <View style={styles.grow}>
            <Text style={styles.strong}>For a direct introduction</Text>
            <Text style={styles.muted}>
              Introduce Mary: when she completes six verified months on her first qualifying contract through a LOOP recruiter or consultancy, Mary gets
              £50 and you get £50. Repeat for every different contractor you directly introduce who qualifies.
            </Text>
          </View>
        </View>
        <Text style={styles.muted}>
          Each contractor receives their own completion reward once. Unlimited direct introductions; one introducer reward per qualifying person; no
          downstream rewards. Extensions on the same assignment count towards the six months. LOOP Radar contracts do not qualify. Rewards are separate from Founding participation.
        </Text>
        <More label="When do rewards become payable?" onPress={() => setInfo("rewards")} />
      </Card>

      <Card label="YOUR REWARD ACTIVITY">
        <Row first title="Rewards paid" detail={items.length === 0 ? "No qualifying assignments recorded yet." : "Total paid to you."} right={<Text style={styles.strong}>{pounds(paid)}</Text>} />
        {items.map((r) => (
          <Row key={r.id} title={words(r.type)} detail={words(r.status)} right={<Text style={styles.strong}>{r.amountPence === null ? "—" : pounds(r.amountPence)}</Text>} />
        ))}
        <Row title="Introductions" detail={`${referrals.data?.data.lifetimeCount ?? 0} completed direct registrations`} action="View" onPress={() => router.push("/invite")} />
      </Card>

      <Sheet visible={info !== null} title={info ? INFO[info][0] : ""} onClose={() => setInfo(null)}>
        {(info ? INFO[info][1] : []).map((p) => (
          <Text key={p} style={styles.body}>{p}</Text>
        ))}
        <Button label="GOT IT" onPress={() => setInfo(null)} />
      </Sheet>
    </Page>
  );
}
