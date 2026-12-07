import { Redirect, Stack } from "expo-router";
import { useSessionStatus } from "../../src/app-context";

export default function AppLayout() {
  if (useSessionStatus() !== "signedIn") return <Redirect href="/sign-in" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
