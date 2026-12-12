import { Text, View } from "react-native";
import type { MeDto } from "@loop/api-client";
import { AVAILABILITY_META } from "@loop/ui/availability-meta";
import { formatLongDay } from "../availability/dates";
import { endDatePassed } from "../availability/situation";
import { colours, styles } from "../theme";

const TINT = { LIME: colours.lime, ORANGE: colours.orange, RED: colours.red, BLUE: colours.blue, GREY: colours.grey } as const;

function expectation(me: MeDto): string {
  if (!me.employment) return "You haven't told us your situation yet.";
  if (me.employment === "PERMANENT") return "Currently permanently employed";
  if (me.contractEndDate) return `Expected end: ${formatLongDay(me.contractEndDate)}`;
  if (me.availableFrom) return `Available from ${formatLongDay(me.availableFrom)}`;
  return "Confirmed available for contract opportunities";
}

/** The status the server computed, with its label and icon beside the colour. */
export function StatusSummary({ me }: { me: MeDto }) {
  const { colour, lastConfirmedAt, freshnessState } = me.availability;
  const meta = AVAILABILITY_META[colour];
  const confirmed = lastConfirmedAt
    ? new Date(lastConfirmedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })
    : "not yet";
  return (
    <>
      <View accessible accessibilityLabel={meta.label} style={styles.statusRow}>
        <View style={[styles.dot, { backgroundColor: TINT[colour] }]} />
        <Text style={styles.status}>
          {meta.icon} {meta.label.toUpperCase()}
        </Text>
      </View>
      <Text style={styles.text}>{expectation(me)}</Text>
      {endDatePassed(me, new Date()) ? <Text style={styles.body}>Your contract end date has passed. Tell us what&apos;s happening now.</Text> : null}
      <Text style={styles.muted}>
        Last confirmed: {confirmed}
        {freshnessState === "CURRENT" ? "" : freshnessState === "UNCONFIRMED" ? " · Unconfirmed" : " · Needs confirmation"}
      </Text>
    </>
  );
}
