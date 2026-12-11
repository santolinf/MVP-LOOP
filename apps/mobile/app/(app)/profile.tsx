import { ActivityIndicator, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useGetJoinProfile, useGetManualProfile, useListCvVersions } from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { config } from "../../src/app-context";
import { formatDay, toIsoDay } from "../../src/availability/dates";
import { LinkButton } from "../../src/components/button";
import { Screen } from "../../src/components/screen";
import { colours, styles } from "../../src/theme";

const web = (path: string) => void WebBrowser.openBrowserAsync(`${config.webBaseUrl}${path}`);

function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <View>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.text}>{value || "Not added"}</Text>
    </View>
  );
}

/** Read only: the profile and CV are edited on the website. */
export default function Profile() {
  const joined = useGetJoinProfile();
  const manual = useGetManualProfile();
  const cv = useListCvVersions();
  const failed = joined.error ?? manual.error ?? cv.error;
  const j = joined.data?.data;
  const m = manual.data?.data;
  const latest = [...(cv.data?.data.items ?? [])].sort((a, b) => b.versionNumber - a.versionNumber)[0];

  return (
    <Screen
      title="Profile and CV"
      refreshing={joined.isRefetching || manual.isRefetching || cv.isRefetching}
      onRefresh={() => Promise.all([joined.refetch(), manual.refetch(), cv.refetch()])}
    >
      {joined.isPending || manual.isPending || cv.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}
      {j && m ? (
        <View style={styles.card}>
          <Fact label="Professional title" value={j.title ?? m.headline} />
          <Fact label="Home town" value={j.location} />
          <Fact label="Preferred roles" value={j.preferredRoles.join(", ")} />
          <Fact label="Skills" value={m.skills.join(", ")} />
          <LinkButton label="Edit profile on the website" onPress={() => web("/my-loop/edit")} />
        </View>
      ) : null}
      {cv.data ? (
        <View style={styles.card}>
          <Fact label="CV" value={latest ? `Version ${latest.versionNumber}, uploaded ${formatDay(toIsoDay(new Date(latest.createdAt)))}` : null} />
          <LinkButton label="Manage CV on the website" onPress={() => web("/my-loop/cv")} />
        </View>
      ) : null}
    </Screen>
  );
}
