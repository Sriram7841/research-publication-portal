import { PageHeader } from "@/components/admin/page-header";
import { BulkUploader } from "@/components/admin/bulk-uploader";
export default function Page() {
  return (
    <>
      <PageHeader title="BULK EXCEL UPLOAD" description="Upload several .xlsx, .xls or .csv files at once. Each file is inspected, then you confirm its column mapping and preview before anything is imported." />
      <BulkUploader />
    </>
  );
}
