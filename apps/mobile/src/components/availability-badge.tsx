import { Text, View } from "react-native";
import type { AvailabilityColour } from "@loop/contracts";
import { AVAILABILITY_META } from "@loop/ui/availability-meta";
import { colours } from "../theme";

const TINT: Record<AvailabilityColour, string> = {
  LIME: colours.lime,
  ORANGE: colours.orange,
  RED: colours.red,
  BLUE: colours.blue,
  GREY: colours.grey,
};

/** Colour is always rendered with label and icon; the colour value comes from the API. */
export function AvailabilityBadge({ colour }: { colour: AvailabilityColour }) {
  const meta = AVAILABILITY_META[colour];
  const text = { color: TINT[colour], fontWeight: "700" as const };
  return (
    <View accessible accessibilityLabel={meta.label} style={{ flexDirection: "row", alignSelf: "flex-start", gap: 6, backgroundColor: colours.panel, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 }}>
      <Text style={text}>{meta.icon}</Text>
      <Text style={text}>{meta.label}</Text>
    </View>
  );
}
