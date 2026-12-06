import { EmptyState, PageHeader } from "@/components/app-shell";

/** Placeholder for sections built in later milestones (see the product spec's build plan). */
export default async function ComingSoon({ params }: { params: Promise<{ section: string[] }> }) {
  const { section } = await params;
  const name = section[0].replace(/-/g, " ");
  return (
    <>
      <PageHeader title={name.charAt(0).toUpperCase() + name.slice(1)} />
      <EmptyState title="Coming in a later milestone" body="This section is part of the build plan and isn't built yet." />
    </>
  );
}
