import { Text } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQueryClient } from "@tanstack/react-query";
import { useGetReview, useListCvChanges } from "@loop/api-client";
import { config } from "../app-context";
import { statusCard, type StatusAction } from "../contractor-status";
import { styles } from "../theme";
import { Button } from "./button";
import { Card } from "./kit";

/** Issue #41: where someone stands and what to do next. Hidden once live with nothing to sort out. */
export function YourStatus() {
  const qc = useQueryClient();
  // Check again while a CV is being read.
  const review = useGetReview({ query: { refetchInterval: (q) => (q.state.data?.status === 200 && q.state.data.data.status === "PROCESSING" ? 5000 : false) } });
  const changes = useListCvChanges();
  const suggestions = changes.data?.status === 200 ? changes.data.data.items.length : 0;
  const card = review.data?.status === 200 ? statusCard(review.data.data) : null;
  if (!card && suggestions === 0) return null;

  async function open(action: StatusAction) {
    if ("screen" in action) return router.push(action.screen);
    await WebBrowser.openBrowserAsync(`${config.webBaseUrl}${action.webPath}`);
    // Back from the website: what was done there shows at once.
    await qc.invalidateQueries();
  }

  return (
    <Card label="YOUR STATUS">
      {card?.label ? <Text style={styles.headline}>{card.label}</Text> : null}
      {card?.text ? <Text style={styles.body}>{card.text}</Text> : null}
      {card?.flag ? <Text style={styles.muted}>{card.flag}</Text> : null}
      {card?.action ? <Button label={card.action.label} onPress={() => (card.action ? void open(card.action) : undefined)} /> : null}
      {suggestions > 0 ? (
        <>
          <Text style={styles.body}>
            Your CV has {suggestions} {suggestions === 1 ? "suggestion" : "suggestions"} for your profile.
          </Text>
          <Button secondary label="REVIEW SUGGESTIONS" onPress={() => router.push("/cv")} />
        </>
      ) : null}
    </Card>
  );
}
