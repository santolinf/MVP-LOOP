import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { getListAssignmentsQueryKey, useCreateAssignment, useDeleteAssignment, useListAssignments } from "@loop/api-client";
import { problemMessage } from "../../src/api/problem";
import { formatDay, toIsoDay } from "../../src/availability/dates";
import { Button } from "../../src/components/button";
import { DateField } from "../../src/components/date-field";
import { Card } from "../../src/components/kit";
import { Page, useToast } from "../../src/components/page";
import { TextField } from "../../src/components/text-field";
import { colours, styles } from "../../src/theme";

function AssignmentForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const create = useCreateAssignment();
  const [client, setClient] = useState("");
  const [supplier, setSupplier] = useState("");
  const [role, setRole] = useState("");
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (create.isPending) return;
    if (!client.trim() || !role.trim() || !start) return setError("Please add company, role and start date.");
    if (end && end < start) return setError("End date must follow start date.");
    setError(null);
    try {
      await create.mutateAsync({
        data: { clientName: client.trim(), supplyingCompany: (supplier.trim() || null) as string, role: role.trim(), startDate: start, endDate: end as string, assignmentRef: null as unknown as string },
      });
      onSaved();
    } catch (e) {
      setError(problemMessage(e));
    }
  }

  return (
    <Card label="ADD ASSIGNMENT">
      <Text style={styles.muted}>Use the original job title and only details you can confirm.</Text>
      <TextField label="Client / company" value={client} onChangeText={setClient} maxLength={120} placeholder="e.g. Example Bank" />
      <TextField label="Supplying company (agency), if any" value={supplier} onChangeText={setSupplier} maxLength={120} />
      <TextField label="Job title" value={role} onChangeText={setRole} maxLength={120} placeholder="e.g. Senior Data Engineer" />
      <DateField label="Start date" value={start} onChange={setStart} maximumDate={new Date()} />
      <DateField label="End date (leave blank if ongoing)" value={end} onChange={setEnd} />
      {end ? (
        <Pressable accessibilityRole="button" onPress={() => setEnd(null)}>
          <Text style={styles.lime}>Clear end date</Text>
        </Pressable>
      ) : null}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <Button label="SAVE ASSIGNMENT" disabled={create.isPending} onPress={() => void save()} />
      <Button secondary label="CANCEL" onPress={onCancel} />
    </Card>
  );
}

export default function Experience() {
  const qc = useQueryClient();
  const assignments = useListAssignments();
  const remove = useDeleteAssignment();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, showToast] = useToast();
  const items = [...(assignments.data?.data.items ?? [])].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const reload = () => qc.invalidateQueries({ queryKey: getListAssignmentsQueryKey() });

  function confirmRemove(assignmentId: string, role: string) {
    Alert.alert("Remove this assignment?", role, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          setError(null);
          void remove
            .mutateAsync({ assignmentId })
            .then(reload)
            .catch((e: unknown) => setError(problemMessage(e)));
        },
      },
    ]);
  }

  return (
    <Page tab="profile" header="home" back="My Profile" title="Experience" subtitle="Keep your work history current without uploading a new CV." toast={toast}>
      <Card label="WORK HISTORY">
        {assignments.isPending ? <ActivityIndicator color={colours.lime} accessibilityLabel="Loading" /> : null}
        {assignments.error ? <Text style={styles.error}>{problemMessage(assignments.error)}</Text> : null}
        {assignments.data && items.length === 0 ? <Text style={styles.muted}>No assignments added yet.</Text> : null}
        {items.map((a, index) => (
          <View key={a.id} style={index > 0 && styles.divided}>
            <Text style={styles.strong}>{a.role}</Text>
            <Text style={styles.muted}>
              {a.clientName} · {formatDay(a.startDate)} – {a.endDate ? formatDay(a.endDate) : "Present"}
            </Text>
            {a.supplyingCompany ? <Text style={styles.muted}>Through {a.supplyingCompany}</Text> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${a.role} at ${a.clientName}`} onPress={() => confirmRemove(a.id, `${a.role}, ${a.clientName}`)}>
              <Text style={styles.link}>Remove</Text>
            </Pressable>
          </View>
        ))}
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        {adding ? null : <Button label="+ ADD LATEST ASSIGNMENT" onPress={() => setAdding(true)} />}
      </Card>

      {adding ? (
        <AssignmentForm
          onSaved={() => {
            setAdding(false);
            showToast(`Assignment saved on ${formatDay(toIsoDay(new Date()))}`);
            void reload();
          }}
          onCancel={() => setAdding(false)}
        />
      ) : null}

      <Card label="KEEP YOUR CV CURRENT">
        <Text style={styles.muted}>
          If you have an updated CV, LOOP can analyse it and suggest profile changes for your approval. You can also update your experience here without
          replacing your CV.
        </Text>
        <Button secondary label="VIEW OR REPLACE MY CV →" onPress={() => router.push("/cv")} />
      </Card>
    </Page>
  );
}
