import type { Metadata } from "next";
import { toolPage } from "../assistant/tool-page";

export const metadata: Metadata = { title: "Flashcards" };

export default toolPage("flashcards", {
  title: "Flashcards",
  description: "Term and answer sets for revision. Publish a set to show it to your students.",
  empty: { title: "No flashcard sets yet", body: "Use Generate with AI to make a set from this course's resources, then check and publish it." },
});
