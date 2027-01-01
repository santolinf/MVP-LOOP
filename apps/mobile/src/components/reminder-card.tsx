import { Text } from "react-native";
import { router } from "expo-router";
import { useGetNotificationSettings, useListNotifications } from "@loop/api-client";
import { askForPush, usePushPermission } from "../push";
import { styles } from "../theme";
import { Button, LinkButton } from "./button";
import { Card } from "./kit";

/** The open availability reminder. It stays until the contractor confirms or updates; reading it changes nothing. */
export function ReminderCard() {
  const reminder = useListNotifications().data?.data.items.find((n) => n.open);
  const wanted = useGetNotificationSettings().data?.data.push;
  const { permission, refresh } = usePushPermission();
  if (!reminder) return null;
  const pushOff = permission !== null && (permission !== "granted" || wanted === false);
  return (
    <Card label="ACTION NEEDED" style={styles.heroCard}>
      <Text style={styles.strong}>{reminder.title}</Text>
      <Text style={styles.body}>{reminder.body}</Text>
      <Button label="CONFIRM OR UPDATE →" onPress={() => router.push("/availability")} />
      {pushOff ? (
        <LinkButton
          label="Turn on alerts for reminders like this"
          onPress={() => (permission === "undetermined" ? void askForPush().then(refresh) : router.push("/settings"))}
        />
      ) : null}
    </Card>
  );
}
