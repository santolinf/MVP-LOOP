import { Text, View } from "react-native";
import { router } from "expo-router";
import type { FoundingStatusDto } from "@loop/api-client";
import { PROGRAMME as P } from "../programme-copy";
import { colours, styles } from "../theme";
import { Button } from "./button";
import { Card, Progress } from "./kit";

/** The member's contractor count and the two invite buttons. No recruiter count until recruiter invitations open. */
export function FoundingActions({ status }: { status: FoundingStatusDto | undefined }) {
  return (
    <>
      <Text style={styles.strong}>{P.noLimit}</Text>
      {status ? (
        <>
          <Progress filled={status.registeredReferrals} total={status.required} />
          <Text style={styles.muted}>
            {status.registeredReferrals} of {status.required} contractor introductions so far.
          </Text>
        </>
      ) : null}
      <Button label={P.inviteContractor} onPress={() => router.push("/invite")} />
      <Button secondary disabled label={P.inviteRecruiter} onPress={() => undefined} />
      <Text style={styles.muted}>{P.recruiterNote}</Text>
    </>
  );
}

/** Founding Membership first, then LOOP Rewards, as in the Build 5 mockup. */
export function Programmes({ status }: { status: FoundingStatusDto | undefined }) {
  return (
    <>
      <Text style={styles.lime}>{P.eyebrow}</Text>
      <Text accessibilityRole="header" style={styles.display}>
        {P.title[0]}
        {"\n"}
        <Text style={{ color: colours.lime }}>{P.title[1]}</Text>
      </Text>
      <Text style={[styles.body, styles.section]}>{P.body}</Text>

      <Text style={[styles.lime, styles.section]}>{P.foundingEyebrow}</Text>
      <Card label={P.poolsTitle}>
        <View style={styles.row}>
          {P.pools.map((pool) => (
            <View key={pool.title} style={[styles.grow, { alignItems: "center" }]}>
              <Text style={styles.big}>{pool.big}</Text>
              <Text style={[styles.strong, styles.centre]}>{pool.title}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.muted, styles.centre]}>{P.poolsNote}</Text>
      </Card>
      <Text accessibilityRole="header" style={styles.headline}>{P.foundingTitle}</Text>
      <Text style={[styles.body, styles.section]}>{P.foundingText}</Text>
      <Card>
        <Text accessibilityRole="header" style={styles.headline}>{P.qualifyTitle}</Text>
        {P.steps.map((step, i) => (
          <View key={step.title} style={styles.step}>
            <View style={styles.stepDot}>
              <Text style={styles.stepMark}>{i + 1}</Text>
            </View>
            <View style={styles.grow}>
              <Text style={styles.strong}>{step.title}</Text>
              {step.detail ? <Text style={styles.muted}>{step.detail}</Text> : null}
            </View>
          </View>
        ))}
        {status?.place ? <Text style={styles.lime}>You’re Founding Member #{status.place}.</Text> : null}
        <FoundingActions status={status} />
      </Card>
      <Text style={styles.strong}>{P.keepTitle}</Text>
      <Text style={styles.body}>{P.keepText}</Text>
      <Text style={[styles.muted, styles.section]}>{P.disclaimer}</Text>

      <Text style={[styles.lime, styles.section]}>{P.rewardsEyebrow}</Text>
      <Text accessibilityRole="header" style={styles.display}>
        {P.rewardsTitle[0]}
        {"\n"}
        <Text style={{ color: colours.lime }}>{P.rewardsTitle[1]}</Text>
      </Text>
      <Text style={[styles.body, styles.section]}>{P.rewardsBody}</Text>
      <Card>
        <Text accessibilityRole="header" style={styles.headline}>{P.exampleTitle}</Text>
        <Text style={styles.body}>{P.example}</Text>
        <View style={styles.row}>
          {P.persons.map((person) => (
            <View key={person.name} style={[styles.tab, { gap: 4 }]}>
              <Text style={styles.strong}>{person.name}</Text>
              <Text style={styles.big}>{person.amount}</Text>
              <Text style={[styles.muted, styles.centre]}>{person.caption}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.strong}>{P.extensionTitle}</Text>
        <Text style={styles.body}>{P.extension}</Text>
      </Card>
      <Card>
        <Text accessibilityRole="header" style={styles.headline}>{P.earnTitle}</Text>
        <Text style={styles.body}>{P.earnText}</Text>
        <View style={styles.row}>
          <Text style={styles.muted}>{P.earnColumns[0]}</Text>
          <Text style={styles.muted}>{P.earnColumns[1]}</Text>
        </View>
        {P.earnRows.map(([count, amount]) => (
          <View key={count} accessible accessibilityLabel={`${count} qualifying introductions: ${amount}`} style={[styles.row, styles.divided]}>
            <Text style={styles.text}>{count}</Text>
            <Text style={styles.lime}>{amount}</Text>
          </View>
        ))}
        <Text style={styles.muted}>{P.earnNote}</Text>
      </Card>
      <Card>
        <Text style={styles.strong}>{P.readyTitle}</Text>
        <Text style={styles.body}>{P.readyText}</Text>
        <Button label={P.inviteContractor} onPress={() => router.push("/invite")} />
      </Card>
      <Text style={styles.strong}>{P.detailsTitle}</Text>
      <Text style={[styles.muted, styles.section]}>{P.details}</Text>
    </>
  );
}
