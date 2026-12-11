import { useRef, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { router } from "expo-router";
import * as Crypto from "expo-crypto";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetJoinProfileQueryKey,
  getGetMeQueryKey,
  getJoinProfile,
  updateJoinProfile,
  useConfirmAvailability,
  useGetJoinProfile,
  useGetMe,
  type MeDto,
} from "@loop/api-client";
import { MAX_FUTURE_DATE_DAYS, addLondonDays } from "@loop/domain";
import { problemMessage } from "../../src/api/problem";
import { SITUATIONS, formProblem, situationOf, toRequest, type FormValues } from "../../src/availability/situation";
import { Button } from "../../src/components/button";
import { Choices } from "../../src/components/choices";
import { DateField } from "../../src/components/date-field";
import { Screen } from "../../src/components/screen";
import { TextField } from "../../src/components/text-field";
import { colours, styles } from "../../src/theme";

function Form({ me, noticePeriod, earliestStart }: { me: MeDto; noticePeriod: string; earliestStart: string | null }) {
  const qc = useQueryClient();
  const [values, setValues] = useState<FormValues>({
    situation: situationOf(me),
    availableFrom: me.availableFrom,
    contractEndDate: me.contractEndDate,
    noticePeriod,
    earliestStart,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // One key per form: a retry of the same confirmation replays instead of duplicating.
  const [idempotencyKey] = useState(() => Crypto.randomUUID());
  const saving = useRef(false);
  const confirm = useConfirmAvailability({ request: { headers: { "Idempotency-Key": idempotencyKey } } });
  const set = (over: Partial<FormValues>) => setValues((v) => ({ ...v, ...over }));
  const latest = addLondonDays(new Date(), MAX_FUTURE_DATE_DAYS);

  async function save() {
    if (saving.current) return;
    const problem = formProblem(values, new Date());
    if (problem) return setError(problem);
    setError(null);
    saving.current = true;
    setBusy(true);
    try {
      await confirm.mutateAsync({ data: toRequest(values) });
      // Notice and start date belong to permanent employees only; keep the stored record in step, as the website does.
      const stored = await getJoinProfile();
      const permanent = values.situation === "permanent";
      await updateJoinProfile({
        ...stored.data,
        noticePeriodText: permanent ? values.noticePeriod.trim() : null,
        earliestStartDate: permanent ? values.earliestStart : null,
      });
      await Promise.all([qc.invalidateQueries({ queryKey: getGetMeQueryKey() }), qc.invalidateQueries({ queryKey: getGetJoinProfileQueryKey() })]);
      router.back();
    } catch (e) {
      setError(problemMessage(e));
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Choices
        options={SITUATIONS.map((o) => [o.value, o.label] as const)}
        selected={[values.situation]}
        onChange={([situation]) => situation && set({ situation })}
      />
      {values.situation === "in-contract" ? (
        <>
          <DateField label="Expected contract end date" value={values.contractEndDate} onChange={(d) => set({ contractEndDate: d })} maximumDate={latest} />
          <Text style={styles.muted}>Passing this date never marks you as available. You confirm that yourself.</Text>
        </>
      ) : null}
      {values.situation === "available-soon" ? (
        <DateField label="Available from" value={values.availableFrom} onChange={(d) => set({ availableFrom: d })} minimumDate={new Date()} maximumDate={latest} />
      ) : null}
      {values.situation === "permanent" ? (
        <>
          <TextField label="Notice period" maxLength={60} placeholder="e.g. 4 weeks" value={values.noticePeriod} onChangeText={(t) => set({ noticePeriod: t })} />
          <DateField label="Earliest possible start date" value={values.earliestStart} onChange={(d) => set({ earliestStart: d })} />
        </>
      ) : null}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <Button label="Confirm availability" disabled={busy} onPress={() => void save()} />
    </>
  );
}

export default function Availability() {
  const me = useGetMe();
  const join = useGetJoinProfile();
  const failed = me.error ?? join.error;

  return (
    <Screen title="Your availability">
      {failed ? <Text style={styles.error}>{problemMessage(failed)}</Text> : null}
      {me.data && join.data ? (
        <Form me={me.data.data} noticePeriod={join.data.data.noticePeriodText ?? ""} earliestStart={join.data.data.earliestStartDate ?? null} />
      ) : failed ? null : (
        <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" />
      )}
    </Screen>
  );
}
