import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { taggedLink } from "./invite-link";

export async function shareInvite(url: string): Promise<void> {
  await Share.share({ message: `Join LOOP, the UK IT contractor network, using my introduction link: ${taggedLink(url, "app")}` });
}

export async function copyInvite(url: string): Promise<void> {
  await Clipboard.setStringAsync(taggedLink(url, "cp"));
}
