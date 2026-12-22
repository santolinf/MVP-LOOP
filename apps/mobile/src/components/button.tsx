import { Pressable, Text } from "react-native";
import { styles } from "../theme";

interface Props {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

export function Button({ label, onPress, disabled, secondary }: Props & { secondary?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, !secondary && styles.buttonPrimary, disabled && styles.buttonDisabled]}>
      <Text style={[styles.buttonText, styles.centre, !secondary && styles.buttonPrimaryText]}>{label}</Text>
    </Pressable>
  );
}

export function LinkButton({ label, onPress, disabled }: Props) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={disabled && styles.buttonDisabled}>
      <Text style={[styles.link, styles.centre]}>{label}</Text>
    </Pressable>
  );
}
