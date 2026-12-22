import { redirect } from "next/navigation";

/**
 * "Ask the library" moved into each course: the Ask side panel on the course
 * page searches the course's library books (including books tagged with its
 * subject) and the teacher's own files.
 */
export default function OldAskTheLibrary() {
  redirect("/teach/courses");
}
