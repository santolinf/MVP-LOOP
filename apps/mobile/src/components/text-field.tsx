import { Text, TextInput, View, type TextInputProps } from "react-native";
import { colours, styles } from "../theme";

export function TextField({ label, ...input }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.muted}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={colours.muted} style={styles.input} {...input} />
    </View>
  );
}
