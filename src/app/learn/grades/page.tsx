import { redirect } from "next/navigation";

/** Grades moved into Assignments, next to each quiz, test and assignment. */
export default function GradesPage() {
  redirect("/learn/assignments");
}
