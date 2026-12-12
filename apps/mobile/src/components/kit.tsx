import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { styles } from "../theme";

/** A bordered block with an optional spaced-out heading. */
export function Card({ label, children, style }: { label?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.card, style]}>
      {label ? <Text accessibilityRole="header" style={styles.label}>{label}</Text> : null}
      {children}
    </View>
  );
}

interface RowProps {
  title: string;
  detail?: ReactNode;
  action?: string;
  onPress?: () => void;
  first?: boolean;
  right?: ReactNode;
}

/** Title and detail on the left, a lime action or control on the right. */
export function Row({ title, detail, action, onPress, first, right }: RowProps) {
  const inner = (
    <>
      <View style={styles.grow}>
        <Text style={styles.strong}>{title}</Text>
        {typeof detail === "string" ? <Text style={styles.muted}>{detail}</Text> : detail}
      </View>
      {right}
      {action ? <Text style={styles.lime}>{action} ›</Text> : null}
    </>
  );
  const style = [styles.row, !first && styles.divided];
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}${action ? `, ${action}` : ""}`} onPress={onPress} style={style}>
      {inner}
    </Pressable>
  ) : (
    <View style={style}>{inner}</View>
  );
}

/** A large choice with an explanation, as on Update availability. */
export function ActionRow({ title, detail, onPress }: { title: string; detail: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.action}>
      <View style={styles.grow}>
        <Text style={styles.strong}>{title}</Text>
        <Text style={styles.muted}>{detail}</Text>
      </View>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );
}

export function Progress({ filled, total }: { filled: number; total: number }) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: Math.min(filled, total) }} style={styles.progress}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.segment, i < filled && styles.segmentFilled]} />
      ))}
    </View>
  );
}

export function Pill({ text }: { text: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillText}>{text}</Text>
    </View>
  );
}

/** A panel that slides up from the bottom. */
export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
            <View style={styles.row}>
              <Text accessibilityRole="header" style={styles.sheetTitle}>{title}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={onClose}>
                <Text style={styles.roundGlyph}>×</Text>
              </Pressable>
            </View>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
