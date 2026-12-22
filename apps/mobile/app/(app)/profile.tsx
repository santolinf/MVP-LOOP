import { useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetJoinProfileQueryKey,
  getGetManualProfileQueryKey,
  getGetProfileDetailsQueryKey,
  getJoinProfile,
  updateJoinProfile,
  updateManualProfile,
  updateProfileDetails,
  useGetJoinProfile,
  useGetManualProfile,
  useGetMe,
  useGetMyPhoto,
  useGetProfileDetails,
  type JoinProfileDto,
  type ManualProfileDto,
  type ProfileDetailsDto,
} from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { config } from "../../src/app-context";
import { Button } from "../../src/components/button";
import { Choices } from "../../src/components/choices";
import { Card, Pill, Row, Sheet } from "../../src/components/kit";
import { Page, useToast } from "../../src/components/page";
import { noticeLine } from "../../src/availability/notice";
import { TextField } from "../../src/components/text-field";
import { colours, styles } from "../../src/theme";

type Section = "roles" | "skills" | "clearance" | "contact";

const TITLES: Record<Section, string> = {
  roles: "Edit primary roles",
  skills: "Edit skills",
  clearance: "Edit security clearance",
  contact: "Edit LinkedIn",
};
const IR35 = { INSIDE: "Inside IR35", OUTSIDE: "Outside IR35", EITHER: "Inside or outside IR35", UNSURE: "IR35 unsure" } as const;
const PATTERNS = { REMOTE: "Remote", HYBRID: "Hybrid", ONSITE: "On-site" } as const;
const YES_NO = [["YES", "Yes"], ["NO", "No"]] as const;

const list = (text: string) => [...new Set(text.split(",").map((s) => s.trim()).filter(Boolean))];
const pounds = (pence: number | null) => (pence ? `£${Math.round(pence / 100)}` : null);

interface EditProps {
  section: Section;
  joined: JoinProfileDto;
  manual: ManualProfileDto;
  details: ProfileDetailsDto;
  onSaved: () => void;
  onCancel: () => void;
}

/** Each save sends the whole stored record with one part changed, as the endpoints require. */
function Edit({ section, joined, manual, details, onSaved, onCancel }: EditProps) {
  const qc = useQueryClient();
  const [text, setText] = useState(() =>
    section === "roles" ? joined.preferredRoles.join(", ") : section === "skills" ? manual.skills.join(", ") : section === "contact" ? (joined.linkedinUrl ?? "") : "",
  );
  const [clearance, setClearance] = useState(details.securityClearance);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    if (section === "roles" && list(text).length > 3) return setError("Choose up to three primary roles.");
    setError(null);
    setBusy(true);
    try {
      if (section === "roles" || section === "contact") {
        const stored = (await getJoinProfile()).data as JoinProfileDto;
        await updateJoinProfile(section === "roles" ? { ...stored, preferredRoles: list(text) } : { ...stored, linkedinUrl: (text.trim() || null) as string });
        await qc.invalidateQueries({ queryKey: getGetJoinProfileQueryKey() });
      } else if (section === "skills") {
        await updateManualProfile({ ...manual, skills: list(text) });
        await qc.invalidateQueries({ queryKey: getGetManualProfileQueryKey() });
      } else {
        await updateProfileDetails({ ...details, securityClearance: clearance });
        await qc.invalidateQueries({ queryKey: getGetProfileDetailsQueryKey() });
      }
      onSaved();
    } catch (e) {
      setError(problemMessage(e));
      setBusy(false);
    }
  }

  return (
    <>
      <Text style={styles.body}>Update only what has changed. Your availability is managed separately on Home.</Text>
      {section === "clearance" ? (
        <Choices label="Security clearance" options={YES_NO} selected={clearance === "YES" || clearance === "NO" ? [clearance] : []} onChange={([v]) => setClearance(v ?? null)} />
      ) : (
        <TextField
          label={section === "roles" ? "Primary roles (up to three, comma separated)" : section === "skills" ? "Key skills (comma separated)" : "LinkedIn profile"}
          value={text}
          onChangeText={setText}
          multiline={section === "skills"}
          autoCapitalize={section === "contact" ? "none" : "words"}
          keyboardType={section === "contact" ? "url" : "default"}
          autoCorrect={false}
        />
      )}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <Button label="SAVE CHANGES" disabled={busy} onPress={() => void save()} />
      <Button secondary label="CANCEL" disabled={busy} onPress={onCancel} />
    </>
  );
}

