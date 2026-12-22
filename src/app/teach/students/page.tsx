import { redirect } from "next/navigation";

/** Students now live inside each course: My courses → a course → its batches and students. */
export default function StudentsPage() {
  redirect("/teach/courses");
}
