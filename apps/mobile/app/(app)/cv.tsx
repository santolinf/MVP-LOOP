import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import { router } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as WebBrowser from "expo-web-browser";
import { useQueryClient } from "@tanstack/react-query";
import {
  completeCvUpload,
  downloadCvUpload,
  getGetMeQueryKey,
  getListCvChangesQueryKey,
  getListCvVersionsQueryKey,
  presignCvUpload,
  useDeleteMyCv,
  useGetMe,
  useListCvChanges,
  useListCvVersions,
  useResolveCvChange,
  type CvChangeListDtoItemsItem,
} from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { formatDay, toIsoDay } from "../../src/availability/dates";
import { Button } from "../../src/components/button";
import { Card, Pill } from "../../src/components/kit";
import { Page } from "../../src/components/page";
import { CV_TYPES, checkCv } from "../../src/cv";
import { colours, styles } from "../../src/theme";

const KEY_LABELS: Record<string, string> = {
  headline: "Headline",
  fullName: "Name",
  currentRole: "Current role",
  previousRole: "Previous role",
  skill: "Skill",
  location: "Location",
  yearsExperience: "Years of experience",
  summary: "Summary",
  roleDates: "Role dates",
  clearance: "Security clearance",
};

interface Picked {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
}

function Change({ change }: { change: CvChangeListDtoItemsItem }) {
  const qc = useQueryClient();
  const resolve = useResolveCvChange();
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "ACCEPT" | "REJECT") {
    setError(null);
    try {
      await resolve.mutateAsync({ changeId: change.id, data: { decision } });
      await Promise.all([qc.invalidateQueries({ queryKey: getListCvChangesQueryKey() }), qc.invalidateQueries({ queryKey: getListCvVersionsQueryKey() })]);
    } catch (e) {
      setError(problemMessage(e));
    }
  }

  return (
    <View style={styles.divided}>
      <Text style={styles.strong}>
        {KEY_LABELS[change.key] ?? change.key} · {change.kind === "ADDED" ? "New" : change.kind === "REMOVED" ? "Not on new CV" : "Changed"}
      </Text>
      {change.previousValue !== null ? <Text style={styles.muted}>Your confirmed profile: {change.previousValue}</Text> : null}
      {change.proposedValue !== null ? <Text style={styles.text}>Your new CV: {change.proposedValue}</Text> : null}
      {change.proposedExcerpt ? <Text style={styles.muted}>From your CV: “{change.proposedExcerpt}”</Text> : null}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <Button label={change.kind === "REMOVED" ? "REMOVE FROM MY PROFILE" : "USE THE NEW CV’S VALUE"} disabled={resolve.isPending} onPress={() => void decide("ACCEPT")} />
      <Button secondary label="KEEP WHAT I HAVE" disabled={resolve.isPending} onPress={() => void decide("REJECT")} />
    </View>
  );
}

