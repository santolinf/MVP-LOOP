import { useState } from "react";
import { KeyboardAvoidingView, Text, TextInput } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useRequestOtp } from "@loop/api-client";
import { OtpRequestSchema } from "@loop/contracts";
import { problemMessage } from "../../src/api/problem";
import { config } from "../../src/app-context";
import { BrandLogo } from "../../src/components/brand-logo";
import { Button, LinkButton } from "../../src/components/button";
import { colours, styles } from "../../src/theme";

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const request = useRequestOtp();

  async function submit() {
    setError(null);
    const input = OtpRequestSchema.safeParse({ email, purpose: "SIGN_IN", clientType: "MOBILE_APP" });
    if (!input.success) return setError("Enter a valid email address.");
    try {
      const { data } = await request.mutateAsync({ data: input.data });
      router.push({
        pathname: "/verify",
        params: { email: input.data.email, expiresIn: String(data.expiresInSeconds), resendAfter: String(data.resendAfterSeconds) },
      });
    } catch (e) {
      // Refused as too soon, not as wrong: an unused code, perhaps asked for on the website, still works.
      if ((e as { status?: number }).status === 429) {
        return router.push({ pathname: "/verify", params: { email: input.data.email, held: "1" } });
      }
      setError(problemMessage(e));
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <BrandLogo />
      <Text accessibilityRole="header" style={styles.title}>Sign in to LOOP</Text>
      <Text style={styles.muted}>We&apos;ll email you a sign-in code.</Text>
      <TextInput
        accessibilityLabel="Email address"
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        onChangeText={setEmail}
        onSubmitEditing={() => void submit()}
        placeholder="Email address"
        placeholderTextColor={colours.muted}
        style={styles.input}
        textContentType="emailAddress"
        value={email}
      />
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <Button label="Email me a code" disabled={request.isPending} onPress={() => void submit()} />
      <LinkButton label="New to LOOP?" onPress={() => void WebBrowser.openBrowserAsync(`${config.webBaseUrl}/join`)} />
    </KeyboardAvoidingView>
  );
}
