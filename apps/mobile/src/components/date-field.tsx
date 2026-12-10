import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { formatDay, fromIsoDay, toIsoDay } from "../availability/dates";
import { colours, styles } from "../theme";

interface Props {
  label: string;
  value: string | null;
  onChange: (day: string) => void;
  minimumDate?: Date;
  maximumDate?: Date;
}

/** A date the contractor picks from a calendar. Nothing is filled in until they choose one. */
export function DateField({ label, value, onChange, minimumDate, maximumDate }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.muted}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDay(value) : "not set"}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={styles.input}
      >
        <Text style={value ? styles.text : styles.muted}>{value ? formatDay(value) : "Choose a date"}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          mode="date"
          display={Platform.OS === "ios" ? "inline" : "default"}
          themeVariant="dark"
          accentColor={colours.lime}
          value={value ? fromIsoDay(value) : new Date()}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onValueChange={(_event, date) => {
            if (Platform.OS === "android") setOpen(false);
            onChange(toIsoDay(date));
          }}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
    </View>
  );
}
