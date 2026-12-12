import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";

export async function shareInvite(url: string): Promise<void> {
  await Share.share({ message: `Join LOOP, the UK IT contractor network, using my introduction link: ${url}` });
}

export async function copyInvite(url: string): Promise<void> {
  await Clipboard.setStringAsync(url);
}