export default function Profile() {
  const me = useGetMe();
  const joined = useGetJoinProfile();
  const manual = useGetManualProfile();
  const details = useGetProfileDetails();
  const photo = useGetMyPhoto();
  const [editing, setEditing] = useState<Section | null>(null);
  const [toast, showToast] = useToast();
  const failed = me.error ?? joined.error ?? manual.error ?? details.error;
  const who = me.data?.data;
  const j = joined.data?.data;
  const m = manual.data?.data;
  const d = details.data?.data;

  const name = [who?.firstName, who?.lastName].filter(Boolean).join(" ");
  const initials = `${who?.firstName?.[0] ?? ""}${who?.lastName?.[0] ?? ""}`.toUpperCase();
  const photoUrl = photo.data?.data.url;
  const location = j ? [j.location, j.workPatterns.map((p) => PATTERNS[p]).join(" / "), j.remoteUk ? "Remote UK" : null].filter(Boolean).join(" · ") : "";
  const rates = j
    ? [pounds(j.minDayRatePence) ? `${pounds(j.minDayRatePence)} minimum` : null, pounds(j.targetDayRatePence) ? `${pounds(j.targetDayRatePence)} target` : null, d?.ir35Status ? IR35[d.ir35Status] : null]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <Page
      tab="profile"
      title="My Profile"
      subtitle="Your professional details, always easy to update."
      toast={toast}
      refreshing={joined.isRefetching || manual.isRefetching}
      onRefresh={() => Promise.all([me.refetch(), joined.refetch(), manual.refetch(), details.refetch(), photo.refetch()])}
    >
      {me.isPending || joined.isPending || manual.isPending || details.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}

      {who && j && m && d ? (
        <>
          <Card>
            <View style={styles.row}>
              <View style={styles.avatar}>
                {photoUrl ? <Image accessibilityLabel="Profile photograph" source={{ uri: photoUrl }} style={styles.avatarImage} /> : <Text style={styles.avatarText}>{initials}</Text>}
              </View>
              <View style={styles.grow}>
                <Text style={styles.name}>{name || "Your name"}</Text>
                <Text style={styles.muted}>{[m.headline || j.title, j.location].filter(Boolean).join(" · ") || "Add your role and location"}</Text>
              </View>
            </View>
            <Pill text={who.live ? (who.paused ? "Profile paused" : "✓ Profile active") : "Not LIVE yet"} />
          </Card>

          <Card label="PROFESSIONAL PROFILE">
            <Row first title="Primary roles" detail={j.preferredRoles.join(", ") || "Not added"} action="Edit" onPress={() => setEditing("roles")} />
            <Row
              title="Key skills"
              detail={
                m.skills.length > 0 ? (
                  <View style={styles.chips}>
                    {m.skills.map((s) => (
                      <View key={s} style={styles.chip}>
                        <Text style={styles.chipText}>{s}</Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  "Not added"
                )
              }
              action="Edit"
              onPress={() => setEditing("skills")}
            />
            <Row title="Location & work preferences" detail={location || "Not added"} action="Edit" onPress={() => router.push("/preferences")} />
            <Row title="Day rate & IR35" detail={rates || "Not added"} action="Edit" onPress={() => router.push("/preferences")} />
            {who.employment === "PERMANENT" ? (
              <Row title="Notice period & start date" detail={noticeLine(j)} action="Edit" onPress={() => router.push("/availability")} />
            ) : null}
            <Row title="Security clearance" detail={d.securityClearance === "YES" ? "Yes" : d.securityClearance === "NO" ? "No" : "Not answered"} action="Edit" onPress={() => setEditing("clearance")} />
          </Card>

          <Card label="EXPERIENCE & CV">
            <Row first title="Work experience" detail="Update assignments without replacing your CV." action="View" onPress={() => router.push("/experience")} />
            <Row title="My CV" detail="View or replace your latest CV." action="View" onPress={() => router.push("/cv")} />
          </Card>

          <Card label="PERSONAL DETAILS">
            <Row first title="LinkedIn" detail={j.linkedinUrl || "Not added"} action="Edit" onPress={() => setEditing("contact")} />
            <Row
              title="Photo"
              detail="Optional — your initials appear if none is added. Changed on the website."
              action="Edit"
              onPress={() => void WebBrowser.openBrowserAsync(`${config.webBaseUrl}/my-loop/profile`)}
            />
          </Card>

          <Card label="MORE">
            <Row first title="Founding & rewards" detail="View your introductions and eligibility." action="View" onPress={() => router.push("/founding")} />
            <Row title="Settings & account" detail="Notifications, privacy and help." action="View" onPress={() => router.push("/settings")} />
          </Card>

          <Sheet visible={editing !== null} title={editing ? TITLES[editing] : ""} onClose={() => setEditing(null)}>
            {editing ? (
              <Edit
                section={editing}
                joined={j}
                manual={m}
                details={d}
                onSaved={() => {
                  setEditing(null);
                  showToast("Profile changes saved");
                }}
                onCancel={() => setEditing(null)}
              />
            ) : null}
          </Sheet>
        </>
      ) : null}
    </Page>
  );
}
