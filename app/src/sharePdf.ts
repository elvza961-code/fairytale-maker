import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { storyHtml } from "./pdfHtml";
import type { Language } from "./story";

/** Makes an A5 PDF of the story and opens the share sheet (web: the print dialog, where "Save as PDF" works). */
export async function shareStoryPdf(o: { title: string; paragraphs: string[]; language: Language; footer: string; accent?: string }): Promise<void> {
  const html = storyHtml(o);
  if (Platform.OS === "web") {
    await Print.printAsync({ html });
    return;
  }
  // A5 in points: 420 x 595.
  const { uri } = await Print.printToFileAsync({ html, width: 420, height: 595 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: o.title });
  } else {
    await Print.printAsync({ uri });
  }
}
