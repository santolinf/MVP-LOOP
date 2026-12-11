import { Pressable, Text, View } from "react-native";
import { styles } from "../theme";

interface Props<T extends string> {
  label?: string;
  options: readonly (readonly [T, string])[];
  selected: readonly T[];
  /** True: any number of options (checkboxes). False: one (radio buttons). */
  multiple?: boolean;
  onChange: (selected: T[]) => void;
}

export function Choices<T extends string>({ label, options, selected, multiple = false, onChange }: Props<T>) {
  return (
    <View accessibilityRole={multiple ? undefined : "radiogroup"} style={styles.field}>
      {label ? <Text style={styles.muted}>{label}</Text> : null}
      {options.map(([value, text]) => {
        const on = selected.includes(value);
        return (
          <Pressable
            key={value}
            accessibilityRole={multiple ? "checkbox" : "radio"}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(!multiple ? [value] : on ? selected.filter((s) => s !== value) : [...selected, value])}
            style={[styles.option, on && styles.optionSelected]}
          >
            <Text style={styles.text}>{on ? "✓ " : ""}{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