export default function Cv() {
  const qc = useQueryClient();
  const me = useGetMe();
  const versions = useListCvVersions();
  // Extraction runs in the background, so poll for a minute after an upload.
  const [watching, setWatching] = useState(false);
  const changes = useListCvChanges({ query: { refetchInterval: watching ? 4000 : false } });
  const remove = useDeleteMyCv();
  const [file, setFile] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const items = [...(versions.data?.data.items ?? [])].sort((a, b) => b.versionNumber - a.versionNumber);
  const latest = items[0];
  const pending = changes.data?.data.items ?? [];
  const reload = () => Promise.all([qc.invalidateQueries({ queryKey: getListCvVersionsQueryKey() }), qc.invalidateQueries({ queryKey: getListCvChangesQueryKey() })]);

  useEffect(() => {
    if (!watching) return;
    const timer = setTimeout(() => setWatching(false), 60_000);
    return () => clearTimeout(timer);
  }, [watching]);

  async function choose() {
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({ type: Object.values(CV_TYPES), copyToCacheDirectory: true });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return;
    const check = checkCv(asset.name, asset.size);
    if (!check.ok) return setError(check.problem);
    setFile({ uri: asset.uri, name: asset.name, size: asset.size ?? 0, mimeType: check.mimeType });
  }

  async function upload() {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const signed = (await presignCvUpload({ mimeType: file.mimeType, sizeBytes: file.size })).data;
      if (!("uploadUrl" in signed)) throw new Error("presign failed");
      const body = await (await fetch(file.uri)).blob();
      const put = await fetch(signed.uploadUrl, { method: signed.method, headers: signed.headers as Record<string, string>, body });
      if (!put.ok) throw new Error("upload failed");
      const done = (await completeCvUpload(signed.uploadId)).data;
      if ("status" in done && done.status === "REJECTED") return setError(("message" in done && done.message) || "We couldn’t accept that file. Please choose another CV.");
      setFile(null);
      setWatching(true);
      await reload();
    } catch {
      setError("We couldn’t upload your CV. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function view(uploadId: string) {
    setError(null);
    try {
      const { data } = await downloadCvUpload(uploadId);
      if ("url" in data) await WebBrowser.openBrowserAsync(data.url);
    } catch (e) {
      setError(problemMessage(e));
    }
  }

  function confirmDelete() {
    const offLive = me.data?.data.live ? " Your profile will stop being LIVE until you add a new CV. To swap CVs and stay LIVE, replace your CV instead." : "";
    Alert.alert("Delete your CV?", `This deletes your CV files, all earlier versions and anything we suggested from them. Details you have confirmed stay on your profile.${offLive}`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          setError(null);
          void remove
            .mutateAsync()
            // Deleting can take them off LIVE, so the profile status is read again too.
            .then(() => Promise.all([reload(), qc.invalidateQueries({ queryKey: getGetMeQueryKey() })]))
            .catch((e: unknown) => setError(problemMessage(e)));
        },
      },
    ]);
  }

  return (
    <Page tab="profile" header="home" back="My Profile" title="My CV" subtitle="Your original CV is retained. Updating it is optional." refreshing={versions.isRefetching} onRefresh={reload}>
      <Card label="YOUR CV">
        {versions.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
        {versions.error ? <Text style={styles.error}>{problemMessage(versions.error)}</Text> : null}
        {me.data?.data.live ? <Pill text="✓ Profile LIVE" /> : null}
        {latest ? (
          <>
            <Text style={styles.headline}>Current CV</Text>
            <Text style={styles.muted}>
              Version {latest.versionNumber} · added {formatDay(toIsoDay(new Date(latest.createdAt)))}
            </Text>
          </>
        ) : versions.data ? (
          <Text style={styles.muted}>No CV on file.</Text>
        ) : null}
        <Text style={styles.muted}>Your existing structured LOOP profile remains in place unless you approve changes.</Text>
        {latest ? (
          <>
            <Button secondary label="VIEW CURRENT CV" onPress={() => void view(latest.uploadId)} />
            <Button secondary label="DELETE MY CV" disabled={remove.isPending} onPress={confirmDelete} />
          </>
        ) : null}
      </Card>

      <Card label="REPLACE CV (OPTIONAL)">
        <Text style={styles.muted}>
          Choose a newer PDF or Word CV. LOOP will analyse it automatically, compare it with your confirmed profile, and ask you to approve any material
          changes.
        </Text>
        <Button secondary label={file ? "CHOOSE A DIFFERENT FILE" : "CHOOSE A FILE"} disabled={busy} onPress={() => void choose()} />
        <Text style={styles.text}>{file ? file.name : "No file chosen"}</Text>
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        <Button label={busy ? "UPLOADING…" : "ANALYSE NEW CV"} disabled={!file || busy} onPress={() => void upload()} />
        <Text style={styles.muted}>Your previous CV versions are preserved.</Text>
      </Card>

      {pending.length > 0 || watching ? (
        <Card label="REVIEW BEFORE APPLYING">
          {pending.length === 0 ? <Text style={styles.muted}>Reading your new CV. Differences will appear here.</Text> : null}
          {pending.map((c) => (
            <Change key={c.id} change={c} />
          ))}
        </Card>
      ) : null}

      <Card label="OTHER WAYS TO UPDATE">
        <Text style={styles.muted}>Finished a contract or started a new one? Add your latest assignment without uploading another CV.</Text>
        <Button secondary label="UPDATE WORK EXPERIENCE →" onPress={() => router.push("/experience")} />
      </Card>
    </Page>
  );
}
