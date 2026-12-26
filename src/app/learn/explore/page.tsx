import { redirect } from "next/navigation";

/** Browsing happens on the public courses pages; enrolling there returns students to the dashboard. */
export default function OldBrowseCourses() {
  redirect("/courses");
}
