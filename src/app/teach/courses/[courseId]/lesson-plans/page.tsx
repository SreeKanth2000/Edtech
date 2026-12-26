import type { Metadata } from "next";
import { toolPage } from "../assistant/tool-page";

export const metadata: Metadata = { title: "Lesson planner" };

export default toolPage("lesson_plan", {
  title: "Lesson planner",
  description: "Lesson plans with objectives, timed activities and homework. Only you and the course's teachers see them.",
  what: "a lesson plan",
  empty: { title: "No lesson plans yet", body: "Ask the course chat, e.g. \"Lesson plan for Unit 1\"." },
});
