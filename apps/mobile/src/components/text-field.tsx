import { Text, TextInput, View, type TextInputProps } from "react-native";
import { colours, styles } from "../theme";

export function TextField({ label, multiline, ...input }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput accessibilityLabel={label} multiline={multiline} placeholderTextColor={colours.muted} style={[styles.input, multiline && styles.multiline]} {...input} />
    </View>
  );
}
