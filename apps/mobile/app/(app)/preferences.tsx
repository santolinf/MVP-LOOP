import { useState } from "react";
import { ActivityIndicator, Switch, Text, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetJoinProfileQueryKey,
  getGetProfileDetailsQueryKey,
  updateJoinProfile,
  updateProfileDetails,
  useGetJoinProfile,
  useGetProfileDetails,
  type JoinProfileDto,
  type ProfileDetailsDto,
} from "@loop/api-client";
import { preferenceProblems } from "@loop/domain";
import { IR35_OPTIONS, LOCATION_OPTIONS, LONDON_AREA_OPTIONS, TRAVEL_OPTIONS, WORK_PATTERN_OPTIONS } from "@loop/ui/preference-options";
import { problemMessage } from "../../src/api/problem";
import { config } from "../../src/app-context";
import { Button, LinkButton } from "../../src/components/button";
import { Choices } from "../../src/components/choices";
import { Page } from "../../src/components/page";
import { TextField } from "../../src/components/text-field";
import { fromStored, toDetails, toJoinProfile, type Answers } from "../../src/preferences/answers";
import { colours, styles } from "../../src/theme";

const YES_NO = [["yes", "Yes"], ["no", "No"]] as const;
const HYBRID_DAYS: readonly (readonly [string, string])[] = [["1", "1 day"], ["2", "2 days"], ["3", "3 days"], ["4", "4 days"]];
const one = <T,>(value: T | null): T[] => (value === null ? [] : [value]);

function Form({ joined, details }: { joined: JoinProfileDto; details: ProfileDetailsDto }) {
  const qc = useQueryClient();
  const [a, setA] = useState<Answers>(() => fromStored(joined, details));
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (over: Partial<Answers>) => setA((x) => ({ ...x, ...over }));
  const towns = [...a.otherPlaces, ...(joined.londonOther ? [joined.londonOther] : [])];

  async function save() {
    if (busy) return;
    const found = preferenceProblems(a);
    setProblems(found);
    if (found.length > 0) return;
    setError(null);
    setBusy(true);
    try {
      await updateJoinProfile(toJoinProfile(a, joined));
      await updateProfileDetails(toDetails(a, details));
      await Promise.all([qc.invalidateQueries({ queryKey: getGetJoinProfileQueryKey() }), qc.invalidateQueries({ queryKey: getGetProfileDetailsQueryKey() })]);
      router.back();
    } catch (e) {
      setError(problemMessage(e));
      setBusy(false);
    }
  }

  return (
    <>
      <Text style={styles.muted}>Saving preferences does not confirm your availability.</Text>
      <TextField label="Target day rate (£)" keyboardType="number-pad" value={a.targetRate} onChangeText={(t) => set({ targetRate: t })} />
      <TextField label="Minimum acceptable day rate (£)" keyboardType="number-pad" value={a.minRate} onChangeText={(t) => set({ minRate: t })} />
      <Choices label="IR35 preference" options={IR35_OPTIONS} selected={one(a.ir35)} onChange={([v]) => set({ ir35: v ?? null })} />
      <Choices label="Do you currently use an umbrella company?" options={YES_NO} selected={one(a.umbrella)} onChange={([v]) => set({ umbrella: v ?? null })} />
      {a.umbrella === "yes" ? <TextField label="Umbrella company name" maxLength={120} value={a.umbrellaProvider} onChangeText={(t) => set({ umbrellaProvider: t })} /> : null}
      <Choices
        label="Where would you consider working?"
        multiple
        options={LOCATION_OPTIONS}
        selected={a.locations}
        // Changed regions need confirming again.
        onChange={(locations) => set({ locations, locationsConfirmed: false })}
      />
      {a.locations.includes("LONDON") ? (
        <Choices label="Which areas of London?" multiple options={LONDON_AREA_OPTIONS} selected={a.londonAreas} onChange={(londonAreas) => set({ londonAreas })} />
      ) : null}
      <View style={styles.card}>
        <Text style={styles.muted}>Extra towns and London boroughs</Text>
        <Text style={styles.text}>{towns.length > 0 ? towns.join(", ") : "None added"}</Text>
        <LinkButton label="Edit on the website" onPress={() => void WebBrowser.openBrowserAsync(`${config.webBaseUrl}/my-loop/preferences`)} />
      </View>
      <View style={styles.row}>
        <Text style={[styles.text, styles.grow]}>I confirm these are the locations I would consider working</Text>
        <Switch accessibilityLabel="Confirm work locations" value={a.locationsConfirmed} onValueChange={(v) => set({ locationsConfirmed: v })} />
      </View>
      <Choices
        label="Would you consider fully remote contracts anywhere in the UK?"
        options={YES_NO}
        selected={one(a.remoteUk)}
        // As on the website, Yes also accepts remote work as a pattern.
        onChange={([v]) => set({ remoteUk: v ?? null, patterns: v === "yes" && !a.patterns.includes("REMOTE") ? [...a.patterns, "REMOTE"] : a.patterns })}
      />
      <Choices label="Would you consider occasional travel for client meetings?" options={TRAVEL_OPTIONS} selected={one(a.travel)} onChange={([v]) => set({ travel: v ?? null })} />
      <Choices label="Do you hold security clearance?" options={YES_NO} selected={one(a.clearance)} onChange={([v]) => set({ clearance: v ?? null })} />
      <Choices label="Work pattern preference" multiple options={WORK_PATTERN_OPTIONS} selected={a.patterns} onChange={(patterns) => set({ patterns })} />
      {a.patterns.includes("HYBRID") ? (
        <Choices label="Most on-site days per week for hybrid work" options={HYBRID_DAYS} selected={one(a.hybridDays || null)} onChange={([v]) => set({ hybridDays: v ?? "" })} />
      ) : null}
      {problems.map((p) => (
        <Text key={p} accessibilityLiveRegion="polite" style={styles.error}>{p}</Text>
      ))}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <Button label="Save preferences" disabled={busy} onPress={() => void save()} />
    </>
  );
}

export default function Preferences() {
  const joined = useGetJoinProfile();
  const details = useGetProfileDetails();
  const failed = joined.error ?? details.error;

  return (
    <Page tab="profile" header="back" title="Preferences" subtitle="Where, how and at what rate you want to work.">
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}
      {joined.data && details.data ? (
        <Form joined={joined.data.data} details={details.data.data} />
      ) : failed ? null : (
        <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" />
      )}
    </Page>
  );
}
