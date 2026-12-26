import type { Metadata } from "next";
import { toolPage } from "../assistant/tool-page";

export const metadata: Metadata = { title: "Notes" };

export default toolPage("notes", {
  title: "Notes",
  description: "Structured study notes from your course resources. Publish them to the course when they're ready.",
  what: "notes",
  empty: { title: "No notes yet", body: "Ask the course chat, e.g. \"Prepare notes for Lesson 4\", then check and publish them here." },
});
