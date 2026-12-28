import { Share } from "react-native";
import { shareContent } from "./storyFacts";

/** Open the system share sheet for a story. */
export async function shareStory(story: { id: number; title?: string; url?: string }) {
  try {
    await Share.share(shareContent(story));
  } catch (error) {
    console.error("Failed to share post:", error);
  }
}
