import { Redirect, Stack } from "expo-router";
import { useSessionStatus } from "../../src/app-context";
import { PushAlerts } from "../../src/components/push-alerts";
import { colours } from "../../src/theme";

export default function AppLayout() {
  if (useSessionStatus() !== "signedIn") return <Redirect href="/sign-in" />;
  // No slide between screens: each one draws the same header and bottom tabs, so sections swap like tabs.
  return (
    <>
      <Stack screenOptions={{ headerShown: false, animation: "fade", contentStyle: { backgroundColor: colours.bg } }} />
      <PushAlerts />
    </>
  );
}
