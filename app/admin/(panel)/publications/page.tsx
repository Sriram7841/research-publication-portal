import { Suspense } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { PublicationManager } from "@/components/admin/publication-manager";
export default function Page() {
  return (
    <>
      <PageHeader title="Publication Management" description="Approve publications to generate their permanent landing-page URLs, edit metadata, or withdraw pages." />
      <Suspense><PublicationManager /></Suspense>
    </>
  );
}
