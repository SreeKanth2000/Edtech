import type { Metadata } from "next";
import { toolPage } from "../assistant/tool-page";

export const metadata: Metadata = { title: "Slides" };

export default toolPage("slides", {
  title: "Slides",
  description: "Lesson decks from your course resources: edit them here and download as PowerPoint.",
  what: "a deck",
  empty: { title: "No slide decks yet", body: "Ask the course chat for a deck, e.g. \"Slides on market failure\". It's saved here as a draft for you to edit." },
});
