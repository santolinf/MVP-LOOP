import { useState } from "react";
import { Text } from "react-native";
import * as Crypto from "expo-crypto";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMeQueryKey, useConfirmAvailability, type MeDto } from "@loop/api-client";
import { problemMessage } from "../api/problem";
import { stillTheSame } from "../availability/situation";
import { styles } from "../theme";
import { Button } from "./button";

/** "Still correct": repeats what is on record. Hidden when nothing on record is safe to repeat. */
export function ConfirmButton({ me, onDone }: { me: MeDto; onDone?: () => void }) {
  const qc = useQueryClient();
  const [idempotencyKey, setIdempotencyKey] = useState(() => Crypto.randomUUID());
  const confirm = useConfirmAvailability({ request: { headers: { "Idempotency-Key": idempotencyKey } } });
  const unchanged = stillTheSame(me, new Date());

  async function press() {
    if (!unchanged || confirm.isPending) return;
    try {
      await confirm.mutateAsync({ data: unchanged });
      setIdempotencyKey(Crypto.randomUUID());
      await qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
      onDone?.();
    } catch {
      // Shown from `confirm.error`.
    }
  }

  return (
    <>
      {unchanged ? <Button label="✓  STILL CORRECT" disabled={confirm.isPending} onPress={() => void press()} /> : null}
      {confirm.isError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{problemMessage(confirm.error)}</Text> : null}
    </>
  );
}
