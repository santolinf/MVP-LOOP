import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Text, TextInput } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useRequestOtp, useVerifyOtp } from "@loop/api-client";
import { OtpVerifySchema } from "@loop/contracts";
import { problemMessage } from "../../src/api/problem";
import { session } from "../../src/app-context";
import { registerThisDevice } from "../../src/push";
import { Button, LinkButton } from "../../src/components/button";
import { colours, styles } from "../../src/theme";

export default function Verify() {
  const params = useLocalSearchParams<{ email: string; expiresIn?: string; resendAfter?: string; held?: string }>();
  const [held, setHeld] = useState(params.held === "1");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(Number(params.resendAfter) || 60);
  const [expiresIn, setExpiresIn] = useState(Number(params.expiresIn) || 600);
  const verify = useVerifyOtp();
  const resend = useRequestOtp();

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function submit() {
    setError(null);
    const input = OtpVerifySchema.safeParse({ email: params.email, code: code.trim(), purpose: "SIGN_IN", clientType: "MOBILE_APP" });
    if (!input.success) return setError("Enter the code from the email.");
    try {
      const { data } = await verify.mutateAsync({ data: input.data });
      if (!data.accessToken || !data.refreshToken) return setError("Sign-in failed. Please try again.");
      await session.signIn({ accessToken: data.accessToken, refreshToken: data.refreshToken });
      void registerThisDevice();
    } catch (e) {
      setError(problemMessage(e));
    }
  }

  async function sendAgain() {
    setError(null);
    try {
      const { data } = await resend.mutateAsync({ data: { email: params.email, purpose: "SIGN_IN", clientType: "MOBILE_APP" } });
      setHeld(false);
      setWait(data.resendAfterSeconds);
      setExpiresIn(data.expiresInSeconds);
    } catch (e) {
      setError(problemMessage(e));
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>Enter your code</Text>
      <Text style={styles.muted}>
        {held
          ? `We haven't sent a new code, because one was asked for ${params.email} very recently. If you have one you haven't used, enter it below.`
          : `If ${params.email} has a LOOP account, a code is on its way. It lasts ${Math.round(expiresIn / 60)} minutes.`}
      </Text>
      <TextInput
        accessibilityLabel="Sign-in code"
        autoComplete="one-time-code"
        keyboardType="number-pad"
        maxLength={10}
        onChangeText={setCode}
        placeholder="Code"
        placeholderTextColor={colours.muted}
        style={styles.input}
        textContentType="oneTimeCode"
        value={code}
      />
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <Button label="Sign in" disabled={verify.isPending} onPress={() => void submit()} />
      <LinkButton label={wait > 0 ? `Resend code in ${wait}s` : "Resend code"} disabled={wait > 0 || resend.isPending} onPress={() => void sendAgain()} />
      <LinkButton label="Use a different email" onPress={() => router.back()} />
    </KeyboardAvoidingView>
  );
}
