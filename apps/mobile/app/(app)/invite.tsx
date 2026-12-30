import { useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, Text, View } from "react-native";
import QRCode from "qrcode";
import { useGetFoundingStatus, useGetReferralLink, useListReferrals } from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { Button } from "../../src/components/button";
import { Card, Progress } from "../../src/components/kit";
import { Page, useToast } from "../../src/components/page";
import { taggedLink } from "../../src/invite-link";
import { copyInvite, shareInvite } from "../../src/referrals";
import { colours, styles } from "../../src/theme";

/** Drawn with plain views, so no drawing library is needed. */
function Qr({ value, size }: { value: string; size: number }) {
  const rows = useMemo(() => {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
    return Array.from({ length: modules.size }, (_, y) => Array.from({ length: modules.size }, (_, x) => Boolean(modules.get(y, x))));
  }, [value]);
  const cell = Math.floor(size / rows.length);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Your referral QR code" style={styles.qr}>
      {rows.map((row, y) => (
        <View key={y} style={{ flexDirection: "row" }}>
          {row.map((dark, x) => (
            <View key={x} style={{ width: cell, height: cell, backgroundColor: dark ? "#000000" : "#ffffff" }} />
          ))}
        </View>
      ))}
    </View>
  );
}

export default function Invite() {
  const link = useGetReferralLink();
  const referrals = useListReferrals();
  const founding = useGetFoundingStatus();
  const [toast, showToast] = useToast();
  const [full, setFull] = useState(false);
  const url = link.data?.data.url;
  const count = referrals.data?.data.lifetimeCount;
  const status = founding.data?.data;
  const failed = link.error ?? referrals.error ?? founding.error;

  return (
    <Page
      tab="invite"
      header="home"
      title="Invite a Contractor"
      subtitle="Help build LOOP. Share in what we build. Invite as many UK IT contractors as you like — Founding Membership, available once agencies are integrated, needs at least five contractors and two individual IT recruiters."
      toast={toast}
      refreshing={referrals.isRefetching}
      onRefresh={() => Promise.all([link.refetch(), referrals.refetch(), founding.refetch()])}
    >
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}
      {link.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
      <Card label="YOUR NETWORK">
        {count === undefined ? null : (
          <View style={styles.count}>
            <Text style={styles.big}>{count}</Text>
            <Text style={styles.body}>successful introductions</Text>
          </View>
        )}
        {status ? (
          status.registeredReferrals >= status.required ? (
            <Text style={styles.lime}>✓ Founding contractor introductions achieved. Your introduction count keeps growing.</Text>
          ) : (
            <>
              <Progress filled={status.registeredReferrals} total={status.required} />
              <Text style={styles.muted}>{status.required - status.registeredReferrals} more towards your Founding contractor introductions.</Text>
            </>
          )
        ) : null}
      </Card>

      <Card label="SHARE YOUR INTRODUCTION LINK">
        <Text style={styles.headline}>Bring someone into the LOOP.</Text>
        <Text style={styles.body}>
          Share your personal link. Your friend confirms you as their introducer when they register. Introduce a contractor to LOOP and you’ll each receive
          £50 once they’ve completed six verified months on their first qualifying contract through a recruiter or consultancy using LOOP. Extensions on
          the same assignment count towards the six months. Radar contracts do not qualify.
        </Text>
        <Button label="↗  INVITE A CONTRACTOR" disabled={!url} onPress={() => (url ? void shareInvite(url) : undefined)} />
        <Button secondary label="COPY PERSONAL LINK" disabled={!url} onPress={() => (url ? void copyInvite(url).then(() => showToast("Personal link copied")) : undefined)} />
        {url ? (
          <Text selectable style={[styles.input, styles.muted]}>
            {url}
          </Text>
        ) : null}
      </Card>

      {url ? (
        <Card label="YOUR QR CODE">
          <Text style={styles.body}>Let someone scan your code. It opens the same website registration link, not the app store.</Text>
          <Qr value={taggedLink(url, "qr")} size={180} />
          <Button secondary label="SHOW QR CODE FULL SIZE" onPress={() => setFull(true)} />
          <Text style={styles.muted}>The person registering confirms their introducer during sign-up. The same referral record is used for links and QR codes.</Text>
          <Modal visible={full} transparent animationType="fade" onRequestClose={() => setFull(false)}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close QR code" onPress={() => setFull(false)} style={[styles.backdrop, { justifyContent: "center" }]}>
              <Qr value={taggedLink(url, "qr")} size={300} />
            </Pressable>
          </Modal>
        </Card>
      ) : null}

      <Card label="KEEP GROWING">
        <Text style={styles.body}>Your successful introduction total keeps increasing beyond five. The Founding referral milestone doesn&apos;t stop you inviting more contractors.</Text>
        <Text style={styles.muted}>Only genuine, completed registrations count. Founding status also requires the other programme conditions.</Text>
      </Card>
    </Page>
  );
}
