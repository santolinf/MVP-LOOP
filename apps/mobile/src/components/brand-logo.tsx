import { Image } from "react-native";
import logo from "../../assets/logo.png";
import { styles } from "../theme";

// The website's logo (joined OOs) with its navy background cut out, so it sits on the app's own background.
export function BrandLogo() {
  return <Image accessibilityRole="image" accessibilityLabel="LOOP" source={logo} resizeMode="contain" style={styles.logo} />;
}
