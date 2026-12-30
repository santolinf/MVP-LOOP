import { useState } from "react";
import { ActivityIndicator, Alert, Linking, Switch, Text } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetConsentsQueryKey,
  getGetMeQueryKey,
  getGetNotificationSettingsQueryKey,
  useGetConsents,
  useGetMe,
  useGetNotificationSettings,
  useUpdateConsents,
  useUpdateNotificationSettings,
  type ConsentListDtoItemsItem,
} from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { config, session } from "../../src/app-context";
import { Button } from "../../src/components/button";
import { Card, Row, Sheet } from "../../src/components/kit";
import { Page } from "../../src/components/page";
import { askForPush, registerThisDevice, usePushPermission } from "../../src/push";
import { colours, styles } from "../../src/theme";

type Purpose = ConsentListDtoItemsItem["purpose"];

const INFO = {
  signin: ["Passwordless sign-in", "LOOP uses an email one-time verification code. Your website and app account are the same account."],
  help: ["Help & support", "Email support@join-loop.com for help, or with a privacy or data protection request."],
} as const;

const TITLES: Record<Purpose, string> = {
  OPERATIONAL_EMAIL: "Email reminders",
  PROFILE_VISIBILITY: "Profile visibility",
  LOOP_MARKETING: "LOOP news",
  PARTNER_MARKETING: "Partner offers",
};

/** The Terms and Privacy Notice live on the website, so there is one copy of the text. */
const openPage = (path: "/terms" | "/privacy") => void WebBrowser.openBrowserAsync(`${config.webBaseUrl}${path}`);

export default function Settings() {
  const qc = useQueryClient();
  const consents = useGetConsents();
  const me = useGetMe();
  const update = useUpdateConsents();
  const pushSetting = useGetNotificationSettings();
  const updatePush = useUpdateNotificationSettings();
  const { permission, refresh: refreshPermission } = usePushPermission();
  // On only when LOOP may send and the phone will show it.
  const pushOn = permission === "granted" && pushSetting.data?.data.push === true;
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<keyof typeof INFO | null>(null);
  const items = consents.data?.data.items ?? [];

  async function save(c: ConsentListDtoItemsItem, granted: boolean) {
    setError(null);
    try {
      await update.mutateAsync({ data: { changes: [granted ? { purpose: c.purpose, granted: true, wordingVersion: c.wordingVersion } : { purpose: c.purpose, granted: false }] } });
    } catch (e) {
      setError(problemMessage(e));
    }
    // Also after a failure: the wording may have changed, and withdrawing can take the profile off LIVE.
    await Promise.all([qc.invalidateQueries({ queryKey: getGetConsentsQueryKey() }), qc.invalidateQueries({ queryKey: getGetMeQueryKey() })]);
  }

  function toggle(c: ConsentListDtoItemsItem, granted: boolean) {
    if (granted || !c.required || !me.data?.data.live) return void save(c, granted);
    Alert.alert("Take your profile off LIVE?", "LOOP needs this choice to keep your profile LIVE.", [
      { text: "Cancel", style: "cancel" },
      { text: "Turn off", style: "destructive", onPress: () => void save(c, false) },
    ]);
  }

  async function togglePush(on: boolean) {
    setError(null);
    try {
      if (on && permission === "denied") {
        return Alert.alert("Alerts are off", "Allow notifications for LOOP in your iPhone settings.", [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => void Linking.openSettings() },
        ]);
      }
      if (on && permission !== "granted" && (await askForPush()) !== "granted") return refreshPermission();
      await updatePush.mutateAsync({ data: { push: on } });
      if (on) await registerThisDevice();
      refreshPermission();
    } catch (e) {
      setError(problemMessage(e));
    }
    await qc.invalidateQueries({ queryKey: getGetNotificationSettingsQueryKey() });
  }

  function consentRow(purpose: Purpose, first?: boolean) {
    const c = items.find((i) => i.purpose === purpose);
    if (!c) return null;
    return (
      <Row
        first={first}
        title={TITLES[purpose]}
        detail={c.wording}
        right={
          <Switch accessibilityLabel={c.wording} disabled={update.isPending} value={c.granted} trackColor={{ true: colours.lime }} onValueChange={(v) => toggle(c, v)} />
        }
      />
    );
  }

  function confirmSignOut() {
    Alert.alert("Sign out?", "This ends your session on this phone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void session.signOut() },
    ]);
  }

  return (
    <Page tab="profile" title="Settings & Account" subtitle="Control how LOOP contacts you and how your information is used." refreshing={consents.isRefetching} onRefresh={() => consents.refetch()}>
      {consents.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {consents.error ? <Text style={styles.error}>{problemMessage(consents.error)}</Text> : null}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}

      <Card label="NOTIFICATIONS">
        <Row
          first
          title="Push notifications"
          detail={permission === "denied" ? "Alerts are off in your iPhone settings." : "Availability alerts on this phone."}
          right={
            <Switch
              accessibilityLabel="Push notifications for availability"
              disabled={permission === null || pushSetting.isPending || updatePush.isPending}
              value={pushOn}
              trackColor={{ true: colours.lime }}
              onValueChange={(v) => void togglePush(v)}
            />
          }
        />
        {consentRow("OPERATIONAL_EMAIL")}
        <Text style={styles.muted}>Essential security and service messages may still be sent. Routine reminders are not sent by SMS.</Text>
      </Card>

      <Card label="PRIVACY & MARKETING">
        {consentRow("PARTNER_MARKETING", true)}
        {consentRow("LOOP_MARKETING")}
        {consentRow("PROFILE_VISIBILITY")}
        <Row title="Privacy notice" detail="How LOOP handles your personal information." action="View" onPress={() => openPage("/privacy")} />
        <Row title="Your data" detail="Pause your profile, get a copy of your data or delete your account." action="Manage" onPress={() => router.push("/privacy")} />
      </Card>

      <Card label="ACCOUNT & SECURITY">
        <Row first title="Sign-in" detail="Passwordless — verify your email with a one-time code." action="Details" onPress={() => setInfo("signin")} />
        <Row title="Account details" detail="To change your email address or mobile number, email support@join-loop.com." />
        <Row title="Sign out" detail="End your session on this device." action="Sign out" onPress={confirmSignOut} />
      </Card>

      <Card label="HELP">
        <Row first title="Help & support" detail="Questions about your profile, referrals or rewards?" action="Open" onPress={() => setInfo("help")} />
        <Row title="Terms & conditions" detail="LOOP contractor terms." action="View" onPress={() => openPage("/terms")} />
      </Card>

      <Sheet visible={info !== null} title={info ? INFO[info][0] : ""} onClose={() => setInfo(null)}>
        <Text style={styles.body}>{info ? INFO[info][1] : ""}</Text>
        <Button label="BACK TO SETTINGS" onPress={() => setInfo(null)} />
      </Sheet>
    </Page>
  );
}
