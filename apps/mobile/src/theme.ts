import { StyleSheet } from "react-native";

// The approved contractor app design (requirements V33 handover, 02_CONTRACTOR_APP). The website keeps its own tokens.
export const colours = {
  bg: "#050607",
  panel: "#111516",
  line: "#2b3233",
  fg: "#f6f8f7",
  muted: "#a3aeb0",
  soft: "#c8d2d1",
  lime: "#caff13",
  onLime: "#091005",
  button: "#191f21",
  buttonLine: "#5a6665",
  inputBg: "#090d0e",
  inputLine: "#586363",
  nav: "#090c0e",
  navLine: "#303738",
  navText: "#aab6b4",
  sheet: "#151a1c",
  orange: "#f4a340",
  red: "#f16662",
  blue: "#67aaf9",
  grey: "#a0a9ac",
} as const;

export const styles = StyleSheet.create({
  // Signed-out screens.
  screen: { flex: 1, backgroundColor: colours.bg, padding: 24, gap: 16, justifyContent: "center" },

  page: { flex: 1, backgroundColor: colours.bg },
  content: { padding: 20, paddingTop: 16, paddingBottom: 32 },

  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  // Keeps the artwork's 600x166 shape.
  logo: { width: 123, height: 34 },
  tagline: { color: "#b9c1c1", fontSize: 11, marginTop: 6 },
  roundButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#14191b", alignItems: "center", justifyContent: "center" },
  roundGlyph: { color: colours.fg, fontSize: 21 },
  badge: { position: "absolute", top: 1, right: 1, minWidth: 17, borderRadius: 9, backgroundColor: colours.lime, paddingHorizontal: 4, alignItems: "center" },
  badgeText: { color: colours.onLime, fontSize: 10, fontWeight: "800" },
  backPill: { borderWidth: 1, borderColor: "#3c4746", borderRadius: 12, backgroundColor: "#131819", paddingHorizontal: 12, paddingVertical: 10 },
  backLink: { color: colours.lime, fontSize: 15, fontWeight: "700", paddingTop: 18 },

  title: { color: colours.fg, fontSize: 28, fontWeight: "800", letterSpacing: -0.5, marginTop: 28, marginBottom: 6 },
  subtitle: { color: colours.muted, fontSize: 13, lineHeight: 19, marginBottom: 22 },

  card: { backgroundColor: colours.panel, borderColor: colours.line, borderWidth: 1, borderRadius: 20, padding: 19, marginBottom: 14, gap: 10 },
  heroCard: { borderColor: "#617e26", backgroundColor: "#141f10" },
  label: { color: colours.soft, fontSize: 11, letterSpacing: 1.6, fontWeight: "800", marginBottom: 4 },
  display: { color: colours.fg, fontSize: 32, fontWeight: "900", letterSpacing: -0.8, lineHeight: 37, marginVertical: 6 },
  section: { marginBottom: 14 },
  headline: { color: colours.fg, fontSize: 22, fontWeight: "800", lineHeight: 26 },

  text: { color: colours.fg, fontSize: 14, lineHeight: 20 },
  body: { color: "#c4d0ce", fontSize: 13, lineHeight: 19 },
  muted: { color: colours.muted, fontSize: 12, lineHeight: 18 },
  strong: { color: colours.fg, fontSize: 14, fontWeight: "700" },
  lime: { color: colours.lime, fontSize: 12, fontWeight: "700" },
  error: { color: colours.red, fontSize: 13, lineHeight: 18 },

  button: { borderWidth: 1, borderColor: colours.buttonLine, backgroundColor: colours.button, borderRadius: 11, paddingVertical: 14, paddingHorizontal: 12, alignItems: "center" },
  buttonPrimary: { backgroundColor: colours.lime, borderColor: colours.lime },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: colours.fg, fontSize: 14, fontWeight: "800" },
  buttonPrimaryText: { color: colours.onLime },
  link: { color: colours.lime, fontSize: 14, fontWeight: "700", paddingVertical: 8 },
  centre: { textAlign: "center" },

  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  divided: { borderTopWidth: 1, borderTopColor: "#293032", paddingTop: 14, paddingBottom: 4 },
  grow: { flex: 1 },

  action: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#111719", borderWidth: 1, borderColor: "#333c3c", borderRadius: 13, padding: 15, marginTop: 10 },
  arrow: { color: colours.lime, fontSize: 23 },

  statusRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingLeft: 5 },
  dot: { width: 15, height: 15, borderRadius: 8 },
  status: { color: colours.fg, fontSize: 22, fontWeight: "900", letterSpacing: -0.4, flexShrink: 1 },

  count: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  big: { color: colours.lime, fontSize: 34, fontWeight: "900" },
  progress: { flexDirection: "row", gap: 6 },
  segment: { flex: 1, height: 8, borderRadius: 9, backgroundColor: "#343b3d" },
  segmentFilled: { backgroundColor: colours.lime },

  field: { gap: 6 },
  fieldLabel: { color: "#d3dcda", fontSize: 12 },
  input: { backgroundColor: colours.inputBg, borderColor: colours.inputLine, borderWidth: 1, borderRadius: 10, color: colours.fg, fontSize: 16, padding: 13 },
  multiline: { minHeight: 88, textAlignVertical: "top" },
  option: { backgroundColor: colours.inputBg, borderColor: "#333c3c", borderWidth: 1, borderRadius: 11, padding: 13 },
  optionSelected: { borderColor: colours.lime, backgroundColor: "#18220e" },

  avatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#252f2a", borderWidth: 2, borderColor: colours.lime, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImage: { width: 58, height: 58 },
  avatarText: { color: colours.lime, fontSize: 22, fontWeight: "800" },
  name: { color: colours.fg, fontSize: 21, fontWeight: "800" },
  pill: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#566e27", backgroundColor: "#1b2415", borderRadius: 30, paddingHorizontal: 10, paddingVertical: 6 },
  pillText: { color: colours.lime, fontSize: 11 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 8 },
  chip: { borderWidth: 1, borderColor: "#3b4744", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6 },
  chipText: { color: "#d5dddd", fontSize: 11 },

  tabs: { flexDirection: "row", gap: 8, marginBottom: 16 },
  tab: { flex: 1, borderWidth: 1, borderColor: "#3a4443", backgroundColor: "#161b1c", borderRadius: 10, padding: 12, alignItems: "center" },

  step: { flexDirection: "row", gap: 12, paddingVertical: 8 },
  stepDot: { width: 27, height: 27, borderRadius: 14, backgroundColor: "#27322a", alignItems: "center", justifyContent: "center" },
  stepMark: { color: colours.lime, fontWeight: "900" },

  qr: { alignSelf: "center", backgroundColor: "#ffffff", padding: 10, borderRadius: 9 },

  nav: { flexDirection: "row", backgroundColor: colours.nav, borderTopWidth: 1, borderTopColor: colours.navLine, paddingTop: 10 },
  navItem: { flex: 1, alignItems: "center", gap: 3, paddingBottom: 4 },
  navIcon: { color: colours.navText, fontSize: 22 },
  navLabel: { color: colours.navText, fontSize: 11 },
  navSelected: { color: colours.lime },
  navBadge: { position: "absolute", top: -4, right: "22%", minWidth: 17, borderRadius: 9, backgroundColor: colours.lime, paddingHorizontal: 4, alignItems: "center" },

  backdrop: { flex: 1, backgroundColor: "#000b", justifyContent: "flex-end" },
  sheet: { maxHeight: "86%", backgroundColor: colours.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderColor: "#455051" },
  sheetContent: { padding: 20, paddingBottom: 40, gap: 12 },
  sheetTitle: { color: colours.fg, fontSize: 21, fontWeight: "800", flex: 1 },
  toast: { position: "absolute", left: 20, right: 20, bottom: 96, backgroundColor: "#dfff90", borderRadius: 11, padding: 12 },
  toastText: { color: "#18210d", fontSize: 13, fontWeight: "700", textAlign: "center" },
});
