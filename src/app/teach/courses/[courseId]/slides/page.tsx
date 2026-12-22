import type { Metadata } from "next";
import { toolPage } from "../assistant/tool-page";

export const metadata: Metadata = { title: "Slides" };

export default toolPage("slides", {
  title: "Slides",
  description: "Lesson decks from your course resources: edit them here and download as PowerPoint.",
  empty: { title: "No slide decks yet", body: "Use Generate with AI to write a deck from this course's resources. It's saved here as a draft for you to edit." },
});
