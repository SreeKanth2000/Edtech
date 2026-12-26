import type { Metadata } from "next";
import { toolPage } from "../assistant/tool-page";

export const metadata: Metadata = { title: "Flashcards" };

export default toolPage("flashcards", {
  title: "Flashcards",
  description: "Term and answer sets for revision. Publish a set to show it to your students.",
  what: "a flashcard set",
  empty: { title: "No flashcard sets yet", body: "Ask the course chat, e.g. \"Flashcards for this chapter\", then check and publish the set here." },
});
