import { useState } from "react";
import { ActivityIndicator, Alert, Share, Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  exportMyData,
  getGetMeQueryKey,
  useDeleteMyAccount,
  useGetMe,
  usePauseProfile,
  useRequestDeleteAccountCode,
  useUnpauseProfile,
} from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { session } from "../../src/app-context";
import { Button } from "../../src/components/button";
import { Page } from "../../src/components/page";
import { TextField } from "../../src/components/text-field";
import { colours, styles } from "../../src/theme";

const statusOf = (e: unknown): number | undefined => (typeof e === "object" && e !== null ? (e as { status?: number }).status : undefined);

function Visibility() {
  const qc = useQueryClient();
  const me = useGetMe();
  const pause = usePauseProfile();
  const unpause = useUnpauseProfile();
  const [error, setError] = useState<string | null>(null);
  const data = me.data?.data;
  const busy = pause.isPending || unpause.isPending;

  async function change(pausing: boolean) {
    setError(null);
    try {
      await (pausing ? pause : unpause).mutateAsync();
      await qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
    } catch (e) {
      setError(problemMessage(e));
    }
  }

  if (!data) return me.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null;
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.text}>Visibility</Text>
      {data.live ? (
        <>
          <Text style={styles.muted}>
            {data.paused
              ? "Your profile is paused: hidden from search, but still LIVE. Unpause when you want to be found again."
              : "Your profile is LIVE. Pause it to hide it from search without losing anything."}
          </Text>
          <Button label={data.paused ? "Unpause my profile" : "Pause my profile"} disabled={busy} onPress={() => void change(!data.paused)} />
        </>
      ) : (
        <Text style={styles.muted}>Your profile isn&apos;t LIVE, so there is nothing to pause.</Text>
      )}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function Export() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function share() {
    setError(null);
    setBusy(true);
    try {
      const res = await exportMyData();
      await Share.share({ title: "My LOOP data", message: JSON.stringify(res.data, null, 2) });
    } catch (e) {
      setError(problemMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.text}>Your data</Text>
      <Text style={styles.muted}>Everything we hold about you, as text you can save or send from the share sheet.</Text>
      <Button label="Export my data" disabled={busy} onPress={() => void share()} />
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function DeleteAccount() {
  const requestCode = useRequestDeleteAccountCode();
  const del = useDeleteMyAccount();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ready = typed === "DELETE" && /^\d{4,10}$/.test(code.trim()) && !del.isPending;

  async function sendCode() {
    setError(null);
    try {
      await requestCode.mutateAsync();
      setSent(true);
    } catch (e) {
      setError(statusOf(e) === 429 ? "We sent a code very recently. Use that one, or wait a minute and ask for a new one." : problemMessage(e));
    }
  }

  async function erase() {
    setError(null);
    try {
      await del.mutateAsync({ data: { confirm: true, code: code.trim() } });
    } catch (e) {
      setError(statusOf(e) === 403 ? "That code didn't work. Check it and try again, or ask for a new one." : problemMessage(e));
      return;
    }
    // The server has ended every session; this clears the sign-in on this phone and returns to sign-in.
    await session.signOut();
  }

  function confirmErase() {
    Alert.alert("Delete your account?", "This removes your profile, CVs and details, signs you out everywhere and can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void erase() },
    ]);
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.text}>Delete my account</Text>
      <Text style={styles.muted}>
        This removes your profile, CVs and details, signs you out everywhere and can&apos;t be undone. We email a one-time code to confirm it&apos;s you.
      </Text>
      <Button label={sent ? "Send a new code" : "Email me a code"} disabled={requestCode.isPending} onPress={() => void sendCode()} />
      {sent ? <TextField label="Code from your email" value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" /> : null}
      {sent ? <TextField label="Type DELETE to confirm" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} /> : null}
      {sent ? <Button label="Delete my account" disabled={!ready} onPress={confirmErase} /> : null}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export default function Privacy() {
  return (
    <Page tab="profile" header="back" title="Privacy and your data" subtitle="Your visibility, your copy and your account.">
      <Visibility />
      <Export />
      <DeleteAccount />
    </Page>
  );
}
