import { useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { router } from "expo-router";
import * as Crypto from "expo-crypto";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetJoinProfileQueryKey,
  getGetMeQueryKey,
  getListNotificationsQueryKey,
  getJoinProfile,
  updateJoinProfile,
  useConfirmAvailability,
  useGetJoinProfile,
  useGetMe,
  type JoinProfileDto,
  type MeDto,
} from "@loop/api-client";
import { MAX_FUTURE_DATE_DAYS, addLondonDays } from "@loop/domain";
import { noticePatch, savedNotice, type NoticeValue } from "@loop/ui/notice-options";
import { problemMessage } from "../../src/api/problem";
import { formatLongDay } from "../../src/availability/dates";
import { endDatePassed, formProblem, stillGreyNotice, toRequest, type FormValues, type Situation } from "../../src/availability/situation";
import { Button } from "../../src/components/button";
import { ConfirmButton } from "../../src/components/confirm-button";
import { DateField } from "../../src/components/date-field";
import { ActionRow, Card } from "../../src/components/kit";
import { Page } from "../../src/components/page";
import { NoticeFields } from "../../src/components/notice-fields";
import { NoticeSummary } from "../../src/components/notice-summary";
import { StatusSummary } from "../../src/components/status";
import { colours, styles } from "../../src/theme";

type Change = "extend" | "early" | "finished" | "new" | "permanent" | "uncertain";

const HEADINGS: Record<Change, string> = {
  extend: "EXTEND CONTRACT",
  early: "FINISHING EARLIER",
  finished: "CONTRACT FINISHED",
  new: "NEW CONTRACT",
  permanent: "PERMANENT EMPLOYMENT",
  uncertain: "NOT SURE YET",
};

interface FormProps {
  change: Change;
  me: MeDto;
  /** What is saved, so the notice form starts from it. */
  profile: JoinProfileDto;
  onSaved: (message: string) => void;
  onCancel: () => void;
}

function ChangeForm({ change, me, profile, onSaved, onCancel }: FormProps) {
  const qc = useQueryClient();
  const [date, setDate] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeValue>(() => savedNotice(profile));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  // One key per answer: a retry of the same confirmation replays instead of duplicating.
  const sent = useRef({ answer: "", key: Crypto.randomUUID() });
  const [request] = useState(() => ({
    headers: {
      get "Idempotency-Key"() {
        return sent.current.key;
      },
    },
  }));
  const confirm = useConfirmAvailability({ request });
  const latest = addLondonDays(new Date(), MAX_FUTURE_DATE_DAYS);
  const current = me.contractEndDate;

  async function save(situation: Situation, message: string) {
    if (saving.current) return;
    const values: FormValues = {
      situation,
      availableFrom: situation === "available-soon" ? date : null,
      contractEndDate: situation === "in-contract" ? date : null,
      notice,
      savedStartDate: profile.earliestStartDate ?? null,
    };
    const problem =
      formProblem(values, new Date()) ??
      (change === "extend" && date && current && date <= current ? "Choose a date later than your current end date." : null) ??
      (change === "early" && date && current && date >= current ? "Choose a date earlier than your current end date." : null);
    if (problem) return setError(problem);
    setError(null);
    saving.current = true;
    setBusy(true);
    try {
      const data = toRequest(values);
      const answer = JSON.stringify(data);
      if (sent.current.answer !== answer) sent.current = { answer, key: Crypto.randomUUID() };
      await confirm.mutateAsync({ data });
      // Notice and start date belong to permanent employees only; keep the stored record in step, as the website does.
      const stored = await getJoinProfile();
      const permanent = situation === "permanent";
      // The notice rules are shared with the website. The older free text is left alone: the server writes it from the period.
      await updateJoinProfile({ ...stored.data, ...(noticePatch(permanent, notice) as Pick<JoinProfileDto, "noticeGiven" | "earliestStartDate"> & { noticePeriod: JoinProfileDto["noticePeriod"] }) });
      await Promise.all([qc.invalidateQueries({ queryKey: getGetMeQueryKey() }), qc.invalidateQueries({ queryKey: getGetJoinProfileQueryKey() }), qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() })]);
      onSaved(message);
    } catch (e) {
      setError(problemMessage(e));
      saving.current = false;
      setBusy(false);
    }
  }

  const dated = change === "extend" || change === "early" || change === "new";

  return (
    <Card label={HEADINGS[change]}>
      {change === "extend" ? <Text style={styles.body}>Just select your new expected end date. No other details required.</Text> : null}
      {change === "early" ? <Text style={styles.body}>Select your revised expected finish date.</Text> : null}
      {change === "new" ? <Text style={styles.body}>Enter the end date of your new assignment.</Text> : null}
      {dated ? (
        <>
          <DateField label="New expected contract end date" value={date} onChange={setDate} minimumDate={new Date()} maximumDate={latest} />
          <Button label="SAVE CHANGE" disabled={busy} onPress={() => void save("in-contract", date ? `Your expected contract end date is now ${formatLongDay(date)}.` : "")} />
        </>
      ) : null}
      {change === "finished" ? (
        <>
          <Text style={styles.body}>Are you personally confirming that you&apos;re available for new contract opportunities now? Finishing a contract never marks you Available Now by itself.</Text>
          <Button label="YES — AVAILABLE NOW" disabled={busy} onPress={() => void save("available-now", "You confirmed you are available now.")} />
          <Text style={styles.body}>Not yet? Tell us when you will be.</Text>
          <DateField label="Available from" value={date} onChange={setDate} minimumDate={new Date()} maximumDate={latest} />
          <Button secondary label="SAVE AVAILABLE FROM" disabled={busy} onPress={() => void save("available-soon", date ? `You're available from ${formatLongDay(date)}.` : "")} />
        </>
      ) : null}
      {change === "permanent" ? (
        <>
          <Text style={styles.body}>Your employment status will be shown as Permanently Employed. You can still update your contract preferences in Profile.</Text>
          <NoticeFields value={notice} onChange={setNotice} />
          <Button label="SAVE CHANGE" disabled={busy} onPress={() => void save("permanent", "Your status is now Permanently Employed.")} />
        </>
      ) : null}
      {change === "uncertain" ? (
        <Text style={styles.body}>
          You don&apos;t need to choose anything. LOOP never assumes you are available: if you don&apos;t confirm, your status becomes Unconfirmed until you do.
        </Text>
      ) : null}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <Button secondary label="CANCEL" disabled={busy} onPress={onCancel} />
    </Card>
  );
}

