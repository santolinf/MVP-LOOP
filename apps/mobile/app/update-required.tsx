import { Text, View } from "react-native";
import { styles } from "../src/theme";

// TODO(spec): Q5 store link, once the app is listed (11B).
export default function UpdateRequired() {
  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>Update required</Text>
      <Text style={styles.text}>This version of LOOP is no longer supported. Please install the latest version to continue.</Text>
    </View>
  );
}
