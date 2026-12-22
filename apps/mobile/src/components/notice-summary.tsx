import { Text } from "react-native";
import { describeEarliestStart } from "@loop/ui/notice-options";
import { periodOf, type Notice } from "../availability/notice";
import { colours, styles } from "../theme";

/** The notice period and earliest start date as the server worked them out, and why, for a permanent employee. */
export function NoticeSummary({ profile }: { profile: Notice }) {
  const start = describeEarliestStart(profile.earliestStart ?? null);
  return (
    <>
      <Text style={styles.text}>Notice period: {periodOf(profile)}</Text>
      <Text style={styles.text}>Earliest possible start: {start.date ?? "Not provided"}</Text>
      <Text style={[styles.muted, start.needsAttention ? { color: colours.orange } : null]}>{start.note}</Text>
    </>
  );
}
