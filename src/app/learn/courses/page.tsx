import { redirect } from "next/navigation";

/** "My courses" moved onto the dashboard: the course cards there open each course. */
export default async function MyCourses({ searchParams }: { searchParams: Promise<{ enrolled?: string }> }) {
  const { enrolled } = await searchParams;
  redirect(enrolled ? `/learn?enrolled=${encodeURIComponent(enrolled)}` : "/learn");
}
