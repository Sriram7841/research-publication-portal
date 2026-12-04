import { PageHeader } from "@/components/admin/page-header";
import { DuplicateReview } from "@/components/admin/duplicate-review";
export default function Page() {
  return (
    <>
      <PageHeader title="Duplicate Review" description="Possible duplicates found during import. Records are never merged on title similarity alone — you decide." />
      <DuplicateReview />
    </>
  );
}
