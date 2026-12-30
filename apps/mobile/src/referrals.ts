import { Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { taggedLink } from "./invite-link";

export async function shareInvite(url: string): Promise<void> {
  // Mail apps take the subject (iOS from the option, Android from the title); messaging apps ignore it.
  await Share.share({ title: "Join LOOP", message: `Join LOOP, the UK IT contractor network, using my introduction link: ${taggedLink(url, "app")}` }, { subject: "Join LOOP" });
}

export async function copyInvite(url: string): Promise<void> {
  await Clipboard.setStringAsync(taggedLink(url, "cp"));
}
