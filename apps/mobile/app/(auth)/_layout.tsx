import { Redirect, Stack } from "expo-router";
import { useSessionStatus } from "../../src/app-context";

export default function AuthLayout() {
  if (useSessionStatus() === "signedIn") return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
