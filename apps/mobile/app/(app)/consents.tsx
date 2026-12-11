import { useState } from "react";
import { ActivityIndicator, Alert, Switch, Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { getGetConsentsQueryKey, getGetMeQueryKey, useGetConsents, useGetMe, useUpdateConsents, type ConsentListDtoItemsItem } from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { Screen } from "../../src/components/screen";
import { colours, styles } from "../../src/theme";

export default function Consents() {
  const qc = useQueryClient();
  const consents = useGetConsents();
  const me = useGetMe();
  const update = useUpdateConsents();
  const [error, setError] = useState<string | null>(null);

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

  return (
    <Screen title="Emails and consents" refreshing={consents.isRefetching} onRefresh={() => consents.refetch()}>
      {consents.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {consents.error ? <Text style={styles.error}>{problemMessage(consents.error)}</Text> : null}
      {consents.data?.data.items.map((c) => (
        <View key={c.purpose} style={[styles.card, styles.row]}>
          <View style={styles.grow}>
            <Text style={styles.text}>{c.wording}</Text>
            <Text style={styles.muted}>{c.required ? "Needed to be LIVE" : "Optional"}</Text>
          </View>
          <Switch accessibilityLabel={c.wording} disabled={update.isPending} value={c.granted} onValueChange={(v) => toggle(c, v)} />
        </View>
      ))}
      <Text style={styles.muted}>Service and security emails, such as sign-in codes, are always sent.</Text>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </Screen>
  );
}
