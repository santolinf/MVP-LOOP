import { useEffect, useState } from "react";
import { AppState, Text } from "react-native";
import { router } from "expo-router";
import * as Notifications from "expo-notifications";
import { focusManager, useQueryClient } from "@tanstack/react-query";
import { getListNotificationsQueryKey } from "@loop/api-client";
import { askForPush, pushPermission, registerThisDevice, rememberPrompted, wasPrompted } from "../push";
import { pushTarget } from "../push-target";
import { TARGETS } from "../targets";
import { styles } from "../theme";
import { Button } from "./button";
import { Sheet } from "./kit";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/**
 * Everything about alerts while signed in: asks for permission once (explaining why first), keeps the phone registered,
 * refreshes what is on screen when the app comes back, and opens the right screen when an alert is tapped.
 */
export function PushAlerts() {
  const qc = useQueryClient();
  const [ask, setAsk] = useState(false);
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    void registerThisDevice();
    void Promise.all([pushPermission(), wasPrompted()]).then(([permission, prompted]) => setAsk(permission === "undetermined" && !prompted));
    const app = AppState.addEventListener("change", (state) => {
      focusManager.setFocused(state === "active");
      if (state === "active") void registerThisDevice();
    });
    const token = Notifications.addPushTokenListener(() => void registerThisDevice());
    const received = Notifications.addNotificationReceivedListener(() => void qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() }));
    return () => {
      app.remove();
      token.remove();
      received.remove();
    };
  }, [qc]);

  useEffect(() => {
    if (!response) return;
    const target = pushTarget(response.notification.request);
    Notifications.clearLastNotificationResponse();
    void qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
    if (target) router.push(TARGETS[target].href);
  }, [response, qc]);

  function close(allow: boolean) {
    setAsk(false);
    void rememberPrompted();
    if (allow) void askForPush();
  }

  return (
    <Sheet visible={ask} title="Availability alerts" onClose={() => close(false)}>
      <Text style={styles.body}>
        LOOP can alert you on this phone when your availability needs confirming, so you do not have to remember to check. Alerts are only about your
        availability.
      </Text>
      <Button label="ALLOW ALERTS" onPress={() => close(true)} />
      <Button secondary label="NOT NOW" onPress={() => close(false)} />
    </Sheet>
  );
}