export default function Availability() {
  const me = useGetMe();
  const join = useGetJoinProfile();
  const failed = me.error ?? join.error;
  const [change, setChange] = useState<Change | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [doneTitle, setDoneTitle] = useState("✓ Updated");
  const data = me.data?.data;
  const stored = join.data?.data;
  const inContract = data?.employment === "CONTRACTING" && data.contractEndDate !== null && !endDatePassed(data, new Date());

  return (
    <Page tab="home" header="back" title="Update availability" subtitle="Only change what's changed. Keep your availability current in seconds.">
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}
      {!data || !stored ? (
        failed ? null : <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" />
      ) : done ? (
        <Card style={styles.heroCard}>
          <Text accessibilityRole="header" style={styles.headline}>{doneTitle}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.text}>{done}</Text>
          <Button label="BACK TO MY LOOP" onPress={() => router.back()} />
          <Button secondary label="MAKE ANOTHER CHANGE" onPress={() => setDone(null)} />
        </Card>
      ) : change ? (
        <ChangeForm
          change={change}
          me={data}
          profile={stored}
          onSaved={(message) => {
            setDoneTitle("✓ Updated");
            setChange(null);
            setDone(message);
          }}
          onCancel={() => setChange(null)}
        />
      ) : (
        <>
          <Card label="YOUR CURRENT STATUS">
            <StatusSummary me={data} />
            {data.employment === "PERMANENT" ? <NoticeSummary profile={stored} /> : null}
            <ConfirmButton
              me={data}
              onDone={(colour) => {
                const notice = stillGreyNotice(colour);
                setDoneTitle(notice?.title ?? "✓ Updated");
                setDone(notice?.message ?? "Your availability has been confirmed. No changes needed.");
              }}
            />
          </Card>
          <View>
            <Text accessibilityRole="header" style={styles.label}>WHAT HAS CHANGED?</Text>
            {inContract ? (
              <>
                <ActionRow title="Extend my contract" detail="Change your expected end date" onPress={() => setChange("extend")} />
                <ActionRow title="Finishing earlier" detail="Update to an earlier expected end date" onPress={() => setChange("early")} />
              </>
            ) : null}
            <ActionRow title="My contract has finished" detail="Confirm whether you're available now" onPress={() => setChange("finished")} />
            <ActionRow title="Started a new contract" detail="Enter the expected end date" onPress={() => setChange("new")} />
            {data.employment === "PERMANENT" ? (
              <ActionRow title="Update my notice period or start date" detail="Change your notice details" onPress={() => setChange("permanent")} />
            ) : (
              <ActionRow title="Now permanently employed" detail="Keep your profile visible where appropriate" onPress={() => setChange("permanent")} />
            )}
            <ActionRow title="I'm not sure yet" detail="What happens if you don't confirm" onPress={() => setChange("uncertain")} />
          </View>
        </>
      )}
    </Page>
  );
}
