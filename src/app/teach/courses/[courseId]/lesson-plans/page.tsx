import type { Metadata } from "next";
import { toolPage } from "../assistant/tool-page";

export const metadata: Metadata = { title: "Lesson planner" };

export default toolPage("lesson_plan", {
  title: "Lesson planner",
  description: "Lesson plans with objectives, timed activities and homework. Only you and the course's teachers see them.",
  empty: { title: "No lesson plans yet", body: "Use Generate with AI to plan a lesson from this course's resources." },
});
