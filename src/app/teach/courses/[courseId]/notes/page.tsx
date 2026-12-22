import type { Metadata } from "next";
import { toolPage } from "../assistant/tool-page";

export const metadata: Metadata = { title: "Notes" };

export default toolPage("notes", {
  title: "Notes",
  description: "Structured study notes from your course resources. Publish them to the course when they're ready.",
  empty: { title: "No notes yet", body: "Use Generate with AI to write notes from this course's resources, then check and publish them." },
});
