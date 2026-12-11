import { StyleSheet } from "react-native";

// Mirrors the colour tokens in apps/web/app/app.css.
export const colours = {
  bg: "#090c13",
  panel: "#121824",
  line: "#283241",
  fg: "#f6f8fb",
  muted: "#a8b3c3",
  lime: "#c7fb49",
  cyan: "#55d9f5",
  orange: "#ff9b36",
  red: "#ff666f",
  blue: "#61c8ff",
  grey: "#c4cbd1",
} as const;

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colours.bg, padding: 24, gap: 16, justifyContent: "center" },
  title: { color: colours.fg, fontSize: 28, fontWeight: "700" },
  text: { color: colours.fg, fontSize: 16 },
  muted: { color: colours.muted, fontSize: 14 },
  error: { color: colours.red, fontSize: 14 },
  input: { backgroundColor: colours.panel, borderColor: colours.line, borderWidth: 1, borderRadius: 10, color: colours.fg, fontSize: 18, padding: 14 },
  button: { backgroundColor: colours.lime, borderRadius: 10, padding: 16, alignItems: "center" },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: colours.bg, fontSize: 16, fontWeight: "700" },
  link: { color: colours.cyan, fontSize: 16, textAlign: "center", padding: 8 },
  page: { flex: 1, backgroundColor: colours.bg },
  form: { flexGrow: 1, padding: 24, gap: 16 },
  home: { flexGrow: 1, padding: 24, gap: 16, justifyContent: "center" },
  field: { gap: 8 },
  option: { backgroundColor: colours.panel, borderColor: colours.line, borderWidth: 1, borderRadius: 10, padding: 14 },
  optionSelected: { borderColor: colours.lime, borderWidth: 2 },
  card: { backgroundColor: colours.panel, borderColor: colours.line, borderWidth: 1, borderRadius: 10, padding: 14, gap: 6 },
  heading: { color: colours.fg, fontSize: 18, fontWeight: "700" },
  strong: { color: colours.fg, fontSize: 16, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
});
